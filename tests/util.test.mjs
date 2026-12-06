import { assert, test } from "./harness.mjs";
import { matchesPrefix, normalizeUrl, xLabel } from "../js/util.js";

test("XのURLをhttpsに揃える", () => {
  assert.equal(normalizeUrl(""), "");
  assert.equal(normalizeUrl("@comic_alice"), "https://x.com/comic_alice");
  assert.equal(normalizeUrl("x.com/comic_alice"), "https://x.com/comic_alice");
  assert.equal(normalizeUrl("https://twitter.com/comic_alice"), "https://twitter.com/comic_alice");
  assert.equal(typeof normalizeUrl("javascript:alert(1)").error, "string");
  assert.equal(xLabel("https://x.com/comic_alice"), "@comic_alice");
});

test("サークル名は先頭の文字で絞る", () => {
  assert.equal(matchesPrefix("AAA", "AA"), true);
  assert.equal(matchesPrefix("AAB", "AA"), true);
  assert.equal(matchesPrefix("AAC", "aa"), true);
  assert.equal(matchesPrefix("AAD", " AA "), true);
  assert.equal(matchesPrefix("BAA", "AA"), false);
  assert.equal(matchesPrefix("XAA", "AA"), false);
});
