import { assert, test } from "./harness.mjs";
import { circleHasName, circleMatchesPrefix, matchesPrefix, normalizeAliases, normalizeUrl, xLabel } from "../js/util.js";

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

test("別名は表示名と重複を除いて順に残す", () => {
  assert.deepEqual(
    normalizeAliases(["  別の名前  ", "表示名", "別の名前", "", "BETSU"], "表示名"),
    ["別の名前", "BETSU"],
  );
  assert.deepEqual(normalizeAliases(null, "表示名"), []);
  const circle = { name: "表示名", aliases: ["別の名前", "表示名"] };
  assert.equal(circleMatchesPrefix(circle, "別の"), true);
  assert.equal(circleMatchesPrefix(circle, "ない"), false);
  assert.equal(circleHasName(circle, "別の名前"), true);
  assert.equal(circleHasName(circle, "表示名"), true);
});
