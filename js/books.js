import { openCropper } from "./crop.js";
import { ask, h, toast } from "./dom.js";
import { navigate, route, setDirty } from "./router.js";
import { store } from "./store.js";
import { normalizeUrl, uid } from "./util.js";
import { bookGrid, externalLink, field, pageHead, photoFrame } from "./widgets.js";

export function mountBookList(parent) {
  let query = "";
  const list = h("div");
  const search = h("input", {
    type: "search",
    placeholder: "タイトル、サークル、作者",
    "aria-label": "本を検索",
  });

  function paint() {
    const needle = query.trim().toLocaleLowerCase("ja");
    const items = [...store.books].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const filtered = items.filter((book) => {
      if (!needle) return true;
      const blob = [
        book.title,
        store.getCircle(book.circleId)?.name || "",
        ...(book.authorIds || []).map((id) => store.getAuthor(id)?.name || ""),
      ].join("\n").toLocaleLowerCase("ja");
      return blob.includes(needle);
    });
    list.replaceChildren();
    if (!store.books.length) {
      list.append(h("div", { class: "empty-block" }, [
        h("p", { text: "登録した本がここに並びます。" }),
        h("p", { class: "help", text: "表紙は、ファイルを選ぶか、画像を貼り付けて登録します。そのあとトリミングできます。" }),
      ]));
      return;
    }
    if (!filtered.length) {
      list.append(h("p", { class: "empty", text: "該当する本はありません" }));
      return;
    }
    list.append(bookGrid(filtered));
  }

  search.addEventListener("input", () => {
    query = search.value;
    paint();
  });
  parent.append(
    pageHead("本", h("a", { class: "btn", href: "#/books/new", text: "本を追加" })),
    h("label", { class: "field" }, [
      h("span", { class: "sr-only", text: "検索" }),
      search,
    ]),
    list,
  );
  paint();
  return () => {};
}

export function mountBookDetail(parent, id) {
  const book = store.getBook(id);
  if (!book) {
    parent.append(h("h1", { text: "本が見つかりません" }), h("a", { href: "#/books", text: "一覧へ" }));
    return () => {};
  }
  const circle = store.getCircle(book.circleId);
  const authors = (book.authorIds || []).map((authorId) => store.getAuthor(authorId)).filter(Boolean);
  parent.append(
    pageHead(book.title, h("a", { class: "btn secondary", href: `#/books/${book.id}/edit`, text: "編集" })),
    photoFrame(book.photoId, book.title),
    h("h2", { text: "サークル" }),
    circle
      ? h("p", {}, [h("a", { href: `#/circles/${circle.id}`, text: circle.name })])
      : h("p", { class: "muted", text: "サークル未設定" }),
    h("h2", { text: "作者" }),
    authors.length
      ? h("ul", { class: "people" }, authors.map((author) => h("li", {}, [
        h("a", { href: `#/authors/${author.id}`, text: author.name }),
        externalLink(author.xUrl),
      ])))
      : h("p", { class: "empty", text: "作者はまだ関連づいていません" }),
    h("button", {
      type: "button",
      class: "btn ghost danger-text",
      text: "この本を削除",
      onclick: async () => {
        const ok = await ask("この本を削除します。表紙の写真も、ほかの本で使っていなければ削除します。");
        if (!ok) return;
        await store.deleteBook(book.id);
        toast("削除しました");
        navigate("#/books");
      },
    }),
  );
  return () => {};
}

export function mountBookForm(parent, id) {
  const book = id ? store.getBook(id) : null;
  if (id && !book) {
    parent.append(h("h1", { text: "本が見つかりません" }));
    return () => {};
  }
  const params = route().params;
  let seed = null;
  if (!book) {
    try {
      seed = JSON.parse(sessionStorage.getItem("comike-shelf-seed") || "null");
    } catch {
      seed = null;
    }
    sessionStorage.removeItem("comike-shelf-seed");
  }
  const state = {
    photo: null,
    removePhoto: false,
    photoId: book?.photoId || null,
    authorsTouched: Boolean(book) || Boolean(params.get("author")),
    authorIds: book ? [...(book.authorIds || [])] : [],
    pending: [],
    circleId: book?.circleId || "",
  };
  if (!book && seed?.circleId && store.getCircle(seed.circleId)) {
    state.circleId = seed.circleId;
    state.authorIds = [...(seed.authorIds || store.getCircle(seed.circleId).authorIds || [])];
    state.authorsTouched = true;
  } else if (!book && params.get("circle") && store.getCircle(params.get("circle"))) {
    state.circleId = params.get("circle");
    state.authorIds = [...store.getCircle(state.circleId).authorIds];
  } else if (!book && params.get("author") && store.getAuthor(params.get("author"))) {
    state.authorIds = [params.get("author")];
    const related = store.circlesForAuthor(params.get("author"));
    if (related.length === 1) state.circleId = related[0].id;
  }

  const title = h("input", { id: "book-title", required: true, value: book?.title || "", maxlength: "200" });
  const file = h("input", { id: "book-photo", type: "file", accept: "image/*" });
  const drop = h("div", { class: "drop", tabindex: "0" });
  const preview = h("img", { class: "preview", alt: "登録する表紙" });
  const empty = h("p", { class: "help", text: "ファイルを選ぶか、ここに画像をドロップします。コピーした画像は Ctrl+V や長押しの貼り付けでも入れられます。" });
  const newCircleWrap = h("div", { hidden: true });
  const newCircleName = h("input", { id: "book-circle-name", placeholder: "新しいサークル名", maxlength: "120" });
  newCircleWrap.append(field("新しいサークル名", newCircleName, "保存するとき、この名前のサークルを作ります。"));
  const circleSelect = h("select", { id: "book-circle" });
  const authorBox = h("div", { class: "checks", id: "book-authors" });
  const newAuthorName = h("input", { id: "book-new-author", placeholder: "作者名", maxlength: "120" });
  const newAuthorUrl = h("input", {
    id: "book-new-author-x",
    type: "text",
    inputmode: "url",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder: "https://x.com/… または @名前",
  });
  const form = h("form", { id: "book-form" });

  function fillCircles() {
    const current = state.circleId;
    circleSelect.replaceChildren(
      h("option", { value: "", text: "未設定" }),
      ...[...store.circles]
        .sort((a, b) => a.name.localeCompare(b.name, "ja"))
        .map((circle) => h("option", { value: circle.id, text: circle.name })),
      h("option", { value: "__new__", text: "新しく作る…" }),
    );
    circleSelect.value = current && [...circleSelect.options].some((option) => option.value === current) ? current : "";
  }

  function circleAuthorIds() {
    if (!state.circleId || state.circleId === "__new__") return [];
    return store.getCircle(state.circleId)?.authorIds || [];
  }

  function paintAuthors() {
    authorBox.replaceChildren();
    const visible = new Set([...circleAuthorIds(), ...state.authorIds]);
    const rows = [
      ...state.pending.map((pending) => ({ id: pending.tempId, label: `${pending.name}（新規）` })),
      ...[...store.authors]
        .filter((author) => visible.has(author.id))
        .sort((a, b) => a.name.localeCompare(b.name, "ja"))
        .map((author) => ({ id: author.id, label: author.name })),
    ];
    if (!rows.length) {
      authorBox.append(h("p", {
        class: "help",
        text: state.circleId && state.circleId !== "__new__"
          ? "このサークルの作者はまだいません。下から追加できます。"
          : "サークルを選ぶと、そのサークルの作者が入ります。",
      }));
      return;
    }
    for (const row of rows) {
      const input = h("input", {
        type: "checkbox",
        "data-id": row.id,
        checked: state.authorIds.includes(row.id),
        onchange: () => {
          state.authorsTouched = true;
          if (input.checked) state.authorIds = [...new Set([...state.authorIds, row.id])];
          else state.authorIds = state.authorIds.filter((item) => item !== row.id);
          setDirty(true);
        },
      });
      authorBox.append(h("label", { class: "check" }, [input, h("span", { text: row.label })]));
    }
  }

  function showPreview(blob) {
    if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
    const url = URL.createObjectURL(blob);
    preview.dataset.url = url;
    preview.src = url;
    preview.hidden = false;
    empty.hidden = true;
  }

  async function receive(blob) {
    if (!blob || !String(blob.type || "").startsWith("image/")) {
      if (blob) toast("画像ファイルを選んでください");
      return;
    }
    try {
      const cropped = await openCropper(blob);
      if (!cropped) return;
      state.photo = cropped;
      state.removePhoto = false;
      showPreview(cropped.blob);
      setDirty(true);
    } catch (error) {
      toast(error.message || "画像を読み込めませんでした");
    }
  }

  async function recrop() {
    const blob = state.photo?.blob || (state.photoId ? await store.readPhotoBlob(state.photoId) : null);
    if (!blob) {
      toast("トリミングできる写真がありません");
      return;
    }
    await receive(blob);
  }

  async function save(again) {
    try {
      const idMap = {};
      for (const pending of state.pending) {
        if (!state.authorIds.includes(pending.tempId)) continue;
        const url = normalizeUrl(pending.xUrl);
        if (url && typeof url !== "string") throw new Error(`${pending.name}のURL: ${url.error}`);
        const created = await store.saveAuthor({ name: pending.name, xUrl: url || "" });
        idMap[pending.tempId] = created.id;
      }
      const authorIds = state.authorIds.map((item) => idMap[item] || item).filter((item) => store.getAuthor(item));
      let circleId = circleSelect.value && circleSelect.value !== "__new__" ? circleSelect.value : null;
      if (circleSelect.value === "__new__") {
        const name = newCircleName.value.trim();
        if (!name) throw new Error("新しいサークル名を入力してください");
        const circle = await store.saveCircle({ name, authorIds });
        circleId = circle.id;
      } else if (circleId) {
        const circle = store.getCircle(circleId);
        const newcomers = authorIds.filter((item) => idMap && Object.values(idMap).includes(item));
        if (circle && newcomers.length) {
          const merged = [...new Set([...circle.authorIds, ...newcomers])];
          if (merged.length !== circle.authorIds.length) {
            await store.saveCircle({ ...circle, authorIds: merged });
          }
        }
      }
      const record = await store.saveBook({
        id: book?.id,
        title: title.value,
        circleId,
        authorIds,
        photoId: state.photoId,
        removePhoto: state.removePhoto,
      }, state.photo);
      setDirty(false);
      toast("保存しました");
      if (again) {
        sessionStorage.setItem("comike-shelf-seed", JSON.stringify({ circleId, authorIds }));
        navigate("#/books/new");
      } else {
        navigate(`#/books/${record.id}`);
      }
    } catch (error) {
      toast(error.message || "保存できませんでした");
    }
  }

  function onPaste(event) {
    if (document.body.classList.contains("modal-open")) return;
    const image = [...(event.clipboardData?.items || [])].find((item) => item.type.startsWith("image/"));
    if (!image) return;
    event.preventDefault();
    receive(image.getAsFile());
  }

  title.addEventListener("input", () => setDirty(true));
  file.addEventListener("change", () => {
    const picked = file.files?.[0];
    file.value = "";
    receive(picked);
  });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("hot");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("hot"));
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("hot");
    receive(event.dataTransfer?.files?.[0]);
  });
  circleSelect.addEventListener("change", () => {
    state.circleId = circleSelect.value;
    newCircleWrap.hidden = circleSelect.value !== "__new__";
    if (!state.authorsTouched) state.authorIds = [...circleAuthorIds()];
    paintAuthors();
    setDirty(true);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save(false);
  });
  window.addEventListener("paste", onPaste);

  if (state.photoId && !state.removePhoto) {
    store.photoUrl(state.photoId).then((url) => {
      if (!url || !preview.isConnected) return;
      preview.src = url;
      preview.hidden = false;
      empty.hidden = true;
    });
  } else {
    preview.hidden = true;
  }

  fillCircles();
  circleSelect.value = state.circleId || "";
  newCircleWrap.hidden = true;
  paintAuthors();
  drop.append(
    preview,
    empty,
    h("div", { class: "row-actions" }, [
      h("label", { class: "btn secondary", text: "写真を選ぶ" }, [file]),
      h("button", { type: "button", class: "btn secondary", text: "トリミング", onclick: () => recrop() }),
      h("button", {
        type: "button",
        class: "btn ghost",
        text: "写真を外す",
        onclick: () => {
          state.photo = null;
          state.photoId = null;
          state.removePhoto = true;
          if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
          preview.removeAttribute("src");
          preview.hidden = true;
          empty.hidden = false;
          setDirty(true);
        },
      }),
    ]),
  );
  form.append(
    pageHead(book ? "本を編集" : "本を追加"),
    field("タイトル", title),
    h("div", { class: "field" }, [
      h("span", { text: "本の写真" }),
      drop,
    ]),
    field("サークル", circleSelect),
    newCircleWrap,
    h("div", { class: "field" }, [
      h("span", { text: "作者" }),
      h("small", { class: "help", text: "サークルを選ぶと、そのサークルの作者が入ります。あとから変えられます。" }),
      authorBox,
    ]),
    h("div", { class: "inline-create" }, [
      newAuthorName,
      newAuthorUrl,
      h("button", {
        type: "button",
        class: "btn secondary",
        text: "作者を追加",
        onclick: () => {
          const name = newAuthorName.value.trim();
          if (!name) {
            toast("作者名を入力してください");
            return;
          }
          const tempId = `temp:${uid()}`;
          state.pending.push({ tempId, name, xUrl: newAuthorUrl.value });
          state.authorIds = [...new Set([...state.authorIds, tempId])];
          state.authorsTouched = true;
          newAuthorName.value = "";
          newAuthorUrl.value = "";
          paintAuthors();
          setDirty(true);
        },
      }),
    ]),
    h("p", { class: "help", text: "ここで新しく作った作者は、選んでいるサークルにも登録します。" }),
    h("div", { class: "form-actions" }, [
      h("button", { type: "submit", class: "btn", text: "保存" }),
      book ? null : h("button", { type: "button", class: "btn secondary", text: "保存して次を登録", onclick: () => save(true) }),
      h("a", { class: "btn ghost", href: book ? `#/books/${book.id}` : "#/books", text: "キャンセル" }),
    ]),
  );
  parent.append(form);
  return () => {
    window.removeEventListener("paste", onPaste);
    if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
  };
}
