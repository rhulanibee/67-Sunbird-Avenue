import { test } from "node:test";
import assert from "node:assert/strict";

import { extractBearerToken } from "../src/lib/session-header";

test("extracts the token from a standard Bearer header", () => {
  assert.equal(extractBearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
});

test("is case-insensitive and tolerates surrounding whitespace", () => {
  assert.equal(extractBearerToken("  bearer   token123  "), "token123");
  assert.equal(extractBearerToken("BEARER token456"), "token456");
});

test("rejects missing, malformed and empty headers", () => {
  assert.equal(extractBearerToken(null), null);
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken(""), null);
  assert.equal(extractBearerToken("Basic dXNlcjpwYXNz"), null);
  assert.equal(extractBearerToken("Bearer"), null);
  assert.equal(extractBearerToken("Bearer   "), null);
  assert.equal(extractBearerToken("Bearer a b"), null);
});
