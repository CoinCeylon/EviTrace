import crypto from "node:crypto";

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: "ADMIN" | "SENIOR_OFFICER" | "AUDITOR" | "REVIEWER" | "READ_ONLY";
  isActive: boolean;
}

export interface SessionRecord {
  id: string;
  csrfToken: string;
  user: AuthenticatedUser;
  expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();
const failedAttempts = new Map<string, { count: number; retryAt: number }>();
const maxSessions = 1000;

export function cleanExpiredSessions(now = Date.now()) {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
  for (const [key, attempt] of failedAttempts) {
    if (attempt.retryAt <= now) failedAttempts.delete(key);
  }
}

export function createSession(
  user: AuthenticatedUser,
  ttlMs = 8 * 60 * 60 * 1000,
): SessionRecord {
  cleanExpiredSessions();
  if (sessions.size >= maxSessions) {
    const oldest = [...sessions.entries()]
      .sort((left, right) => left[1].expiresAt - right[1].expiresAt)[0];
    if (oldest) sessions.delete(oldest[0]);
  }
  const session: SessionRecord = {
    id: crypto.randomBytes(32).toString("base64url"),
    csrfToken: crypto.randomBytes(32).toString("base64url"),
    user,
    expiresAt: Date.now() + ttlMs,
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(sessionId: string | null): SessionRecord | null {
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

export function destroySession(sessionId: string | null) {
  if (sessionId) sessions.delete(sessionId);
}

export function recordFailedAttempt(email: string): { blocked: boolean; retryAt: number } {
  const key = email.trim().toLowerCase().slice(0, 254);
  const now = Date.now();
  const attempt = failedAttempts.get(key);
  if (attempt && attempt.retryAt > now) {
    const next = { count: attempt.count + 1, retryAt: now + Math.min(300000, 1000 * 2 ** attempt.count) };
    failedAttempts.set(key, next);
    return { blocked: next.count >= 5, retryAt: next.retryAt };
  }
  const next = { count: 1, retryAt: now + 60000 };
  failedAttempts.set(key, next);
  return { blocked: false, retryAt: next.retryAt };
}

export function isAttemptBlocked(email: string): boolean {
  const attempt = failedAttempts.get(email.trim().toLowerCase().slice(0, 254));
  return !!attempt && attempt.count >= 5 && attempt.retryAt > Date.now();
}
