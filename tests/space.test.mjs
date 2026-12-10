import { assert, test } from "./harness.mjs";
import {
  formatSpace,
  matchesCircleFilters,
  parseLocation,
  parseSpace,
  parseSpaces,
} from "../js/space.js";

function picked(result) {
  return {
    status: result.status,
    day: result.day,
    hall: result.hall,
    block: result.block,
    number: result.number,
    table: result.table,
  };
}

test("カタログ表記を日・ホール・場所・テーブルに分ける", () => {
  assert.deepEqual(picked(parseSpace("1日目(火)東7Ｇ25a")), {
    status: "set",
    day: 1,
    hall: "東7",
    block: "G",
    number: "25",
    table: "a",
  });
});

test("空白とカタカナの場所を分ける", () => {
  assert.deepEqual(picked(parseSpace("1日目(土) 東1 イ28a")), {
    status: "set",
    day: 1,
    hall: "東1",
    block: "イ",
    number: "28",
    table: "a",
  });
});

test("ホール表記と全角数字を分ける", () => {
  assert.deepEqual(picked(parseSpace("東７ホール Ｉ45a")), {
    status: "set",
    day: null,
    hall: "東7",
    block: "I",
    number: "45",
    table: "a",
  });
});

test("地区とブロックを含む文から配置だけ取る", () => {
  assert.deepEqual(picked(parseSpace("火曜日 東地区 “ク”ブロック－23a (東１ホール)")), {
    status: "set",
    day: null,
    hall: "東1",
    block: "ク",
    number: "23",
    table: "a",
  });
  assert.ok(parseSpace("火曜日 東地区 “ク”ブロック－23a (東１ホール)").warnings.some((item) => item.includes("何日目")));
});

test("告知文の中の配置を、イベント番号と取り違えない", () => {
  const text = "あなたのサークル「限界プラネタリウム」は、コミックマーケット109で「火曜日 西地区 “の”ブロック－43a (西１ホール)」に配置されました";
  assert.deepEqual(picked(parseSpace(text)), {
    status: "set",
    day: null,
    hall: "西1",
    block: "の",
    number: "43",
    table: "a",
  });
});

test("日の直後に場所が続く表記を分ける", () => {
  assert.deepEqual(picked(parseSpace("1日目東ス17b")), {
    status: "set",
    day: 1,
    hall: null,
    block: "ス",
    number: "17",
    table: "b",
  });
});

test("テーブルabと先行ゼロを残す", () => {
  assert.deepEqual(picked(parseSpace("カ66ab")), {
    status: "set",
    day: null,
    hall: null,
    block: "カ",
    number: "66",
    table: "ab",
  });
  assert.deepEqual(picked(parseSpace("3日目(木)南2ま03b")), {
    status: "set",
    day: 3,
    hall: "南2",
    block: "ま",
    number: "03",
    table: "b",
  });
});

test("不参加と空欄", () => {
  assert.equal(parseSpace("未参加").status, "absent");
  assert.equal(parseSpace("不参加").status, "absent");
  assert.equal(parseSpace("  参加しない  ").status, "absent");
  assert.equal(parseSpace("").status, "empty");
  assert.equal(parseSpace("ただのメモ").status, "empty");
});

test("候補外のホールは採用しない", () => {
  const result = parseSpace("1日目東8A01a");
  assert.equal(result.hall, null);
  assert.equal(result.day, 1);
  assert.equal(result.block, "A");
  assert.equal(result.number, "01");
  assert.equal(result.table, "a");
});

test("現行カタログにある西4も受ける", () => {
  assert.equal(parseSpace("2日目西4Ａ01ab").hall, "西4");
  assert.equal(parseSpace("2日目西4Ａ01ab").table, "ab");
});

test("ホール名だけの行は、前の配置に含める", () => {
  const text = "1日目(火)東2ト17a\n東2ホール";
  assert.deepEqual(picked(parseSpace(text)), {
    status: "set",
    day: 1,
    hall: "東2",
    block: "ト",
    number: "17",
    table: "a",
  });
  assert.equal(parseSpaces(text).spaces.length, 1);
});

test("2日分のカタログ表記は2つの配置に分ける", () => {
  const text = "1日目(火)東2ト17a\n東2ホール\n2日目(水)西1Ａ03b\n西1ホール";
  const spaces = parseSpaces(text).spaces.map(picked);
  assert.deepEqual(spaces, [
    { status: "set", day: 1, hall: "東2", block: "ト", number: "17", table: "a" },
    { status: "set", day: 2, hall: "西1", block: "A", number: "03", table: "b" },
  ]);
});

test("2つの配置は、それぞれの日とホールで絞り込む", () => {
  const both = {
    id: "both",
    name: "二日",
    space: { status: "set", day: 1, hall: "東2", block: "ト", number: "17", table: "a" },
    spaces: [
      { status: "set", day: 1, hall: "東2", block: "ト", number: "17", table: "a" },
      { status: "set", day: 2, hall: "西1", block: "A", number: "03", table: "b" },
    ],
  };
  assert.equal(matchesCircleFilters(both, { day: "1" }), true);
  assert.equal(matchesCircleFilters(both, { day: "2" }), true);
  assert.equal(matchesCircleFilters(both, { day: "1", hall: "西1" }), false);
  assert.equal(matchesCircleFilters(both, { day: "2", hall: "西1" }), true);
  assert.equal(matchesCircleFilters(both, { unset: "unset" }), false);
});

test("場所欄の手入力", () => {
  assert.deepEqual(parseLocation("ｇ25"), { block: "G", number: "25", table: null });
  assert.deepEqual(parseLocation("イ28a"), { block: "イ", number: "28", table: "a" });
  assert.equal(typeof parseLocation("東ホール").error, "string");
});

test("表示用の文言", () => {
  assert.equal(formatSpace({ status: "unset" }), "未入力");
  assert.equal(formatSpace({ status: "absent" }), "不参加");
  assert.equal(formatSpace({ status: "set", day: 1, hall: "東7", block: "G", number: "25", table: "a" }), "1日目 東7 G25a");
  assert.equal(formatSpace({ status: "set", day: 3, hall: "東2", block: "セ", number: "48", table: "b" }), "3日目 東2 セ48b");
  assert.equal(formatSpace({ status: "set", day: 3, hall: "東2", block: "null", number: null, table: null }), "3日目 東2");
});

test("何日目か未参加、ホール、未入力を別々に絞り込む", () => {
  const circles = [
    circle("unset", { status: "unset" }, "う"),
    circle("absent", { status: "absent" }, "あ"),
    circle("d2", { status: "set", day: 2, hall: "東1", block: "ア", number: "1", table: "a" }, "い"),
    circle("d1-west", { status: "set", day: 1, hall: "西1", block: "A", number: "2", table: "b" }, "え"),
    circle("d1-east", { status: "set", day: 1, hall: "東7", block: "G", number: "10", table: "a" }, "お"),
    circle("d1-early", { status: "set", day: 1, hall: "東7", block: "G", number: "2", table: "a" }, "か"),
  ];
  const ids = (filters) => circles.filter((item) => matchesCircleFilters(item, filters)).map((item) => item.id).sort();
  assert.deepEqual(ids({}), ["absent", "d1-early", "d1-east", "d1-west", "d2", "unset"]);
  assert.deepEqual(ids({ day: "1" }), ["d1-early", "d1-east", "d1-west"]);
  assert.deepEqual(ids({ day: "absent" }), ["absent"]);
  assert.deepEqual(ids({ hall: "東7" }), ["d1-early", "d1-east"]);
  assert.deepEqual(ids({ unset: "unset" }), ["unset"]);
  assert.deepEqual(ids({ day: "1", hall: "西1" }), ["d1-west"]);
  assert.deepEqual(ids({ day: "1", unset: "unset" }), []);
  assert.deepEqual(ids({ day: "all", hall: "all", unset: "all" }), ["absent", "d1-early", "d1-east", "d1-west", "d2", "unset"]);
});

function circle(id, space, name) {
  return { id, name, space };
}
