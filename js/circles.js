import { ask, h, toast } from "./dom.js";
import { navigate, setDirty } from "./router.js";
import { store } from "./store.js";
import {
  compareCircles,
  DAY_FILTERS,
  formatSpace,
  HALLS,
  matchesCircleFilters,
  parseLocation,
  parseSpace,
  spaceTone,
  UNSET_FILTERS,
} from "./space.js";
import { circleHasName, circleNames, normalizeAliases, normalizeUrl, uid } from "./util.js";
import { bookGrid, coverNode, eventSwitcher, externalLink, field, pageHead } from "./widgets.js";

const PREF_KEY = "comike-shelf-circles";

function loadPref() {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
  } catch {
    return {};
  }
}

function savePref(pref) {
  localStorage.setItem(PREF_KEY, JSON.stringify(pref));
}

function authorLine(circle) {
  return (circle.authorIds || [])
    .map((id) => store.getAuthor(id)?.name)
    .filter(Boolean)
    .join("、");
}

function matchesText(circle, query) {
  const needle = query.trim().toLocaleLowerCase("ja");
  if (!needle) return true;
  const blob = [
    ...circleNames(circle),
    circle.comment,
    formatSpace(circle.space),
    authorLine(circle),
  ].join("\n").toLocaleLowerCase("ja");
  return blob.includes(needle);
}

function rememberedFilters(pref) {
  const days = new Set(DAY_FILTERS.map((item) => item.id));
  let day = days.has(pref.day) ? pref.day : "all";
  let hall = pref.hall === "all" || HALLS.includes(pref.hall) ? pref.hall : "all";
  let unset = pref.unset === "unset" ? "unset" : "all";
  if (pref.day == null && pref.hall == null && pref.unset == null && pref.filter) {
    if (days.has(pref.filter)) day = pref.filter;
    if (pref.filter === "unset") unset = "unset";
  }
  return { day, hall, unset };
}

function selectFilter(id, label, options, value) {
  const select = h("select", { id, "aria-label": label });
  for (const item of options) select.append(h("option", { value: item.id, text: item.label }));
  select.value = options.some((item) => item.id === value) ? value : "all";
  return h("label", { class: "field" }, [
    h("span", { text: label }),
    select,
  ]);
}

export function mountCircleList(parent) {
  const filters = rememberedFilters(loadPref());
  let query = "";
  const list = h("div", { class: "groups" });
  const dayFilter = selectFilter("filter-day", "何日目・未参加", DAY_FILTERS, filters.day);
  const hallFilter = selectFilter("filter-hall", "ホール", [
    { id: "all", label: "絞り込まない" },
    ...HALLS.map((hall) => ({ id: hall, label: hall })),
  ], filters.hall);
  const unsetFilter = selectFilter("filter-unset", "未入力", UNSET_FILTERS, filters.unset);
  const search = h("input", {
    type: "search",
    placeholder: "名前、作者、コメント、配置",
    "aria-label": "サークルを検索",
  });

  function chosen() {
    return {
      day: dayFilter.querySelector("select").value,
      hall: hallFilter.querySelector("select").value,
      unset: unsetFilter.querySelector("select").value,
    };
  }

  function paint() {
    const selected = chosen();
    const filtered = store.circles
      .filter((circle) => matchesCircleFilters(circle, selected) && matchesText(circle, query))
      .sort(compareCircles);
    list.replaceChildren();
    if (!store.circles.length) {
      list.append(h("div", { class: "empty-block" }, [
        h("p", { text: "サークルがまだありません。" }),
        h("p", { class: "help", text: "作者と、表示中の回の配置・コメントを登録できます。" }),
      ]));
      return;
    }
    if (!filtered.length) {
      list.append(h("p", { class: "empty", text: "この条件のサークルはありません" }));
      return;
    }
    const rows = h("ul", { class: "rows" });
    for (const circle of filtered) {
      const names = authorLine(circle);
      const count = store.booksForCircle(circle.id).length;
      rows.append(h("li", {}, [
        h("a", { class: "row", href: `#/circles/${circle.id}` }, [
          coverNode(store.coverForCircle(circle.id), `${circle.name}の本`),
          h("span", { class: "row-body" }, [
            h("span", { class: "row-title", text: circle.name }),
            names ? h("span", { class: "row-sub", text: names }) : null,
            h("span", { class: `badge tone-${spaceTone(circle.space)}`, text: formatSpace(circle.space) }),
            circle.comment ? h("span", { class: "comment", text: circle.comment }) : null,
            h("span", { class: "row-meta", text: `本 ${count}冊` }),
          ]),
        ]),
      ]));
    }
    list.append(rows);
  }

  function onFilter() {
    savePref(chosen());
    paint();
  }
  for (const box of [dayFilter, hallFilter, unsetFilter]) {
    box.querySelector("select").addEventListener("change", onFilter);
  }
  search.addEventListener("input", () => {
    query = search.value;
    paint();
  });
  parent.append(
    pageHead("サークル", h("a", { class: "btn", href: "#/circles/new", text: "サークルを追加" })),
    eventSwitcher({ allowAdd: false }),
    h("p", { class: "help", text: "一覧には、そのサークルの本の写真を1枚出します。配置は、上で選んだ回のものです。" }),
    h("div", { class: "toolbar" }, [
      dayFilter,
      hallFilter,
      unsetFilter,
      h("label", { class: "field grow" }, [
        h("span", { text: "検索" }),
        search,
      ]),
    ]),
    list,
  );
  paint();
  return () => {};
}

export function mountCircleDetail(parent, id) {
  const circle = store.getCircle(id);
  if (!circle) {
    parent.append(h("h1", { text: "サークルが見つかりません" }), h("a", { href: "#/circles", text: "一覧へ" }));
    return () => {};
  }
  const authors = (circle.authorIds || []).map((authorId) => store.getAuthor(authorId)).filter(Boolean);
  parent.append(
    pageHead(circle.name, h("a", { class: "btn secondary", href: `#/circles/${circle.id}/edit`, text: "編集" })),
    eventSwitcher({ allowAdd: false }),
    h("p", { class: "kicker", text: `${store.selectedEvent()}の配置` }),
    spaceHero(circle.space),
    circle.comment ? h("blockquote", { class: "comment-block", text: circle.comment }) : null,
    h("h2", { text: "作者" }),
    authors.length
      ? h("ul", { class: "people" }, authors.map((author) => h("li", {}, [
        h("a", { href: `#/authors/${author.id}`, text: author.name }),
        externalLink(author.xUrl),
      ])))
      : h("p", { class: "empty", text: "作者はまだ関連づいていません" }),
    h("div", { class: "page-head" }, [
      h("h2", { text: "本" }),
      h("a", { class: "btn secondary", href: `#/books/new?circle=${circle.id}`, text: "このサークルの本を追加" }),
    ]),
    bookGrid(store.booksForCircle(circle.id)),
    h("button", {
      type: "button",
      class: "btn ghost danger-text",
      text: "このサークルを削除",
      onclick: async () => {
        const ok = await ask("このサークルを削除します。本のデータは残し、サークルだけ外します。");
        if (!ok) return;
        await store.deleteCircle(circle.id);
        toast("削除しました");
        navigate("#/circles");
      },
    }),
  );
  return () => {};
}

function spaceHero(space) {
  if (!space || space.status === "unset" || !space.status) {
    return h("p", { class: "hero-empty", text: "配置は未入力です" });
  }
  if (space.status === "absent") return h("p", { class: "hero-absent", text: "未参加" });
  const place = `${space.block || ""}${space.number || ""}${space.table || ""}`;
  return h("div", { class: "hero-space" }, [
    space.day ? h("p", { class: "hero-day", text: `${space.day}日目` }) : null,
    space.hall ? h("p", { class: "hero-hall", text: space.hall }) : null,
    place ? h("p", { class: "hero-loc", text: place }) : null,
  ]);
}

export function mountCircleForm(parent, id) {
  const circle = id ? store.getCircle(id) : null;
  if (id && !circle) {
    parent.append(h("h1", { text: "サークルが見つかりません" }));
    return () => {};
  }
  const state = {
    authorIds: [...(circle?.authorIds || [])],
    pending: [],
    urlEdits: {},
  };
  const nameInput = h("input", { id: "circle-name", required: true, value: circle?.name || "", maxlength: "120" });
  const aliasInput = h("input", {
    id: "circle-alias",
    placeholder: "別名",
    maxlength: "120",
    autocomplete: "off",
  });
  const aliasList = h("div", { id: "circle-aliases" });
  const aliases = [...normalizeAliases(circle?.aliases, circle?.name)];
  const comment = h("textarea", {
    id: "circle-comment",
    maxlength: "1000",
    placeholder: "次に買うもの、並ぶ時間の目安など",
  });
  comment.value = circle?.comment || "";
  const raw = h("textarea", {
    id: "space-raw",
    rows: "2",
    placeholder: "1日目(火)東7Ｇ25a",
    autocomplete: "off",
  });
  raw.value = circle?.space?.source || "";
  const splitMessage = h("p", { id: "split-message", class: "help", text: "貼り付けると、下の項目に分かれます。分けたあとも、各項目は直接直せます。" });
  const daySelect = h("select", { id: "space-day" });
  daySelect.append(h("option", { value: "", text: "未選択" }));
  for (const day of [1, 2, 3, 4]) daySelect.append(h("option", { value: String(day), text: `${day}日目` }));
  const hallSelect = h("select", { id: "space-hall" });
  hallSelect.append(h("option", { value: "", text: "未選択" }));
  for (const hall of HALLS) hallSelect.append(h("option", { value: hall, text: hall }));
  const locationInput = h("input", {
    id: "space-location",
    placeholder: "G25 または イ28",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
  });
  const tableSelect = h("select", { id: "space-table" });
  tableSelect.append(h("option", { value: "", text: "未選択" }));
  for (const table of ["a", "b", "ab"]) tableSelect.append(h("option", { value: table, text: table }));
  if (circle?.space?.status === "set") {
    daySelect.value = circle.space.day ? String(circle.space.day) : "";
    hallSelect.value = circle.space.hall || "";
    locationInput.value = `${circle.space.block || ""}${circle.space.number || ""}`;
    tableSelect.value = circle.space.table || "";
  }
  const preview = h("p", { id: "space-preview", class: "space-preview", text: formatSpace(circle?.space) });
  const dupNote = h("p", { class: "warn", hidden: true, text: "同じ名前のサークルが既にあります。このまま保存もできます。" });
  const authorSearch = h("input", { id: "author-search", placeholder: "作者名で探す、または新しい名前", autocomplete: "off" });
  const suggest = h("div", { class: "suggest" });
  const selected = h("div", { class: "selected-authors" });
  const form = h("form", { id: "circle-form" });

  function setStatus(status, markDirty = true) {
    for (const input of form.querySelectorAll('input[name="space-status"]')) {
      input.checked = input.value === status;
    }
    const locked = status !== "set";
    daySelect.disabled = locked;
    hallSelect.disabled = locked;
    locationInput.disabled = locked;
    tableSelect.disabled = locked;
    if (markDirty) setDirty(true);
    refreshPreview();
  }

  function readSpace() {
    const status = form.querySelector('input[name="space-status"]:checked')?.value || "unset";
    const source = raw.value.trim();
    if (status === "absent") return { status: "absent", source: source || "未参加" };
    if (status !== "set") return { status: "unset", source };
    let block = null;
    let number = null;
    let table = tableSelect.value || null;
    if (locationInput.value.trim()) {
      const parsed = parseLocation(locationInput.value);
      if (parsed.error) throw new Error(parsed.error);
      block = parsed.block;
      number = parsed.number;
      if (parsed.table && table && parsed.table !== table) {
        throw new Error("場所の末尾とテーブル欄が違います。どちらかに揃えてください");
      }
      if (parsed.table && !table) table = parsed.table;
    }
    return {
      status: "set",
      day: daySelect.value ? Number(daySelect.value) : null,
      hall: hallSelect.value || null,
      block,
      number,
      table,
      source,
    };
  }

  function refreshPreview() {
    try {
      const space = readSpace();
      preview.textContent = `保存される配置: ${formatSpace(space)}`;
      preview.classList.remove("warn");
    } catch (error) {
      preview.textContent = error.message;
      preview.classList.add("warn");
    }
  }

  function applyParse(text) {
    const result = parseSpace(text);
    if (result.status === "absent") {
      setStatus("absent");
      splitMessage.textContent = "未参加にしました。";
      return;
    }
    if (result.status !== "set") {
      splitMessage.textContent = result.warnings[0] || "分割できませんでした。各項目を直接入力してください";
      return;
    }
    setStatus("set");
    daySelect.value = result.day ? String(result.day) : "";
    hallSelect.value = result.hall || "";
    locationInput.value = result.block ? `${result.block}${result.number || ""}` : "";
    tableSelect.value = result.table || "";
    const bits = [];
    if (result.day) bits.push(`${result.day}日目`);
    if (result.hall) bits.push(result.hall);
    if (result.block || result.number) bits.push(`${result.block || ""}${result.number || ""}`);
    if (result.table) bits.push(`テーブル ${result.table}`);
    splitMessage.textContent = `${bits.join("、")} に分けました。${result.warnings.join(" ")}`.trim();
    refreshPreview();
  }

  function paintAliases() {
    aliasList.replaceChildren();
    for (const alias of aliases) {
      aliasList.append(h("div", { class: "alias-row" }, [
        h("span", { text: alias }),
        h("button", {
          type: "button",
          class: "btn ghost",
          text: "外す",
          onclick: () => {
            const index = aliases.indexOf(alias);
            if (index >= 0) aliases.splice(index, 1);
            setDirty(true);
            paintAliases();
            refreshDup();
          },
        }),
      ]));
    }
  }

  function addAlias() {
    const next = aliasInput.value.trim();
    if (!next) {
      toast("別名を入力してください");
      aliasInput.focus();
      return false;
    }
    const merged = normalizeAliases([...aliases, next], nameInput.value);
    if (merged.length === aliases.length) {
      toast("同じ名前がすでにあります");
      aliasInput.focus();
      return false;
    }
    aliases.splice(0, aliases.length, ...merged);
    aliasInput.value = "";
    paintAliases();
    setDirty(true);
    refreshDup();
    return true;
  }

  function nameTaken(text) {
    const needle = String(text || "").trim();
    if (!needle) return false;
    return store.circles.some((item) => item.id !== circle?.id && circleHasName(item, needle));
  }

  function refreshDup() {
    dupNote.hidden = ![nameInput.value, ...aliases].some((item) => nameTaken(item));
  }

  function paintSuggest() {
    const needle = authorSearch.value.trim();
    const chosen = new Set(state.authorIds);
    const items = [...store.authors]
      .filter((author) => !chosen.has(author.id))
      .filter((author) => !needle || author.name.toLocaleLowerCase("ja").includes(needle.toLocaleLowerCase("ja")))
      .sort((a, b) => a.name.localeCompare(b.name, "ja"))
      .slice(0, 8);
    suggest.replaceChildren();
    if (needle && !store.authors.some((author) => author.name === needle)) {
      suggest.append(h("button", {
        type: "button",
        class: "suggest-item",
        text: `「${needle}」を作者として作る`,
        onclick: () => addPending(needle),
      }));
    }
    for (const author of items) {
      suggest.append(h("button", {
        type: "button",
        class: "suggest-item",
        text: author.name,
        onclick: () => addExisting(author.id),
      }));
    }
  }

  function addExisting(id) {
    if (!state.authorIds.includes(id)) state.authorIds.push(id);
    authorSearch.value = "";
    setDirty(true);
    paintSuggest();
    paintSelected();
  }

  function addPending(name) {
    const tempId = `temp:${uid()}`;
    state.pending.push({ tempId, name, xUrl: "" });
    state.authorIds.push(tempId);
    authorSearch.value = "";
    setDirty(true);
    paintSuggest();
    paintSelected();
  }

  function paintSelected() {
    selected.replaceChildren();
    if (!state.authorIds.length) {
      selected.append(h("p", { class: "help", text: "作者は複数登録できます。一人が複数のサークルに入ることもできます。" }));
      return;
    }
    for (const id of state.authorIds) {
      const pending = state.pending.find((item) => item.tempId === id);
      const author = pending || store.getAuthor(id);
      if (!author) continue;
      const url = h("input", {
        type: "text",
        inputmode: "url",
        autocapitalize: "off",
        spellcheck: "false",
        placeholder: "https://x.com/… または @名前",
        value: pending ? pending.xUrl : (state.urlEdits[id] ?? author.xUrl ?? ""),
        "aria-label": `${author.name}のXのURL`,
        oninput: (event) => {
          if (pending) pending.xUrl = event.target.value;
          else state.urlEdits[id] = event.target.value;
          setDirty(true);
        },
      });
      selected.append(h("div", { class: "author-row" }, [
        h("strong", { text: author.name }),
        url,
        h("button", {
          type: "button",
          class: "btn ghost",
          text: "外す",
          onclick: () => {
            state.authorIds = state.authorIds.filter((item) => item !== id);
            state.pending = state.pending.filter((item) => item.tempId !== id);
            setDirty(true);
            paintSelected();
            paintSuggest();
          },
        }),
      ]));
    }
  }

  async function save() {
    if (aliasInput.value.trim() && !addAlias()) return;
    try {
      const idMap = {};
      for (const pending of state.pending) {
        if (!state.authorIds.includes(pending.tempId)) continue;
        const url = normalizeUrl(pending.xUrl);
        if (url && typeof url !== "string") throw new Error(`${pending.name}のURL: ${url.error}`);
        const created = await store.saveAuthor({ name: pending.name, xUrl: url || "" });
        idMap[pending.tempId] = created.id;
      }
      const authorIds = [];
      for (const authorId of state.authorIds) {
        const realId = idMap[authorId] || authorId;
        const author = store.getAuthor(realId);
        if (!author) continue;
        if (Object.prototype.hasOwnProperty.call(state.urlEdits, authorId)) {
          const url = normalizeUrl(state.urlEdits[authorId]);
          if (url && typeof url !== "string") throw new Error(`${author.name}のURL: ${url.error}`);
          if ((url || "") !== (author.xUrl || "")) await store.saveAuthor({ ...author, xUrl: url || "" });
        }
        authorIds.push(realId);
      }
      const record = await store.saveCircle({
        id: circle?.id,
        name: nameInput.value,
        aliases: normalizeAliases(aliases, nameInput.value),
        comment: comment.value,
        authorIds,
        space: readSpace(),
        placement: true,
      });
      setDirty(false);
      toast("保存しました");
      navigate(`#/circles/${record.id}`);
    } catch (error) {
      toast(error.message || "保存できませんでした");
    }
  }

  nameInput.addEventListener("input", () => {
    setDirty(true);
    const next = normalizeAliases(aliases, nameInput.value);
    if (next.length !== aliases.length) {
      aliases.splice(0, aliases.length, ...next);
      paintAliases();
    }
    refreshDup();
  });
  aliasInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addAlias();
  });
  comment.addEventListener("input", () => setDirty(true));
  raw.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text");
    if (!text?.trim()) return;
    event.preventDefault();
    raw.value = text.trim();
    setDirty(true);
    applyParse(raw.value);
  });
  for (const control of [daySelect, hallSelect, locationInput, tableSelect]) {
    control.addEventListener("input", () => {
      setDirty(true);
      refreshPreview();
    });
    control.addEventListener("change", () => {
      setDirty(true);
      refreshPreview();
    });
  }
  authorSearch.addEventListener("input", paintSuggest);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save();
  });
  form.addEventListener("change", (event) => {
    if (event.target.name === "space-status") setStatus(event.target.value);
  });

  const status = circle?.space?.status || "unset";
  form.append(
    pageHead(circle ? "サークルを編集" : "サークルを追加"),
    eventSwitcher(),
    field("サークル名", nameInput, "一覧や詳細、本のサークル欄には、この名前だけ出します。"),
    dupNote,
    h("div", { class: "field" }, [
      h("span", { text: "別名" }),
      h("small", { class: "help", text: "同じサークルの別の呼び方です。検索では別名でも見つかります。" }),
      h("div", { class: "inline-create" }, [
        aliasInput,
        h("button", {
          type: "button",
          class: "btn secondary",
          id: "circle-alias-add",
          text: "別名を追加",
          onclick: () => addAlias(),
        }),
      ]),
      aliasList,
    ]),
    field(`${store.selectedEvent()}に向けたコメント`, comment, "この回のサークル一覧に表示します。"),
    h("fieldset", { class: "space-box" }, [
      h("legend", { text: `${store.selectedEvent()}の配置` }),
      field("ウェブカタログの表記", raw, "例: 1日目(火)東7Ｇ25a"),
      h("button", {
        type: "button",
        class: "btn secondary",
        id: "split-space",
        text: "この表記を分割する",
        onclick: () => applyParse(raw.value),
      }),
      splitMessage,
      h("div", { class: "status-row", role: "radiogroup", "aria-label": "参加" }, [
        radio("unset", "未入力"),
        radio("set", "配置を入力"),
        radio("absent", "未参加"),
      ]),
      field("何日目", daySelect, "1、2、3、4"),
      field("ホール", hallSelect, "東1〜7、西1〜4、南1〜4"),
      field("場所", locationInput, "文字と数字。例: G25、イ28、ま03"),
      field("テーブル", tableSelect, "a、b、ab"),
      preview,
    ]),
    h("h2", { text: "作者とXのURL" }),
    field("作者を追加", authorSearch),
    suggest,
    selected,
    h("div", { class: "form-actions" }, [
      h("button", { type: "submit", class: "btn", text: "保存" }),
      h("a", {
        class: "btn secondary",
        href: circle ? `#/circles/${circle.id}` : "#/circles",
        text: "キャンセル",
      }),
    ]),
  );
  parent.append(form);
  setStatus(status === "absent" || status === "set" ? status : "unset", false);
  paintAliases();
  paintSuggest();
  paintSelected();
  refreshPreview();
  return () => {};

  function radio(value, label) {
    return h("label", { class: "check" }, [
      h("input", { type: "radio", name: "space-status", value, checked: false }),
      h("span", { text: label }),
    ]);
  }
}
