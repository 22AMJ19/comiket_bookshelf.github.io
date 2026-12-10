import { mountAuthorDetail, mountAuthorList } from "../js/authors.js";
import { mountBookDetail, mountBookForm, mountBookList } from "../js/books.js";
import { mountCircleDetail, mountCircleForm, mountCircleList } from "../js/circles.js";
import { setDirty } from "../js/router.js";
import { mountSettings } from "../js/settings.js";
import { store } from "../js/store.js";
import { formatSpace } from "../js/space.js";

const failures = [];
let unmount = () => {};

function step(name) {
  document.documentElement.dataset.step = name;
}

function show(mount, ...args) {
  unmount();
  const view = document.getElementById("view");
  view.replaceChildren();
  unmount = mount(view, ...args) || (() => {});
}

function expect(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}

function includes(name, text) {
  const body = document.getElementById("view").innerText;
  if (!body.includes(text)) failures.push(`${name}: 「${text}」が画面にありません`);
}

async function waitFor(pred, label, ms = 6000) {
  const start = performance.now();
  while (performance.now() - start < ms) {
    if (pred()) return true;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  const toast = document.getElementById("toast")?.textContent || "";
  failures.push(`timeout ${label}${toast ? ` / ${toast}` : ""}`);
  return false;
}

async function wipe() {
  for (const book of [...store.books]) {
    if (book.title.startsWith("テスト")) await store.deleteBook(book.id);
  }
  for (const author of [...store.authors]) {
    if (author.name.startsWith("テスト")) await store.deleteAuthor(author.id);
  }
  for (const circle of [...store.circles]) {
    if (circle.name.startsWith("テスト")) await store.deleteCircle(circle.id);
  }
}

function pasteText(node, text) {
  const data = new DataTransfer();
  data.setData("text/plain", text);
  const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
  node.dispatchEvent(event);
}

function titles() {
  return [...document.querySelectorAll(".row-title")].map((node) => node.textContent);
}

function circleOptionLabels() {
  return [...document.querySelectorAll("#book-circle-list [role='option']")].map((node) => node.textContent);
}

function typeCircle(query) {
  const input = document.getElementById("book-circle");
  if (!input) {
    failures.push("サークルの入力欄がありません");
    return [];
  }
  input.focus();
  input.value = query;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return circleOptionLabels();
}

function chooseCircle(label) {
  const option = [...document.querySelectorAll("#book-circle-list [role='option']")].find((node) => node.textContent === label);
  if (!option) {
    failures.push(`サークル候補に「${label}」がありません`);
    return;
  }
  option.click();
}

function setFilter(id, value) {
  const select = document.getElementById(id);
  if (!select) {
    failures.push(`絞り込み ${id} がありません`);
    return;
  }
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

async function imageFile() {
  const canvas = document.createElement("canvas");
  canvas.width = 90;
  canvas.height = 140;
  const context = canvas.getContext("2d");
  context.fillStyle = "#b8432f";
  context.fillRect(0, 0, 90, 140);
  context.fillStyle = "#f7f1e6";
  context.fillRect(22, 16, 48, 108);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return new File([blob], "cover.png", { type: "image/png" });
}

async function wideImageFile() {
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 80;
  const context = canvas.getContext("2d");
  context.fillStyle = "#245c32";
  context.fillRect(0, 0, 200, 80);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return new File([blob], "extra.png", { type: "image/png" });
}

async function scenario() {
  step("init");
  await store.init();
  await wipe();
  await store.updateSettings({ eventName: "C109" });

  const sidenav = getComputedStyle(document.querySelector(".sidenav")).display;
  const tabbar = getComputedStyle(document.querySelector(".tabbar")).display;
  if (window.innerWidth >= 880) {
    expect("広い画面のサイドメニュー", sidenav, "flex");
    expect("広い画面の下タブ", tabbar, "none");
  } else {
    expect("狭い画面のサイドメニュー", sidenav, "none");
    expect("狭い画面の下タブ", tabbar, "grid");
  }

  step("east");
  show(mountCircleForm);
  document.getElementById("circle-name").value = "テスト東サークル";
  document.getElementById("circle-comment").value = "朝一で並ぶ";
  const raw = document.getElementById("space-raw");
  pasteText(raw, "1日目(火)東7Ｇ25a");
  expect("貼り付け後の原文", raw.value, "1日目(火)東7Ｇ25a");
  expect("何日目", document.getElementById("space-day").value, "1");
  expect("ホール", document.getElementById("space-hall").value, "東7");
  expect("場所", document.getElementById("space-location").value, "G25");
  expect("テーブル", document.getElementById("space-table").value, "a");
  includes("配置プレビュー", "1日目 東7 G25a");

  const authorSearch = document.getElementById("author-search");
  authorSearch.value = "テスト作者";
  authorSearch.dispatchEvent(new Event("input", { bubbles: true }));
  const createAuthor = [...document.querySelectorAll(".suggest-item")].find((node) => node.textContent.includes("テスト作者"));
  if (!createAuthor) failures.push("作者を作るボタンがありません");
  else createAuthor.click();
  const authorUrl = document.querySelector(".author-row input");
  if (!authorUrl) failures.push("作者のURL欄がありません");
  else {
    authorUrl.value = "@comic_alice";
    authorUrl.dispatchEvent(new Event("input", { bubbles: true }));
  }
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => store.circles.some((circle) => circle.name === "テスト東サークル"), "東サークルの保存")) return;
  const east = store.circles.find((circle) => circle.name === "テスト東サークル");
  expect("保存した配置", formatSpace(east.space), "1日目 東7 G25a");
  expect("保存したコメント", east.comment, "朝一で並ぶ");
  await store.selectEvent("C110");
  expect("別の回は未入力", formatSpace(store.getCircle(east.id).space), "未入力");
  expect("元の回は残る", formatSpace(store.getCircle(east.id).events?.C109?.space), "1日目 東7 G25a");
  await store.selectEvent("C109");
  expect("C109に戻る", formatSpace(store.getCircle(east.id).space), "1日目 東7 G25a");
  const alice = store.authors.find((author) => author.name === "テスト作者");
  expect("作者のX", alice?.xUrl || "", "https://x.com/comic_alice");

  show(mountCircleDetail, east.id);
  includes("詳細の日", "1日目");
  includes("詳細のホール", "東7");
  includes("詳細の場所", "G25a");
  includes("詳細の配置は1行", "1日目 東7 G25a");
  if (document.querySelector(".hero-day, .hero-hall, .hero-loc")) failures.push("配置が行に分かれています");
  if (/\bnull\b/i.test(document.getElementById("view").innerText)) failures.push("サークル詳細に null が出ています");
  includes("詳細のコメント", "朝一で並ぶ");
  includes("詳細の作者", "テスト作者");
  const xLink = [...document.querySelectorAll("a")].find((node) => node.textContent === "@comic_alice");
  expect("Xリンク", xLink?.getAttribute("href") || "", "https://x.com/comic_alice");
  expect("Xリンクの別タブ", xLink?.getAttribute("target") || "", "_blank");
  if (document.getElementById("view").textContent.includes("別の回を追加")) {
    failures.push("サークル詳細に別の回の追加があります");
  }
  if (!document.getElementById("event-switch")) failures.push("サークル詳細で回を切り替えられません");

  show(mountCircleForm, east.id);
  if (!document.getElementById("view").textContent.includes("別の回を追加")) {
    failures.push("サークルの編集に別の回の追加がありません");
  }
  const aliasInput = document.getElementById("circle-alias");
  aliasInput.value = "テスト東サークル";
  document.getElementById("circle-alias-add").click();
  if ([...document.querySelectorAll("#circle-aliases span")].some((node) => node.textContent === "テスト東サークル")) {
    failures.push("サークル名と同じ別名が登録されています");
  }
  aliasInput.value = "別名義イースト";
  document.getElementById("circle-alias-add").click();
  if (![...document.querySelectorAll("#circle-aliases span")].some((node) => node.textContent === "別名義イースト")) {
    failures.push("追加した別名が編集画面に出ません");
  }
  aliasInput.value = "もう一つの別名";
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => {
    const saved = store.getCircle(east.id);
    return saved?.aliases?.includes("別名義イースト") && saved?.aliases?.includes("もう一つの別名");
  }, "別名の保存")) return;
  expect("表示名は1つのまま", store.getCircle(east.id).name, "テスト東サークル");
  show(mountCircleDetail, east.id);
  if (document.getElementById("view").textContent.includes("別名義イースト")) {
    failures.push("詳細に別名が出ています");
  }
  show(mountCircleList);
  const shownNames = titles();
  if (!shownNames.includes("テスト東サークル")) failures.push("一覧に表示名がありません");
  if (shownNames.includes("別名義イースト") || shownNames.includes("もう一つの別名")) {
    failures.push("別名が一覧の名前になっています");
  }
  if (shownNames.filter((text) => text === "テスト東サークル").length !== 1) {
    failures.push("表示名が複数出ています");
  }
  const aliasSearch = document.querySelector('input[type="search"]');
  aliasSearch.value = "別名義";
  aliasSearch.dispatchEvent(new Event("input", { bubbles: true }));
  expect("別名で検索", titles(), ["テスト東サークル"]);

  step("west");
  show(mountCircleForm);
  if (document.querySelector(".suggest-item")) failures.push("検索前に作者が出ています");
  document.getElementById("circle-name").value = "テスト西サークル";
  document.querySelector('input[name="space-status"][value="set"]').click();
  document.getElementById("space-day").value = "2";
  document.getElementById("space-hall").value = "西4";
  const location = document.getElementById("space-location");
  const table = document.getElementById("space-table");
  location.value = "A01a";
  table.value = "b";
  location.dispatchEvent(new Event("input", { bubbles: true }));
  if (!document.getElementById("space-preview").classList.contains("warn")) {
    failures.push("場所とテーブルの不一致を画面が知らせていません");
  }
  location.value = "Ａ01";
  table.value = "ab";
  location.dispatchEvent(new Event("input", { bubbles: true }));
  includes("手入力プレビュー", "2日目 西4 A01ab");
  const search = document.getElementById("author-search");
  search.value = "テスト作者";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  const existing = [...document.querySelectorAll(".suggest-item")].find((node) => node.textContent === "テスト作者");
  if (!existing) failures.push("既存の作者を選べません");
  else existing.click();
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => store.circles.some((circle) => circle.name === "テスト西サークル"), "西サークルの保存")) return;
  const west = store.circles.find((circle) => circle.name === "テスト西サークル");
  expect("西の配置", formatSpace(west.space), "2日目 西4 A01ab");
  expect("作者は両方のサークル", store.circlesForAuthor(alice.id).map((circle) => circle.name).sort(), ["テスト東サークル", "テスト西サークル"]);

  show(mountCircleForm);
  document.getElementById("circle-name").value = "テスト欠席サークル";
  document.getElementById("space-raw").value = "未参加";
  document.getElementById("split-space").click();
  expect("未参加ラジオ", document.querySelector('input[name="space-status"]:checked')?.value, "absent");
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => store.circles.some((circle) => circle.name === "テスト欠席サークル"), "欠席サークルの保存")) return;
  const absentCircle = store.circles.find((circle) => circle.name === "テスト欠席サークル");
  show(mountCircleDetail, absentCircle.id);
  includes("詳細の不参加", "不参加");
  if (document.getElementById("view").innerText.includes("未参加")) failures.push("詳細に未参加が残っています");

  show(mountCircleForm);
  document.getElementById("circle-name").value = "テスト未入力サークル";
  document.getElementById("circle-comment").value = "まだわからない";
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => store.circles.some((circle) => circle.name === "テスト未入力サークル"), "未入力サークルの保存")) return;

  step("list");
  show(mountCircleList);
  if (document.querySelector(".sort button")) failures.push("並び替えボタンが残っています");
  includes("一覧のコメント", "朝一で並ぶ");
  setFilter("filter-day", "1");
  expect("1日目だけ", titles(), ["テスト東サークル"]);
  setFilter("filter-hall", "西4");
  expect("1日目かつ西4は空", titles(), []);
  includes("条件に合うものがない", "この条件のサークルはありません");
  setFilter("filter-day", "all");
  expect("西4だけ", titles(), ["テスト西サークル"]);
  setFilter("filter-hall", "all");
  setFilter("filter-day", "absent");
  expect("未参加だけ", titles(), ["テスト欠席サークル"]);
  setFilter("filter-day", "all");
  setFilter("filter-unset", "unset");
  expect("未入力だけ", titles(), ["テスト未入力サークル"]);
  setFilter("filter-unset", "all");
  const listSearch = document.querySelector('input[type="search"]');
  listSearch.value = "朝一";
  listSearch.dispatchEvent(new Event("input", { bubbles: true }));
  expect("コメント検索", [...document.querySelectorAll(".row-title")].map((node) => node.textContent), ["テスト東サークル"]);

  step("two-days");
  show(mountCircleForm);
  document.getElementById("circle-name").value = "テスト二日サークル";
  pasteText(
    document.getElementById("space-raw"),
    "1日目(火)東2ト17a\n東2ホール\n2日目(水)西1Ａ03b\n西1ホール",
  );
  expect("ホール行の何日目", document.getElementById("space-day").value, "1");
  expect("ホール行のホール", document.getElementById("space-hall").value, "東2");
  expect("ホール行の場所", document.getElementById("space-location").value, "ト17");
  expect("ホール行のテーブル", document.getElementById("space-table").value, "a");
  if (document.getElementById("space2-wrap")?.hidden) failures.push("2日目の入力が出ていません");
  expect("2件目の何日目", document.getElementById("space2-day").value, "2");
  expect("2件目のホール", document.getElementById("space2-hall").value, "西1");
  expect("2件目の場所", document.getElementById("space2-location").value, "A03");
  expect("2件目のテーブル", document.getElementById("space2-table").value, "b");
  document.getElementById("author-search").value = "テスト二日作者";
  document.getElementById("circle-author-add").click();
  if (![...document.querySelectorAll(".author-row strong")].some((node) => node.textContent === "テスト二日作者")) {
    failures.push("新しい作者を作れません");
  }
  document.getElementById("circle-form").requestSubmit();
  if (!await waitFor(() => store.circles.some((circle) => circle.name === "テスト二日サークル"), "二日サークルの保存")) return;
  const both = store.circles.find((circle) => circle.name === "テスト二日サークル");
  expect("1つ目の配置", formatSpace(both?.spaces?.[0]), "1日目 東2 ト17a");
  expect("2つ目の配置", formatSpace(both?.spaces?.[1]), "2日目 西1 A03b");
  const newbie = store.authors.find((author) => author.name === "テスト二日作者");
  if (!both?.authorIds?.includes(newbie?.id)) failures.push("新しく作った作者がサークルに入っていません");
  show(mountCircleList);
  setFilter("filter-day", "1");
  if (!titles().includes("テスト二日サークル")) failures.push("1日目に2日参加のサークルが出ません");
  setFilter("filter-day", "2");
  if (!titles().includes("テスト二日サークル")) failures.push("2日目に2日参加のサークルが出ません");
  setFilter("filter-hall", "東2");
  if (titles().includes("テスト二日サークル")) failures.push("別の日のホールまで一緒に絞り込めています");
  setFilter("filter-day", "all");
  setFilter("filter-hall", "all");
  show(mountCircleDetail, both.id);
  includes("詳細の1つ目", "ト17a");
  includes("詳細の2つ目", "A03b");

  step("book");
  await store.saveAuthor({ name: "テスト西だけの作者", xUrl: "", circleIds: [west.id] });
  for (const name of ["テストAAA", "テストAAB", "テストAAC", "テストAAD", "テストBAA"]) {
    await store.saveCircle({ name, authorIds: [] });
  }
  show(mountBookForm);
  if (document.querySelector("#book-authors input")) failures.push("サークル未選択なのに作者が表示されています");
  typeCircle("テスト東");
  chooseCircle("テスト東サークル");
  const touched = document.querySelector("#book-authors input");
  if (!touched) failures.push("東サークルの作者チェックがありません");
  else {
    touched.click();
    touched.click();
  }
  if (!document.querySelector("#book-authors input:checked")) failures.push("作者のチェックを戻せていません");
  typeCircle("");
  chooseCircle("新しく作る…");
  const leftover = [...document.querySelectorAll("#book-authors .check span")].map((node) => node.textContent);
  if (leftover.some((text) => text.includes("テスト作者"))) {
    failures.push("新しく作るあとに前のサークルの作者が残っています");
  }
  const newCircleName = document.getElementById("book-circle-name");
  if (!newCircleName || newCircleName.closest("[hidden]")) failures.push("新しいサークル名の入力が出ていません");
  includes("新しいサークルの案内", "新しいサークルには、下から作者を追加できます。");

  show(mountBookForm);
  if (document.querySelector("#book-authors input")) failures.push("作り直し後も作者が表示されています");
  document.getElementById("book-title").value = "テスト本";
  const emptyCircle = typeCircle("");
  if (!emptyCircle.includes("未設定") || !emptyCircle.includes("新しく作る…")) {
    failures.push("未設定か、新しく作るが候補にありません");
  }
  const listed = typeCircle("テストAA");
  expect(
    "AAで始まるサークル",
    listed.filter((text) => text.startsWith("テスト")),
    ["テストAAA", "テストAAB", "テストAAC", "テストAAD"],
  );
  if (listed.includes("テストBAA") || listed.includes("テスト東サークル")) {
    failures.push("先頭が違うサークルが候補に入っています");
  }
  const aliasHit = typeCircle("別名義");
  if (!aliasHit.includes("テスト東サークル")) failures.push("別名の先頭でサークルが出ません");
  if (aliasHit.some((text) => text.includes("別名義"))) failures.push("別名そのものが候補になっています");
  typeCircle("テスト東");
  chooseCircle("テスト東サークル");
  const eastLabels = [...document.querySelectorAll("#book-authors .check span")].map((node) => node.textContent);
  if (!eastLabels.some((text) => text.includes("テスト作者"))) failures.push("選んだサークルの作者が表示されていません");
  if (eastLabels.some((text) => text.includes("テスト西だけの作者"))) failures.push("ほかのサークルの作者が表示されています");
  typeCircle("テスト西");
  chooseCircle("テスト西サークル");
  const westLabels = [...document.querySelectorAll("#book-authors .check span")].map((node) => node.textContent);
  if (!westLabels.some((text) => text.includes("テスト西だけの作者"))) failures.push("切り替えたサークルの作者が表示されていません");
  typeCircle("テスト東");
  chooseCircle("テスト東サークル");
  const checked = [...document.querySelectorAll("#book-authors input:checked")].map((node) => node.parentElement.textContent);
  if (!checked.some((text) => text.includes("テスト作者"))) failures.push("サークルの作者が本に入っていません");
  document.getElementById("book-new-author").value = "テスト不正作者";
  document.getElementById("book-new-author-x").value = "javascript:alert(1)";
  [...document.querySelectorAll("button")].find((node) => node.textContent === "作者を追加")?.click();
  const authorError = document.getElementById("book-author-error");
  if (!authorError || authorError.hidden || !authorError.textContent.includes("https://x.com")) {
    failures.push(`不正なURLの説明がありません: ${authorError?.textContent || ""}`);
  }
  if ([...document.querySelectorAll("#book-authors .check span")].some((node) => node.textContent.includes("テスト不正作者"))) {
    failures.push("不正なURLの作者が追加されています");
  }
  const saveButton = [...document.querySelectorAll("#book-form button")].find((node) => node.textContent === "保存");
  const nextButton = [...document.querySelectorAll("#book-form button")].find((node) => node.textContent === "保存して次を登録");
  if (!saveButton || saveButton.disabled) failures.push("保存ボタンが押せません");
  if (!nextButton || nextButton.disabled) failures.push("保存して次を登録ボタンが押せません");
  document.getElementById("book-form").requestSubmit();
  if (store.books.some((book) => book.title === "テスト本")) failures.push("不正なURLのまま保存できてしまいました");
  if (!document.getElementById("book-author-error")?.textContent.includes("https://x.com")) {
    failures.push("保存時に不正なURLの説明がありません");
  }
  document.getElementById("book-new-author").value = "テスト追加作者";
  document.getElementById("book-new-author-x").value = "@comic_bob";
  [...document.querySelectorAll("button")].find((node) => node.textContent === "作者を追加")?.click();
  if (!document.getElementById("book-author-error")?.hidden) failures.push("正しいURLなのにエラーが残っています");
  const file = await imageFile();
  const input = document.getElementById("book-photo");
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  step("crop");
  input.dispatchEvent(new Event("change", { bubbles: true }));
  if (!await waitFor(() => document.getElementById("crop-use"), "トリミング画面")) return;
  document.body.dispatchEvent(new ClipboardEvent("paste", {
    clipboardData: (() => {
      const data = new DataTransfer();
      data.items.add(file);
      return data;
    })(),
    bubbles: true,
    cancelable: true,
  }));
  if (document.querySelectorAll(".crop-dialog").length !== 1) {
    failures.push("トリミング中の貼り付けで、別のトリミングが開きました");
  }
  document.getElementById("crop-ratio").click();
  document.getElementById("crop-use").click();
  if (!await waitFor(() => {
    const node = document.querySelector(".photo-slot img");
    return node && node.src && !node.hidden;
  }, "トリミング後のプレビュー")) return;
  const wide = await wideImageFile();
  const wideInput = document.getElementById("book-photo");
  const wideTransfer = new DataTransfer();
  wideTransfer.items.add(wide);
  wideInput.files = wideTransfer.files;
  wideInput.dispatchEvent(new Event("change", { bubbles: true }));
  if (!await waitFor(() => document.getElementById("crop-wide"), "横長のトリミング")) return;
  document.getElementById("crop-full").click();
  document.getElementById("crop-use").click();
  if (!await waitFor(() => document.querySelectorAll(".photo-slot img").length === 2, "写真が2枚")) return;
  includes("おまけ", "おまけ");
  const shots = [...document.querySelectorAll(".photo-slot img")];
  if (!await waitFor(() => shots.some((img) => img.naturalWidth > img.naturalHeight), "横長のプレビュー")) return;
  document.getElementById("book-new-author").value = "テスト保存作者";
  document.getElementById("book-new-author-x").value = "@comic_carol";
  document.getElementById("book-form").requestSubmit();
  if (!await waitFor(() => store.books.some((book) => book.title === "テスト本"), "本の保存")) return;
  const book = store.books.find((item) => item.title === "テスト本");
  const eastAfter = store.getCircle(east.id);
  const bob = store.authors.find((author) => author.name === "テスト追加作者");
  const carol = store.authors.find((author) => author.name === "テスト保存作者");
  expect("追加作者のX", bob?.xUrl || "", "https://x.com/comic_bob");
  expect("保存時に登録した作者のX", carol?.xUrl || "", "https://x.com/comic_carol");
  if (!eastAfter.authorIds.includes(bob?.id)) failures.push("本で作った作者がサークルに入っていません");
  if (!book.authorIds.includes(carol?.id)) failures.push("入力したまま保存した作者が本に入っていません");
  if (!eastAfter.authorIds.includes(carol?.id)) failures.push("入力したまま保存した作者がサークルに入っていません");
  if (!book.photoIds || book.photoIds.length !== 2) failures.push("本の写真が2枚保存されていません");
  expect("表紙は1枚目", book.photoId, book.photoIds?.[0] || "");

  show(mountBookDetail, book.id);
  if (!await waitFor(() => document.querySelectorAll(".detail-photo img").length === 2, "本の詳細写真")) return;
  if (!await waitFor(() => [...document.querySelectorAll(".detail-photo img")].some((img) => img.naturalWidth > img.naturalHeight), "詳細の横長写真")) return;
  includes("本のタイトル", "テスト本");
  includes("本のサークル", "テスト東サークル");
  includes("本の作者", "テスト追加作者");
  includes("保存時の作者", "テスト保存作者");

  show(mountCircleList);
  if (!await waitFor(() => document.querySelector(".cover img")?.src, "一覧の写真")) return;
  const eastRow = [...document.querySelectorAll(".row")].find((node) => node.textContent.includes("テスト東サークル"));
  if (!eastRow?.querySelector(".cover img")?.src) failures.push("サークル一覧の写真が1枚出ていません");

  show(mountAuthorList);
  if (!await waitFor(() => [...document.querySelectorAll(".row")].some((node) => node.textContent.includes("テスト作者") && node.querySelector(".cover img")?.src), "作者一覧の写真")) return;
  show(mountAuthorDetail, alice.id);
  includes("作者のサークル1", "テスト東サークル");
  includes("作者のサークル2", "テスト西サークル");
  includes("作者のX", "@comic_alice");
  includes("作者の本", "テスト本");
  const authorSpace = document.getElementById("view").innerText;
  if (!authorSpace.includes("1日目 東7 G25a") || !authorSpace.includes("2日目 西4 A01ab")) {
    failures.push("作者の詳細に、所属サークルの配置が出ていません");
  }

  const photoIds = book.photoIds;
  await store.init();
  const reloaded = store.books.find((item) => item.title === "テスト本");
  expect("再読込後の写真", reloaded?.photoIds || [], photoIds);
  expect("再読込後の表紙", reloaded?.photoId || "", photoIds[0]);
  expect("再読込後の配置", formatSpace(store.circles.find((circle) => circle.name === "テスト東サークル")?.space), "1日目 東7 G25a");
  expect("再読込後の別名", store.circles.find((circle) => circle.name === "テスト東サークル")?.aliases || [], ["別名義イースト", "もう一つの別名"]);

  const doomed = await store.saveCircle({ name: "テスト削除用", authorIds: [] });
  const kept = await store.saveBook({ title: "テスト残る本", circleId: doomed.id, authorIds: [] });
  show(mountCircleDetail, doomed.id);
  [...document.querySelectorAll("button")].find((node) => node.textContent === "このサークルを削除")?.click();
  document.querySelector(".danger-solid")?.click();
  if (!await waitFor(() => !store.getCircle(doomed.id), "サークル削除")) return;
  const keptBook = store.getBook(kept.id);
  expect("削除後も本は残る", Boolean(keptBook), true);
  expect("本からサークルが外れる", keptBook?.circleId, null);
  await store.deleteBook(kept.id);

  show(mountBookList);
  includes("本の一覧", "テスト本");
  show(mountCircleList);
  expect("一覧の初期回", document.getElementById("event-switch")?.value || "", "C109");
  if (document.getElementById("view").textContent.includes("別の回を追加")) {
    failures.push("サークル一覧に別の回の追加があります");
  }
  show(mountSettings);
  if ([...document.querySelectorAll("button")].some((node) => node.textContent.includes("ポップアップ"))) {
    failures.push("ポップアップで同期が残っています");
  }
  if (![...document.querySelectorAll("button")].some((node) => node.textContent === "この画面で同期")) {
    failures.push("この画面で同期がありません");
  }
}

const params = new URLSearchParams(location.search);
try {
  await store.init();
  if (params.get("cleanup") === "1") {
    await wipe();
    document.getElementById("view").textContent = "テストデータを削除しました";
    document.title = "CLEAN";
  } else if (params.get("show") === "1") {
    show(mountCircleList);
    document.title = store.circles.some((circle) => circle.name.startsWith("テスト")) ? "SHOW" : "EMPTY";
  } else {
    await scenario();
  }
} catch (error) {
  failures.push(String(error?.stack || error));
} finally {
  setDirty(false);
  if (!document.querySelector(".crop-dialog")) {
    document.querySelectorAll(".modal").forEach((node) => node.remove());
    document.body.classList.remove("modal-open");
  }
  if (!params.get("cleanup") && !params.get("show")) {
    const result = document.getElementById("result");
    if (failures.length) {
      result.className = "error-block";
      result.textContent = failures.join("\n");
      document.title = "FAIL";
    } else {
      result.textContent = "PASS";
      document.title = "PASS";
    }
  }
}
