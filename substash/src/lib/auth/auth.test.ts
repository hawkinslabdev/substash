// Run: npx tsx src/lib/auth/auth.test.ts
import assert from "node:assert/strict";
import { sha256hex } from "../utils/crypto";
import { clearAttempts, recordAttempt, type Attempts } from "./lockout";
import { hashPin, isLegacyHash, verifyPin } from "./pin";
import { createSessionToken, validateSessionToken } from "./session";

// PIN hashes are salted, and the old format still verifies
const stored = await hashPin("123456");
assert.notEqual(stored, await hashPin("123456"));
assert.equal(await verifyPin("123456", stored), true);
assert.equal(await verifyPin("123457", stored), false);
const legacy = await sha256hex("123456");
assert.equal(isLegacyHash(legacy), true);
assert.equal(isLegacyHash(stored), false);
assert.equal(await verifyPin("123456", legacy), true);
assert.equal(await verifyPin("123457", legacy), false);

// Three attempts per address, other addresses unaffected, expires on its own
let attempts: Attempts = {};
const attempt = (ip: string, now?: number) => recordAttempt(attempts, ip, now);
assert.deepEqual(
  [1, 2, 3, 4].map(() => attempt("a")),
  [false, false, false, true],
);
assert.equal(attempt("b"), false);
assert.equal(attempt("a", Date.now() + 31 * 60_000), false);

// A correct PIN clears its own address only
attempts = {};
for (let i = 0; i < 3; i++) attempt("a");
attempt("b");
clearAttempts(attempts, "b");
assert.equal(attempts.total.count, 3);
assert.equal(attempt("a"), true);

// Thirty attempts from different addresses block everyone
attempts = {};
for (let i = 0; i < 30; i++) assert.equal(attempt(`ip${i}`), false);
assert.equal(attempt("new"), true);

// Logging out ends every earlier session
const { token } = await createSessionToken(stored, "secret", 0);
const valid = (hours: number, validFrom?: number) =>
  validateSessionToken(token, stored, "secret", hours, validFrom);
assert.equal(await valid(720), true);
assert.equal(await valid(720, Date.now()), false);
