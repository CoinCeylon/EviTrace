import {openPostgres} from '../postgres/database.mjs';
import {createPeerStore} from './peer-bridge.mjs';
import { createLifecycleService } from "./lifecycle-service.mjs";
import { createNotificationOutbox } from "./notification-outbox.mjs";
import { createReportReleaseService } from "./report-release-service.mjs";
import { createEvidenceDraftApi } from "./evidence-draft-api.mjs";
import { createVerifiedIngress } from "./verified-ingress.mjs";
import { loadConfidentialKey, createConfidentialRecords } from "./confidential-records.mjs";
import { createConfidentialApi } from "./confidential-api.mjs";
import { createWorkspaceApi } from "./workspace-api.mjs";
import { createOperationApi } from "./operation-api.mjs";
import { createOperationIndex } from "./operation-index.mjs";
import { createFundedPreparation, createRegistryActions } from "./funded-preparation.mjs";
import { createOperationContext } from "./operation-context.mjs";
import { createOperationRequests } from "./operation-requests.mjs";
import { createOperationPreparation } from "./operation-preparation.mjs";
import { createWorkflowCoordinator } from "./workflow-coordinator.mjs";
import { createRegistryWorkflow } from "./registry-workflow.mjs";
import { createExaminationWorkflow } from "./examination-workflow.mjs";
import { createReceiptWorkflow } from "./receipt-workflow.mjs";
import {
    lstatSync,
    readFileSync,
    openSync,
    closeSync
} from "node:fs";

import path from "node:path";
import { homedir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

import {
    InstitutionKind,
    createCardanoDeploymentConfig
} from "@evitrace/blockchain-sdk";

import {
    createStagingRuntime
} from "./staging-runtime.mjs";

import {
    createSqliteTransactions
} from "./transactions.mjs";

import {
    createSqliteReservations
} from "./reservations.mjs";

export const DEFAULT_STAGING_DIR = path.join(
    homedir(),
    ".local/share/evitrace/gad-cardano-staging"
);

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function checkPrivatePath(file, directory = false) {
    const info = lstatSync(file);

    requireThat(
        directory
            ? info.isDirectory()
            : info.isFile(),
        "Invalid staging path"
    );

    requireThat(
        (info.mode & 0o077) === 0,
        "Staging files and directory must be private"
    );

    requireThat(
        info.uid === process.getuid(),
        "Incorrect staging file owner"
    );
}

function readPrivateJson(file) {
    checkPrivatePath(file);

    return JSON.parse(
        readFileSync(file, "utf8")
    );
}

function normalize(value) {
    return JSON.parse(JSON.stringify(
        value,
        (_, item) =>
            typeof item === "bigint"
                ? item.toString()
                : item
    ));
}

function validateDeployment(deployment) {
    requireThat(
        deployment?.network === "preprod" &&
        deployment.networkId === 0 &&
        Array.isArray(deployment.institutions),
        "Preprod deployment required"
    );

    const kinds = new Map([
        ["police-a", InstitutionKind.Police],
        ["police-b", InstitutionKind.Police],
        ["gad", InstitutionKind.GovernmentAnalyst]
    ]);

    const ids = deployment.institutions.map(
        item => item.id
    );

    requireThat(
        ids.length === 3 &&
        new Set(ids).size === 3 &&
        ids.every(id => kinds.has(id)),
        "Incorrect deployment institutions"
    );

    const rebuilt = createCardanoDeploymentConfig({
        network: "preprod",

        institutions: deployment.institutions.map(
            item => ({
                id: item.id,
                kind: kinds.get(item.id),
                administrator: item.administrator,
                treasury: item.institution.treasury,
                seed: item.seed
            })
        )
    });

    requireThat(
        isDeepStrictEqual(
            normalize(rebuilt),
            normalize(deployment)
        ),
        "Deployment configuration mismatch"
    );

    return rebuilt;
}

export function openPersistentStaging({
    postgresUrl,
    directory = DEFAULT_STAGING_DIR,
    allowedOrigin = "http://127.0.0.1:5180",
    clock = Date.now,
    releasePolicy = "HYBRID"
} = {}) {
    requireThat(["HYBRID","CARDANO_ONLY"].includes(releasePolicy),"Invalid release policy");
    const dir = path.resolve(directory);

    checkPrivatePath(dir, true);

    const deployment = validateDeployment(
        readPrivateJson(
            path.join(dir, "deployment.json")
        )
    );

    const bindings = readPrivateJson(
        path.join(dir, "wallet-bindings.json")
    );

    requireThat(
        Array.isArray(bindings),
        "Wallet binding array required"
    );

    let db;
    try {
        if(postgresUrl!==undefined){
            if(!postgresUrl)throw Error("Missing PostgreSQL URL");
            db=openPostgres(postgresUrl,process.env.NODE_ENV==="test");
        }else{
            const databasePath = path.join(
                dir,
                "cardano-staging.sqlite"
            );

            // Create a private file without overwriting
            // any existing database.

            try {
                const fd = openSync(
                    databasePath,
                    "wx",
                    0o600
                );

                closeSync(fd);
            } catch (error) {
                if (error.code !== "EEXIST") {
                    throw error;
                }
            }

            checkPrivatePath(databasePath);

            db = new DatabaseSync(databasePath);

            db.exec(`
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = FULL;
                PRAGMA busy_timeout = 5000;
                PRAGMA foreign_keys = ON;
            `);

        }
        const runtime = createStagingRuntime({
            db,
            deployment,
            bindings,
            allowedOrigin,
            clock
        });

        const transactions =
            createSqliteTransactions(db);

        const reservations =
            createSqliteReservations(db);

        function provisionAccount({
            userId,
            password
        }) {
            const binding = bindings.find(
                item => item.userId === userId
            );

            requireThat(
                binding,
                "Approved wallet binding required"
            );

            // The role comes from trusted configuration,
            // not the person requesting account creation.

            runtime.authService.provision({
                userId,
                role: binding.role,
                password
            });
        }

        const receipts = createReceiptWorkflow({
            db,
            deployment
        });

        const examinations = createExaminationWorkflow({
            db,
            deployment,
            receipts
        });

        const registryWorkflow = createRegistryWorkflow({
            db,
            deployment,

            checkSupervisor(paymentKeyHash) {
                const binding = bindings.find(
                    item =>
                        item.role === "supervisor" &&
                        item.paymentKeyHash === paymentKeyHash
                );

                if (!binding) return false;

                const account = db.prepare(`
                    SELECT role, active
                    FROM gad_cardano_accounts
                    WHERE user_id = ?
                `).get(binding.userId);

                return (
                    account?.role === "supervisor" &&
                    account.active === 1
                );
            }
        });

        const workflows = createWorkflowCoordinator({
            store: transactions,
            receipts,
            examinations,
            registryWorkflow
        });

        const preparation = createOperationPreparation({
            store: transactions,
            workflows,
            deployment
        });

        function checkActiveWallet(role, paymentKeyHash) {
            const binding = bindings.find(
                item =>
                    item.role === role &&
                    item.paymentKeyHash === paymentKeyHash
            );

            if (!binding) return false;

            const account = db.prepare(`
                SELECT role, active
                FROM gad_cardano_accounts
                WHERE user_id = ?
            `).get(binding.userId);

            return (
                account?.role === role &&
                account.active === 1
            );
        }

        function createRequests(checkRequestPolicy) {
            return createOperationRequests({
                store: transactions,
                receipts,
                examinations,
                registryWorkflow,
                walletAuthorization:
                    runtime.walletAuthorization,
                checkActiveWallet,
                checkRequestPolicy
            });
        }

        function createContext({
            readReviewedAcceptance,
            checkPreparationPolicy
        }) {
            return createOperationContext({
                store: transactions,
                deployment,
                receipts,
                examinations,
                registryWorkflow,
                walletAuthorization:
                    runtime.walletAuthorization,
                checkActiveWallet,
                readReviewedAcceptance,
                checkPreparationPolicy
            });
        }

        function createFundedPreparationService(options) {
            return createFundedPreparation({
                ...options,
                store: transactions,
                preparation,
                reservations,
                deployment
            });
        }

        function createRegistryActionService(options) {
            const allowed = new Set([
                "INITIALIZE_REGISTRY",
                "REPLACE_SUPERVISOR"
            ]);

            const requests = createRequests(
                ({ grant, request }) =>
                    grant.role === "admin" &&
                    request.subjectId === "GAD" &&
                    allowed.has(request.operationType)
            );

            const context = createContext({
                readReviewedAcceptance: () => null,

                checkPreparationPolicy:
                    ({ grant, draft }) =>
                        grant.role === "admin" &&
                        draft.subjectId === "GAD" &&
                        allowed.has(draft.operationType)
            });

            const fundedPreparation =
                createFundedPreparationService({
                    ...options,
                    context
                });

            return createRegistryActions({
                store: transactions,
                requests,
                fundedPreparation
            });
        }

        let closed = false;

        // Genuine persisted records only; signing stays disabled until live policies are wired.
        const operationApi = createOperationApi({
            store: transactions,
            walletAuthorization: runtime.walletAuthorization,
            listOperationIds: createOperationIndex(db),
            readRegistry: async () => { throw new Error("Live Registry provider not configured"); },
            checkOperationAccess: ({record, action}) => action === "read" && (
                workflows.checkApplicationOperation(record) === true ||
                workflows.checkApplicationApplied(record) === true
            ),
            checkSigningAllowed: () => false,
            frontendSigningEnabled: false
        });
        const workspaceApi = createWorkspaceApi({db, walletAuthorization:runtime.walletAuthorization,
            receipts, examinations, registryWorkflow, bindings, releasePolicy});
        const confidentialKey = loadConfidentialKey(dir);
        const privateRecords = confidentialKey ? createConfidentialRecords({db,key:confidentialKey}) : null;
        const confidentialApi = privateRecords ? createConfidentialApi({
            db, records:privateRecords,
            requireIdentity:workspaceApi.requireIdentity,receipts,examinations,registryWorkflow,releasePolicy
        }) : null;
        const evidenceDraftApi = confidentialApi ? createEvidenceDraftApi({db,records:privateRecords,receipts,examinations,transactions,confidentialApi,requireIdentity:workspaceApi.requireIdentity,bindings}) : null;
        function createIngress({authenticateSender,verifyLedger,verifiedEvidenceId}) {
            if (!privateRecords) throw new Error("Confidential storage required");
            return createVerifiedIngress({db,records:privateRecords,receipts,authenticateSender,verifyLedger,verifiedEvidenceId});
        }
        const notificationOutbox = createNotificationOutbox({db,receipts,clock});
        function createLifecycle(options) {
            return createLifecycleService({...options,store:transactions,workflows,network:deployment.network});
        }
        function createReportRelease(options) {
            if (!privateRecords || !confidentialApi) throw new Error("Confidential storage required");
            return createReportReleaseService({...options,store:transactions,examinations,confidentialApi,records:privateRecords});
        }
        confidentialKey?.fill(0);
        return Object.freeze({
            treasuryAddress:bindings.find(b=>b.role==='treasurer')?.address,
            listOperationIds:createOperationIndex(db),
            checkActiveWallet,
            reviewedAcceptance(id){
                const ingress=privateRecords?.latest(id,'ingress')?.envelope
                const inspection=privateRecords?.latest(id,'inspection')
                const receipt=receipts.get(id)
                if(!ingress||!inspection||!receipt||inspection.condition!=='INTACT'||
                    inspection.sealNumber!==ingress.expectedSeal||receipt.assetUnit!==ingress.assetUnit||
                    receipt.officerKeyHash!==inspection.paymentKeyHash)return null
                const eventCommitment=privateRecords.commitEvent(['ACCEPT_EVIDENCE',id,receipt.assetUnit,ingress.evidenceRef,inspection])
                return eventCommitment===receipt.eventCommitment?
                    {assetUnit:receipt.assetUnit,evidenceReference:ingress.evidenceRef,eventCommitment}:null
            },
            openPeerStore: () => createPeerStore({db,receipts,records:privateRecords}),
            notificationOutbox,
            deployment,
            hasVerifiedPoliceBIngress: transferId => !!privateRecords?.latest(transferId,"ingress")?.envelope,
            createLifecycle,
            createReportRelease,
            runtime: Object.freeze({ ...runtime, operationApi, workspaceApi, confidentialApi, evidenceDraftApi }),
            createIngress,
            confidentialApi,
            transactions,
            reservations,
            receipts,
            examinations,
            registryWorkflow,
            workflows,
            preparation,
            createRequests,
            createContext,
            createFundedPreparationService,
            createRegistryActionService,
            provisionAccount,

            close() {
                if (!closed) {
                    db?.close();
                    closed = true;
                }
            }
        });

    } catch (error) {
        db?.close();
        throw error;
    }
}
