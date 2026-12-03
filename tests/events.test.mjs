import { assert, test } from "./harness.mjs";
import { canonicalEvent, chosenEvent, listEvents } from "../js/events.js";

test("コミケの番号をC109の形にする", () => {
  assert.equal(canonicalEvent("C109"), "C109");
  assert.equal(canonicalEvent("c109"), "C109");
  assert.equal(canonicalEvent("コミケ109"), "C109");
  assert.equal(canonicalEvent("コミックマーケット109"), "C109");
  assert.equal(canonicalEvent("Ｃ１０９"), "C109");
  assert.equal(canonicalEvent("東7"), "");
  assert.equal(canonicalEvent("G25"), "");
});

test("表示する回は、選んでいなければ番号が一番新しい", () => {
  const circles = [
    { events: { C107: {}, C109: {} } },
    { events: { C108: {} } },
  ];
  assert.deepEqual(listEvents({ circles, knownEvents: ["C110"] }), ["C110", "C109", "C108", "C107"]);
  assert.equal(chosenEvent({ eventName: "", knownEvents: [] }, circles), "C109");
  assert.equal(chosenEvent({ eventName: "C108", knownEvents: [] }, circles), "C108");
  assert.equal(chosenEvent({ eventName: "C110", knownEvents: [] }, circles), "C109");
});
