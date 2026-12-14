import {
    randomBytes,
    createHash,
    scryptSync,
    timingSafeEqual
} from "node:crypto";

const roles = new Set([
    "officer",
    "examiner",
    "supervisor",
    "admin",
    "treasurer",
    "recipient"
]);

const COOKIE_NAME = "gad_cardano_session";

function fail(status, message) {
    const error = new Error(message);
    error.status = status;
    throw error;
}

function tokenHash(token) {
    return createHash("sha256")
        .update(token)
        .digest("hex");
}

export function createStagingAuth({
    db,
    clock = Date.now,
    sessionTtlMs = 1800000
} = {}) {
    if (
        !db ||
        !Number.isSafeInteger(sessionTtlMs) ||
        sessionTtlMs <= 0 ||
        sessionTtlMs > 1800000
    ) {
        throw new Error(
            "Invalid authentication configuration"
        );
    }

    db.exec(`
        CREATE TABLE IF NOT EXISTS gad_cardano_accounts (
            user_id TEXT PRIMARY KEY,
            role TEXT NOT NULL,
            active INTEGER NOT NULL CHECK(active IN (0,1)),
            salt TEXT NOT NULL,
            password_hash TEXT NOT NULL
        )
    `);

    const sessions = new Map();
    const attempts = new Map();

    const dummySalt =
        randomBytes(16).toString("hex");

    const dummyHash =
        randomBytes(32);

    function account(userId) {
        return db.prepare(`
            SELECT *
            FROM gad_cardano_accounts
            WHERE user_id = ?
        `).get(userId);
    }

    // Trusted offline provisioning only.
    // Never expose this method through a public API.

    function provision({ userId, role, password }) {
        if (
            typeof userId !== "string" ||
            !/^[A-Z0-9-]{4,50}$/.test(userId) ||
            !roles.has(role) ||
            typeof password !== "string" ||
            password.length < 12 ||
            password.length > 200
        ) {
            throw new Error(
                "Invalid account configuration"
            );
        }

        const salt =
            randomBytes(16).toString("hex");

        const hash = scryptSync(
            password,
            salt,
            32
        ).toString("hex");

        db.prepare(`
            INSERT INTO gad_cardano_accounts
            (user_id, role, active, salt, password_hash)
            VALUES (?, ?, 1, ?, ?)
        `).run(userId, role, salt, hash);
    }

    function cleanup() {
        const now = clock();

        for (const [id, session] of sessions) {
            if (session.expiresAt <= now) {
                sessions.delete(id);
            }
        }

        for (const [ip, attempt] of attempts) {
            if (attempt.until <= now) {
                attempts.delete(ip);
            }
        }
    }

    function login({ userId, password, ip }) {
        cleanup();

        if (
            typeof userId !== "string" ||
            userId.length > 50 ||
            typeof password !== "string" ||
            password.length > 200 ||
            typeof ip !== "string"
        ) {
            fail(400, "Invalid login request");
        }

        if (
            !attempts.has(ip) &&
            attempts.size >= 10000
        ) {
            fail(429, "Login temporarily unavailable");
        }

        const attempt = attempts.get(ip) || {
            count: 0,
            until: clock() + 60000
        };

        if (attempt.count >= 10) {
            fail(429, "Too many login attempts");
        }

        attempt.count++;
        attempts.set(ip, attempt);

        const a = account(userId);

        // Perform password derivation even when
        // the requested account does not exist.

        const candidate = scryptSync(
            password,
            a?.salt || dummySalt,
            32
        );

        const expected = a
            ? Buffer.from(a.password_hash, "hex")
            : dummyHash;

        const matches =
            expected.length === candidate.length &&
            timingSafeEqual(candidate, expected);

        if (!a || a.active !== 1 || !matches) {
            fail(401, "Invalid credentials");
        }

        if (sessions.size >= 1000) {
            fail(503, "Session capacity reached");
        }

        const token =
            randomBytes(32).toString("hex");

        const sessionId = tokenHash(token);

        const session = {
            userId: a.user_id,
            role: a.role,
            expiresAt: clock() + sessionTtlMs
        };

        sessions.set(sessionId, session);
        attempts.delete(ip);

        return {
            token,
            session: { ...session }
        };
    }

    function resolveSession(sessionId) {
        const session = sessions.get(sessionId);

        if (
            !session ||
            session.expiresAt <= clock()
        ) {
            sessions.delete(sessionId);
            return null;
        }

        const a = account(session.userId);

        if (
            !a ||
            a.active !== 1 ||
            a.role !== session.role
        ) {
            sessions.delete(sessionId);
            return null;
        }

        return {
            ...session,
            active: true
        };
    }

    function authenticate(req) {
        const cookies = (
            req.headers.cookie || ""
        ).split(";")
            .map(value => value.trim())
            .filter(value =>
                value.startsWith(COOKIE_NAME + "=")
            );

        if (cookies.length !== 1) {
            return null;
        }

        const token = cookies[0].slice(
            COOKIE_NAME.length + 1
        );

        if (!/^[a-f0-9]{64}$/.test(token)) {
            return null;
        }

        const sessionId = tokenHash(token);

        const session =
            resolveSession(sessionId);

        if (!session) return null;

        return {
            ...session,
            sessionId
        };
    }

    function logout(sessionId) {
        sessions.delete(sessionId);
    }

    return Object.freeze({
        provision,
        login,
        resolveSession,
        authenticate,
        logout,
        cookieName: COOKIE_NAME,
        sessionTtlMs
    });
}
