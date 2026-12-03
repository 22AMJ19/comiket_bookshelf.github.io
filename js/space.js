// ウェブカタログの配置表記を、日・ホール・場所・テーブルに分ける。
// 例: 1日目(火)東7Ｇ25a
// 文字の全角半角は NFKC で揃える。Ｇ → G、１ → 1、ｶ → カ。

export const HALLS = [
  "東1", "東2", "東3", "東4", "東5", "東6", "東7",
  "西1", "西2", "西3", "西4",
  "南1", "南2", "南3", "南4",
];

const HALL_RANGES = {
  東: [1, 7],
  西: [1, 4],
  南: [1, 4],
};

const TABLE_RANK = { "": 0, a: 1, b: 2, ab: 3 };

const LOC_RE = /([\p{Script=Hiragana}\p{Script=Katakana}A-Za-z]{1,4})\s*[-－ー−‐]?\s*(\d{1,4})\s*(ab|a|b)?/giu;

export const SORTS = [
  { id: "day", label: "何日目" },
  { id: "hall", label: "ホール" },
  { id: "absent", label: "未参加" },
  { id: "unset", label: "未入力" },
];

export const FILTERS = [
  { id: "all", label: "すべて" },
  { id: "1", label: "1日目" },
  { id: "2", label: "2日目" },
  { id: "3", label: "3日目" },
  { id: "4", label: "4日目" },
  { id: "absent", label: "未参加" },
  { id: "unset", label: "未入力" },
];

export function emptySpace() {
  return {
    status: "unset",
    day: null,
    hall: null,
    block: null,
    number: null,
    table: null,
    source: "",
  };
}

export function canonBlock(block) {
  return [...String(block || "")].map((char) => char.toUpperCase()).join("");
}

function acceptedHall(area, num) {
  const range = HALL_RANGES[area];
  return Boolean(range && num >= range[0] && num <= range[1]);
}

export function hallIndex(hall) {
  const index = HALLS.indexOf(hall);
  return index === -1 ? 999 : index;
}

function blankOut(source, index, length) {
  return `${source.slice(0, index)}${" ".repeat(length)}${source.slice(index + length)}`;
}

function scoreLocation(match) {
  let score = 0;
  if (match[3]) score += 5;
  if ([...match[1]].length === 1) score += 3;
  if (match[2].length <= 2) score += 2;
  if (match[2].length >= 4 || Number(match[2]) > 120) score -= 4;
  return score;
}

export function parseSpace(input) {
  const source = String(input ?? "").trim();
  const warnings = [];
  if (!source) {
    return { ...emptySpace(), status: "empty", warnings, weekday: null };
  }
  const compact = source.normalize("NFKC").trim();
  if (/^(未参加|不参加|参加しない)$/.test(compact)) {
    return { ...emptySpace(), status: "absent", source, warnings, weekday: null };
  }

  let day = null;
  const dayMatch = compact.match(/(\d+)\s*日目/);
  if (dayMatch) {
    const value = Number(dayMatch[1]);
    if (value >= 1 && value <= 4) day = value;
    else warnings.push("何日目は1、2、3、4のいずれかです");
  }
  const weekdayMatch = compact.match(/([月火水木金土日])(?:曜|\))/);
  const weekday = weekdayMatch ? weekdayMatch[1] : null;

  const halls = [];
  const hallRe = /(東|西|南)\s*(\d{1,2})\s*(ホール)?/g;
  let hallMatch;
  while ((hallMatch = hallRe.exec(compact))) {
    const num = Number(hallMatch[2]);
    halls.push({
      area: hallMatch[1],
      num,
      hall: hallMatch[1] + String(num),
      index: hallMatch.index,
      raw: hallMatch[0],
      hasSuffix: Boolean(hallMatch[3]),
      ok: acceptedHall(hallMatch[1], num),
    });
  }
  const usable = halls.filter((hall) => hall.ok);
  const rejected = halls.filter((hall) => !hall.ok);
  if (!usable.length && rejected.length) {
    warnings.push(`ホール「${rejected[rejected.length - 1].hall}」は候補にありません`);
  }
  const chosen = usable.length
    ? [...usable].reverse().find((hall) => hall.hasSuffix) || usable[usable.length - 1]
    : null;

  let rest = compact;
  if (chosen) rest = blankOut(rest, chosen.index, chosen.raw.length);
  rest = rest
    .replace(/\d+\s*日目/g, " ")
    .replace(/[（(]\s*[月火水木金土日]\s*[)）]/g, " ")
    .replace(/[月火水木金土日]曜日?/g, " ")
    .replace(/ホール/g, " ")
    .replace(/(東|西|南)\s*地区/g, " ")
    .replace(/ブロック/g, " ")
    .replace(/[「」"'“”‘’]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/コミックマーケット\s*\d+/g, " ")
    .replace(/マーケット\s*\d+/g, " ")
    .replace(/コミケ\s*\d+/g, " ")
    .replace(/\bC\s*\d{2,4}\b/gi, " ");

  const locations = [...rest.matchAll(LOC_RE)];
  let block = null;
  let number = null;
  let table = null;
  if (locations.length) {
    const best = [...locations].sort((a, b) => scoreLocation(b) - scoreLocation(a) || b.index - a.index)[0];
    block = canonBlock(best[1]);
    number = best[2];
    table = best[3] ? best[3].toLowerCase() : null;
    if (Number(number) > 120) warnings.push("場所の番号を確認してください");
  }

  if (!day && !chosen && !block) {
    warnings.push("分割できませんでした。各項目を直接入力してください");
    return { ...emptySpace(), status: "empty", source, warnings, weekday };
  }
  if (weekday && !day) warnings.push(`曜日（${weekday}）は見つかりましたが、何日目は入っていません`);

  return {
    status: "set",
    day,
    hall: chosen ? chosen.hall : null,
    block,
    number,
    table,
    source,
    warnings,
    weekday,
  };
}

export function parseLocation(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { block: null, number: null, table: null };
  const compact = raw.normalize("NFKC");
  const match = compact.match(/^([\p{Script=Hiragana}\p{Script=Katakana}A-Za-z]{1,4})\s*[-－ー−‐]?\s*(\d{1,4})\s*(ab|a|b)?$/iu);
  if (!match) return { error: "場所は文字と数字です。例: G25、イ28" };
  return {
    block: canonBlock(match[1]),
    number: match[2],
    table: match[3] ? match[3].toLowerCase() : null,
  };
}

export function locationText(space) {
  if (!space?.block && !space?.number) return "";
  return `${space.block || ""}${space.number || ""}`;
}

export function formatSpace(space) {
  if (!space || !space.status || space.status === "unset") return "未入力";
  if (space.status === "absent") return "未参加";
  const place = `${space.block || ""}${space.number || ""}${space.table || ""}`;
  const parts = [];
  if (space.day) parts.push(`${space.day}日目`);
  if (space.hall) parts.push(space.hall);
  if (place) parts.push(place);
  return parts.join(" ") || "未入力";
}

export function spaceTone(space) {
  if (!space || !space.status || space.status === "unset") return "unset";
  if (space.status === "absent") return "absent";
  return "set";
}

function statusOf(circle) {
  return circle?.space?.status || "unset";
}

function groupOf(circle, mode) {
  const space = circle.space || emptySpace();
  const status = statusOf(circle);
  if (mode === "hall") {
    if (status === "absent") return { group: 1000, label: "未参加" };
    if (status !== "set") return { group: 1001, label: "未入力" };
    if (!space.hall) return { group: 900, label: "ホールが未入力" };
    return { group: hallIndex(space.hall), label: space.hall };
  }
  if (mode === "absent") {
    if (status === "absent") return { group: 0, label: "未参加" };
    if (status === "set") return { group: 1, label: "配置あり" };
    return { group: 2, label: "未入力" };
  }
  if (mode === "unset") {
    if (status !== "set" && status !== "absent") return { group: 0, label: "未入力" };
    if (status === "set") return { group: 1, label: "入力済み" };
    return { group: 2, label: "未参加" };
  }
  if (status === "absent") return { group: 6, label: "未参加" };
  if (status !== "set") return { group: 7, label: "未入力" };
  if (!space.day) return { group: 5, label: "日が未入力" };
  return { group: space.day, label: `${space.day}日目` };
}

function sortTuple(circle) {
  const space = circle.space || emptySpace();
  return [
    space.day || 9,
    hallIndex(space.hall),
    space.block || "\uffff",
    space.number ? Number(space.number) : 9999,
    TABLE_RANK[space.table] ?? 0,
    circle.name || "",
  ];
}

function compareTuple(a, b) {
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (typeof left === "string" || typeof right === "string") {
      const order = String(left).localeCompare(String(right), "ja");
      if (order) return order;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

export function matchesFilter(circle, filter) {
  if (!filter || filter === "all") return true;
  const status = statusOf(circle);
  if (filter === "absent") return status === "absent";
  if (filter === "unset") return status !== "set" && status !== "absent";
  return status === "set" && String(circle.space?.day || "") === String(filter);
}

export function circleGroups(circles, mode = "day") {
  const sorted = [...circles].sort((a, b) => {
    const groupOrder = groupOf(a, mode).group - groupOf(b, mode).group;
    if (groupOrder) return groupOrder;
    return compareTuple(sortTuple(a), sortTuple(b));
  });
  const groups = [];
  for (const circle of sorted) {
    const { label } = groupOf(circle, mode);
    const last = groups[groups.length - 1];
    if (!last || last.label !== label) groups.push({ label, items: [circle] });
    else last.items.push(circle);
  }
  return groups;
}
