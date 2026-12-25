// Run: npx tsx src/lib/auth/csrf.test.ts
import assert from "node:assert/strict";
import { isCrossSiteWrite } from "./csrf";

const check = (method: string, headers: Record<string, string>) =>
  isCrossSiteWrite(new Request("http://localhost/", { method, headers }));
const host = "192.168.1.5:9456";

assert.equal(check("GET", { "sec-fetch-site": "cross-site" }), false);
assert.equal(check("POST", { "sec-fetch-site": "same-origin" }), false);
assert.equal(check("POST", { "sec-fetch-site": "cross-site" }), true);
assert.equal(check("DELETE", { "sec-fetch-site": "same-site" }), true);
assert.equal(check("POST", { host, origin: `http://${host}` }), false);
assert.equal(check("POST", { host, origin: "http://192.168.1.5:9999" }), true);
assert.equal(check("POST", { host, origin: "null" }), true);
assert.equal(
  check("POST", {
    host: "app:9456",
    "x-forwarded-host": "sub.example",
    origin: "https://sub.example",
  }),
  false,
);
assert.equal(check("POST", { host }), false);
