import { ask, h, toast } from "./dom.js";
import { navigate, setDirty } from "./router.js";
import { store } from "./store.js";
import { formatSpace, visibleSpaces } from "./space.js";
import { circleNames } from "./util.js";
import { bookGrid, coverNode, externalLink, field, pageHead } from "./widgets.js";

export function mountAuthorList(parent) {
  let query = "";
  const list = h("ul", { class: "rows" });
  const search = h("input", { type: "search", placeholder: "作者名、サークル名", "aria-label": "作者を検索" });

  function paint() {
    const needle = query.trim().toLocaleLowerCase("ja");
    const items = [...store.authors]
      .sort((a, b) => a.name.localeCompare(b.name, "ja"))
      .filter((author) => {
        if (!needle) return true;
        const circles = store.circlesForAuthor(author.id).flatMap((circle) => circleNames(circle)).join(" ");
        return `${author.name}\n${circles}`.toLocaleLowerCase("ja").includes(needle);
      });
    list.replaceChildren();
    if (!store.authors.length) {
      list.append(h("li", { class: "empty", text: "作者がまだありません。XのURLと、所属するサークルを登録できます。" }));
      return;
    }
    if (!items.length) {
      list.append(h("li", { class: "empty", text: "該当する作者はありません" }));
      return;
    }
    for (const author of items) {
      const circles = store.circlesForAuthor(author.id).map((circle) => circle.name).join("、");
      list.append(h("li", {}, [
        h("a", { class: "row", href: `#/authors/${author.id}` }, [
          coverNode(store.coverForAuthor(author.id), `${author.name}の本`),
          h("span", { class: "row-body" }, [
            h("span", { class: "row-title", text: author.name }),
            h("span", { class: "row-sub", text: author.xUrl ? author.xUrl.replace(/^https?:\/\/(www\.)?/, "") : "X未登録" }),
            circles ? h("span", { class: "comment", text: circles }) : h("span", { class: "muted", text: "サークル未設定" }),
          ]),
        ]),
      ]));
    }
  }

  search.addEventListener("input", () => {
    query = search.value;
    paint();
  });
  parent.append(
    pageHead("作者", h("a", { class: "btn", href: "#/authors/new", text: "作者を追加" })),
    h("p", { class: "help", text: "一覧には、その作者の本の写真を1枚出します。" }),
    h("label", { class: "field" }, [
      h("span", { class: "sr-only", text: "検索" }),
      search,
    ]),
    list,
  );
  paint();
  return () => {};
}

export function mountAuthorDetail(parent, id) {
  const author = store.getAuthor(id);
  if (!author) {
    parent.append(h("h1", { text: "作者が見つかりません" }), h("a", { href: "#/authors", text: "一覧へ" }));
    return () => {};
  }
  const circles = store.circlesForAuthor(author.id);
  parent.append(
    pageHead(author.name, h("a", { class: "btn secondary", href: `#/authors/${author.id}/edit`, text: "編集" })),
    h("h2", { text: "X" }),
    h("p", {}, [externalLink(author.xUrl)]),
    h("h2", { text: "サークル" }),
    circles.length
      ? h("ul", { class: "people" }, circles.map((circle) => h("li", {}, [
        h("a", { href: `#/circles/${circle.id}`, text: circle.name }),
        h("span", { class: "muted", text: `${store.selectedEvent()} ${visibleSpaces(circle).map((space) => formatSpace(space)).join("、")}` }),
      ])))
      : h("p", { class: "empty", text: "サークルはまだ関連づいていません" }),
    h("div", { class: "page-head" }, [
      h("h2", { text: "本" }),
      h("a", { class: "btn secondary", href: `#/books/new?author=${author.id}`, text: "この作者の本を追加" }),
    ]),
    bookGrid(store.booksForAuthor(author.id)),
    h("button", {
      type: "button",
      class: "btn ghost danger-text",
      text: "この作者を削除",
      onclick: async () => {
        const ok = await ask("この作者を削除します。サークルと本からの関連も外れます。本自体は残ります。");
        if (!ok) return;
        await store.deleteAuthor(author.id);
        toast("削除しました");
        navigate("#/authors");
      },
    }),
  );
  return () => {};
}

export function mountAuthorForm(parent, id) {
  const author = id ? store.getAuthor(id) : null;
  if (id && !author) {
    parent.append(h("h1", { text: "作者が見つかりません" }));
    return () => {};
  }
  const selected = new Set(author ? store.circlesForAuthor(author.id).map((circle) => circle.id) : []);
  const name = h("input", { id: "author-name", required: true, value: author?.name || "", maxlength: "120" });
  const xUrl = h("input", {
    id: "author-x",
    type: "text",
    inputmode: "url",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder: "https://x.com/… または @名前",
    value: author?.xUrl || "",
  });
  const newCircle = h("input", { id: "author-new-circle", placeholder: "新しいサークル名", maxlength: "120" });
  const checks = h("div", { class: "checks" });
  const circles = [...store.circles].sort((a, b) => a.name.localeCompare(b.name, "ja"));
  if (!circles.length) {
    checks.append(h("p", { class: "help", text: "サークルがまだありません。下の欄から作れます。" }));
  }
  for (const circle of circles) {
    const input = h("input", {
      type: "checkbox",
      "data-id": circle.id,
      checked: selected.has(circle.id),
      onchange: () => {
        if (input.checked) selected.add(circle.id);
        else selected.delete(circle.id);
        setDirty(true);
      },
    });
    checks.append(h("label", { class: "check" }, [
      input,
      h("span", { text: circle.name }),
    ]));
  }
  const form = h("form", {}, [
    pageHead(author ? "作者を編集" : "作者を追加"),
    field("作者名", name),
    field("XのURL", xUrl, "サークルの詳細と、この作者の詳細に表示します。"),
    h("h2", { text: "サークル" }),
    h("p", { class: "help", text: "複数のサークルに入れられます。同じ作者を、別のサークルの編集画面からも選べます。" }),
    checks,
    field("一覧にないサークルを作る", newCircle),
    h("div", { class: "form-actions" }, [
      h("button", { type: "submit", class: "btn", text: "保存" }),
      h("a", { class: "btn secondary", href: author ? `#/authors/${author.id}` : "#/authors", text: "キャンセル" }),
    ]),
  ]);
  name.addEventListener("input", () => setDirty(true));
  xUrl.addEventListener("input", () => setDirty(true));
  newCircle.addEventListener("input", () => setDirty(true));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const circleIds = [...selected];
      const fresh = newCircle.value.trim();
      if (fresh) {
        const circle = await store.saveCircle({ name: fresh, authorIds: [] });
        circleIds.push(circle.id);
      }
      const record = await store.saveAuthor({
        id: author?.id,
        name: name.value,
        xUrl: xUrl.value,
        circleIds,
      });
      setDirty(false);
      toast("保存しました");
      navigate(`#/authors/${record.id}`);
    } catch (error) {
      toast(error.message || "保存できませんでした");
    }
  });
  parent.append(form);
  return () => {};
}
