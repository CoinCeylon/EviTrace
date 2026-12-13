// Read models for the actual staging tables, never the legacy demo database.
const roles = new Set(["officer", "examiner", "supervisor", "admin", "treasurer"]);
const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function fail(status, message) { throw Object.assign(new Error(message), {status}); }
function rows(db, sql, ...args) { return db.prepare(sql).all(...args); }
function parse(row) { return row ? JSON.parse(row.record) : null; }

export function createWorkspaceApi({db, walletAuthorization, receipts, examinations, registryWorkflow, bindings, releasePolicy="HYBRID"} = {}) {
    if (!db || !Array.isArray(bindings) || typeof walletAuthorization?.requireVerified !== "function" ||
        typeof receipts?.canAssignExaminer !== "function" || typeof examinations?.canStartExamination !== "function" ||
        typeof registryWorkflow?.current !== "function") throw new Error("Trusted workspace dependencies required");

    async function identity(session) {
        let grant;
        try { grant = await walletAuthorization.requireVerified(session); }
        catch { fail(403, "Verified wallet required"); }
        if (grant?.userId !== session?.userId || !roles.has(grant.role) ||
            !bindings.some(b => b.userId === grant.userId && b.role === grant.role && b.paymentKeyHash === grant.paymentKeyHash))
            fail(403, "Workspace identity unavailable");
        const account = db.prepare("SELECT role, active FROM gad_cardano_accounts WHERE user_id = ?").get(grant.userId);
        if (account?.active !== 1 || account.role !== grant.role) fail(403, "Account is inactive or changed");
        return grant;
    }

    function operationStatus(operationId) {
        if (!operationId) return null;
        return db.prepare("SELECT status FROM gad_cardano_operations WHERE operation_id = ?").get(operationId)?.status ?? null;
    }
    function examinationSummary(exam, grant) {
        if (!exam) return null;
        return {
            transferId: exam.transferId, status: exam.status,
            assignmentOperationId: exam.assignment?.operationId ?? null,
            assignmentStatus: operationStatus(exam.assignment?.operationId),
            reportOperationId: exam.report?.operationId ?? null,
            reportStatus: operationStatus(exam.report?.operationId),
            startedAt: exam.startedAt ?? null, completedAt: exam.completedAt ?? null,
            canStart: grant.role === "examiner" && examinations.canStartExamination(exam.transferId, grant.paymentKeyHash),
            canComplete: grant.role === "examiner" && exam.status === "EXAMINATION_IN_PROGRESS" && operationStatus(exam.assignment?.operationId) === "APPLIED",
            // Final release remains locked: no trusted Midnight verifier wired.
            reportRelease: releasePolicy === "CARDANO_ONLY" ? "BLOCKED_LIVE_CARDANO_RELEASE_UNAVAILABLE" : "BLOCKED_MIDNIGHT_UNAVAILABLE"
        };
    }
    async function getWorkspace(session) {
        const grant = await identity(session);
        const result = {role: grant.role, transfers: [], examinations: [], accounts: [], registry: null, limit:100};
        if (grant.role === "admin") {
            result.accounts = rows(db, "SELECT user_id, role, active FROM gad_cardano_accounts ORDER BY user_id LIMIT 100").map(a => ({
                userId:a.user_id, role:a.role, active:a.active===1,
                supervisorKeyHash:a.role === "supervisor" && a.active===1 ? bindings.find(b=>b.userId===a.user_id && b.role==="supervisor")?.paymentKeyHash ?? null : null
            }));
            const registry = registryWorkflow.current();
            result.registry = registry ? {status:"FINALIZED", operationId:registry.operationId, version:String(registry.datum.version), supervisor:registry.datum.supervisor} : {status:"NO_ACTIVE_FINALIZED_REGISTRY"};
        }
        if (grant.role === "officer") {
            result.transfers = rows(db, "SELECT record FROM gad_cardano_receipts ORDER BY transfer_id LIMIT 100").map(row => {
                const receipt = parse(row);
                const exam = examinations.get(receipt.transferId);
                return {transferId:receipt.transferId, assetUnit:receipt.assetUnit, status:receipt.status,
                    operationId:receipt.operationId, operationStatus:operationStatus(receipt.operationId),
                    assignmentEligible:receipts.canAssignExaminer(receipt.transferId) && !exam,
                    examinationStatus:exam?.status ?? null};
            });
        }
        if (grant.role === "examiner") {
            result.examinations = rows(db, `SELECT record FROM gad_cardano_examinations
                WHERE json_extract(record, '$.assignment.examinerKeyHash') = ? ORDER BY transfer_id LIMIT 100`, grant.paymentKeyHash)
                .map(row => examinationSummary(parse(row),grant));
        }
        if (grant.role === "supervisor") {
            const registry = registryWorkflow.current();
            const active = registry?.datum?.supervisor === grant.paymentKeyHash;
            result.registry = {status:active ? "ACTIVE_SUPERVISOR" : "NOT_ACTIVE_FINALIZED_SUPERVISOR"};
            if (active) result.examinations = rows(db, "SELECT record FROM gad_cardano_examinations ORDER BY transfer_id LIMIT 100").map(row=>examinationSummary(parse(row),grant));
        }
        // Treasurer sees no evidence records; use the existing authorized operation queue.
        return result;
    }
    async function changeExamination(session, transferId, action) {
        if (!id(transferId) || !["start", "complete"].includes(action)) fail(400,"Invalid examination action");
        const grant = await identity(session);
        if (grant.role !== "examiner") fail(403,"Examiner required");
        const exam = examinations.get(transferId);
        if (!exam || exam.assignment?.examinerKeyHash !== grant.paymentKeyHash) fail(404,"Examination unavailable");
        // Both underlying mutations independently recheck finalized assignment and ownership.
        try {
            const update = action === "start" ? examinations.startExamination : examinations.completeExamination;
            return examinationSummary(update({transferId,examinerKeyHash:grant.paymentKeyHash}),grant);
        } catch { fail(409,"Examination action unavailable; refresh the workspace"); }
    }
    return Object.freeze({getWorkspace,changeExamination,requireIdentity:identity});
}
