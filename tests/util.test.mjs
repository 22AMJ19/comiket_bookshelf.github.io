import { assert, test } from "./harness.mjs";
import { normalizeUrl, xLabel } from "../js/util.js";

test("XのURLをhttpsに揃える", () => {
  assert.equal(normalizeUrl(""), "");
  assert.equal(normalizeUrl("@comic_alice"), "https://x.com/comic_alice");
  assert.equal(normalizeUrl("x.com/comic_alice"), "https://x.com/comic_alice");
  assert.equal(normalizeUrl("https://twitter.com/comic_alice"), "https://twitter.com/comic_alice");
  assert.equal(typeof normalizeUrl("javascript:alert(1)").error, "string");
  assert.equal(xLabel("https://x.com/comic_alice"), "@comic_alice");
});
