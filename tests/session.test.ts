import { test } from "node:test";
import assert from "node:assert/strict";

import { collectSessionTokens, extractBearerToken } from "../src/lib/session-header";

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

test("orders explicit credentials before forwarded tokens and the ambient cookie", () => {
  const tokens = collectSessionTokens({
    cookie: "cookie-token",
    authorization: "Bearer bearer-token",
    customHeader: "custom-token",
    forwarded: "forwarded-a,forwarded-b",
    query: "query-token",
  });
  assert.deepEqual(tokens, [
    "bearer-token",
    "custom-token",
    "query-token",
    "forwarded-a",
    "forwarded-b",
    "cookie-token",
  ]);
});

test("deduplicates tokens across transports and drops empties/garbage", () => {
  const tokens = collectSessionTokens({
    cookie: "same-token",
    authorization: "Bearer same-token",
    customHeader: "  ",
    forwarded: "same-token,,other-token",
    query: "a,b",
  });
  assert.deepEqual(tokens, ["same-token", "other-token"]);
});

test("returns an empty list when nothing is present", () => {
  assert.deepEqual(collectSessionTokens({}), []);
  assert.deepEqual(
    collectSessionTokens({ cookie: "", authorization: null, customHeader: undefined, forwarded: null, query: "" }),
    [],
  );
});
