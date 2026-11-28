import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "./password.js";
import { createSession, getSession, destroySession } from "./session.js";

test("password hash is salted and verifies correctly", async () => {
  const hash = await hashPassword("development-password-123");
  assert.notEqual(hash, "development-password-123");
  assert.equal(await verifyPassword("development-password-123", hash), true);
});

test("incorrect password is rejected", async () => {
  const hash = await hashPassword("development-password-123");
  assert.equal(await verifyPassword("incorrect-password", hash), false);
});

test("session creation and logout invalidation", () => {
  const session = createSession({
    id: "test-user",
    fullName: "Test User",
    email: "test@example.com",
    role: "READ_ONLY",
    isActive: true,
  }, 1000);
  assert.ok(getSession(session.id));
  destroySession(session.id);
  assert.equal(getSession(session.id), null);
});

test("malformed password encoding is rejected", async () => {
  assert.equal(await verifyPassword("password", "not-a-valid-encoding"), false);
});
