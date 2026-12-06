import { openCropper } from "./crop.js";
import { ask, h, toast } from "./dom.js";
import { photoIdsOf } from "./merge.js";
import { navigate, route, setDirty } from "./router.js";
import { store } from "./store.js";
import { matchesPrefix, normalizeUrl, uid } from "./util.js";
import { bookGrid, externalLink, field, pageHead, photoGallery } from "./widgets.js";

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
        h("p", { class: "help", text: "写真は、ファイルを選ぶか、画像を貼り付けて登録します。表紙とおまけを、縦長でも横長でも追加できます。" }),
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
    photoGallery(photoIdsOf(book), book.title),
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
        const ok = await ask("この本を削除します。写真も、ほかの本で使っていなければ削除します。");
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
    photos: photoIdsOf(book).map((photoId) => ({ key: `keep:${photoId}`, photoId, file: null, objectUrl: null })),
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
  const photoList = h("div", { class: "photo-list", id: "book-photos" });
  const drop = h("div", { class: "drop", tabindex: "0" });
  const newCircleWrap = h("div", { hidden: true });
  const newCircleName = h("input", { id: "book-circle-name", placeholder: "新しいサークル名", maxlength: "120" });
  newCircleWrap.append(field("新しいサークル名", newCircleName, "保存するとき、この名前のサークルを作ります。"));
  const circleInput = h("input", {
    id: "book-circle",
    type: "text",
    role: "combobox",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder: "サークル名を入力",
    "aria-label": "サークル",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": "book-circle-list",
  });
  const circleList = h("ul", { id: "book-circle-list", class: "combo-list", role: "listbox", hidden: true });
  let circleActive = 0;
  const authorBox = h("div", { class: "checks", id: "book-authors" });
  const newAuthorName = h("input", { id: "book-new-author", placeholder: "作者名", maxlength: "120" });
  const newAuthorUrl = h("input", {
    id: "book-new-author-x",
    type: "text",
    inputmode: "url",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder: "https://x.com/… または @名前",
    "aria-describedby": "book-author-error",
  });
  const authorUrlError = h("p", {
    id: "book-author-error",
    class: "field-error",
    role: "alert",
    hidden: true,
  });
  const form = h("form", { id: "book-form" });

  function circleLabel(id) {
    if (id === "__new__") return "新しく作る…";
    if (!id) return "";
    return store.getCircle(id)?.name || "";
  }

  function closeCircleList() {
    circleList.hidden = true;
    circleList.replaceChildren();
    circleInput.setAttribute("aria-expanded", "false");
    circleInput.removeAttribute("aria-activedescendant");
  }

  function paintCircleList(query) {
    const needle = String(query || "").trim().toLocaleLowerCase("ja");
    const matched = [...store.circles]
      .filter((circle) => matchesPrefix(circle.name, needle))
      .sort((a, b) => a.name.localeCompare(b.name, "ja"));
    const choices = [];
    if (!needle) choices.push({ value: "", label: "未設定" });
    for (const circle of matched) choices.push({ value: circle.id, label: circle.name });
    choices.push({ value: "__new__", label: "新しく作る…" });
    if (circleActive >= choices.length) circleActive = 0;
    const nodes = [];
    if (needle && !matched.length) {
      nodes.push(h("li", { class: "combo-empty", text: "一致するサークルはありません" }));
    }
    choices.forEach((choice, index) => {
      nodes.push(h("li", {}, [
        h("button", {
          type: "button",
          class: "combo-option",
          role: "option",
          id: `book-circle-opt-${index}`,
          "data-value": choice.value,
          "aria-selected": index === circleActive ? "true" : "false",
          text: choice.label,
          onmousedown: (event) => event.preventDefault(),
          onclick: () => chooseCircle(choice.value),
        }),
      ]));
    });
    circleList.replaceChildren(...nodes);
    circleList.hidden = false;
    circleInput.setAttribute("aria-expanded", "true");
    const active = circleList.querySelector("[aria-selected='true']");
    if (active) circleInput.setAttribute("aria-activedescendant", active.id);
  }

  function applyCircle(value) {
    const changed = state.circleId !== value;
    const previousAuthors = circleAuthorIds();
    state.circleId = value;
    circleInput.value = circleLabel(value);
    newCircleWrap.hidden = value !== "__new__";
    if (changed && value === "__new__") {
      const drop = new Set(previousAuthors);
      state.authorIds = state.authorIds.filter((id) => !drop.has(id));
    } else if (changed && !state.authorsTouched) {
      state.authorIds = [...circleAuthorIds()];
    }
    if (changed) paintAuthors();
    closeCircleList();
    if (changed) setDirty(true);
  }

  function chooseCircle(value) {
    const typed = circleInput.value.trim();
    if (value === "__new__" && typed && typed !== "新しく作る…" && !newCircleName.value.trim()) {
      const exists = store.circles.some((circle) => circle.name.toLocaleLowerCase("ja") === typed.toLocaleLowerCase("ja"));
      if (!exists) newCircleName.value = typed;
    }
    applyCircle(value);
  }

  function commitCircleText() {
    const text = circleInput.value.trim();
    if (text === circleLabel(state.circleId)) {
      closeCircleList();
      return;
    }
    if (!text) {
      applyCircle("");
      return;
    }
    if (text === "新しく作る…") {
      applyCircle("__new__");
      return;
    }
    const exact = store.circles.find((circle) => circle.name.toLocaleLowerCase("ja") === text.toLocaleLowerCase("ja"));
    if (exact) {
      applyCircle(exact.id);
      return;
    }
    circleInput.value = circleLabel(state.circleId);
    closeCircleList();
  }

  function moveCircle(delta) {
    const options = [...circleList.querySelectorAll("[role='option']")];
    if (!options.length) return;
    circleActive = (circleActive + delta + options.length) % options.length;
    options.forEach((option, index) => {
      option.setAttribute("aria-selected", index === circleActive ? "true" : "false");
    });
    circleInput.setAttribute("aria-activedescendant", options[circleActive].id);
    options[circleActive].scrollIntoView({ block: "nearest" });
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
        text: state.circleId === "__new__"
          ? "新しいサークルには、下から作者を追加できます。"
          : state.circleId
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

  function paintPhotos() {
    photoList.replaceChildren();
    if (!state.photos.length) {
      photoList.append(h("p", { class: "help", text: "まだ写真はありません。表紙と、おまけを追加できます。" }));
      return;
    }
    state.photos.forEach((item, index) => {
      const image = h("img", { class: "preview", alt: index === 0 ? "表紙" : `おまけ${index}` });
      if (item.file?.blob) {
        if (!item.objectUrl) item.objectUrl = URL.createObjectURL(item.file.blob);
        image.src = item.objectUrl;
      } else if (item.photoId) {
        store.photoUrl(item.photoId).then((url) => {
          if (image.isConnected && url) image.src = url;
        });
      }
      const buttons = [];
      if (index > 0) {
        buttons.push(h("button", {
          type: "button",
          class: "btn ghost",
          text: "表紙にする",
          onclick: () => {
            state.photos = [item, ...state.photos.filter((photo) => photo !== item)];
            paintPhotos();
            setDirty(true);
          },
        }));
      }
      buttons.push(
        h("button", { type: "button", class: "btn secondary", text: "トリミング", onclick: () => recrop(item) }),
        h("button", {
          type: "button",
          class: "btn ghost",
          text: "外す",
          onclick: () => {
            if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
            state.photos = state.photos.filter((photo) => photo !== item);
            paintPhotos();
            setDirty(true);
          },
        }),
      );
      photoList.append(h("figure", { class: "photo-slot" }, [
        h("figcaption", { text: index === 0 ? "表紙" : `おまけ${index}` }),
        image,
        h("div", { class: "row-actions" }, buttons),
      ]));
    });
  }

  async function cropBlob(blob) {
    if (document.body.classList.contains("modal-open")) return null;
    if (!blob || !String(blob.type || "").startsWith("image/")) {
      if (blob) toast("画像ファイルを選んでください");
      return null;
    }
    try {
      return await openCropper(blob);
    } catch (error) {
      toast(error.message || "画像を読み込めませんでした");
      return null;
    }
  }

  async function receive(blob) {
    const cropped = await cropBlob(blob);
    if (!cropped) return;
    state.photos.push({ key: `new:${uid()}`, photoId: null, file: cropped, objectUrl: null });
    paintPhotos();
    setDirty(true);
  }

  async function recrop(item) {
    const blob = item.file?.blob || (item.photoId ? await store.readPhotoBlob(item.photoId) : null);
    if (!blob) {
      toast("トリミングできる写真がありません");
      return;
    }
    const cropped = await cropBlob(blob);
    if (!cropped) return;
    if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
    item.objectUrl = null;
    item.file = cropped;
    item.photoId = null;
    paintPhotos();
    setDirty(true);
  }

  function showAuthorUrlError(message) {
    authorUrlError.textContent = message || "";
    authorUrlError.hidden = !message;
    if (message) {
      newAuthorUrl.setAttribute("aria-invalid", "true");
      authorUrlError.scrollIntoView({ block: "nearest" });
    } else {
      newAuthorUrl.removeAttribute("aria-invalid");
    }
  }

  function authorUrlProblem() {
    const raw = newAuthorUrl.value.trim();
    if (!raw) return "";
    const url = normalizeUrl(raw);
    if (typeof url === "string") return "";
    return url.error || "URLの形を確認してください";
  }

  function addAuthor() {
    const name = newAuthorName.value.trim();
    if (!name) {
      toast("作者名を入力してください");
      newAuthorName.focus();
      return false;
    }
    const problem = authorUrlProblem();
    if (problem) {
      showAuthorUrlError(problem);
      newAuthorUrl.focus();
      return false;
    }
    showAuthorUrlError("");
    const url = normalizeUrl(newAuthorUrl.value);
    const tempId = `temp:${uid()}`;
    state.pending.push({ tempId, name, xUrl: typeof url === "string" ? url : "" });
    state.authorIds = [...new Set([...state.authorIds, tempId])];
    state.authorsTouched = true;
    newAuthorName.value = "";
    newAuthorUrl.value = "";
    paintAuthors();
    setDirty(true);
    return true;
  }

  async function save(again) {
    if (newAuthorName.value.trim() || newAuthorUrl.value.trim()) {
      if (!addAuthor()) return;
    }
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
      let circleId = state.circleId && state.circleId !== "__new__" ? state.circleId : null;
      if (state.circleId === "__new__") {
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
        photos: state.photos.map((item) => (item.file?.blob ? { file: item.file } : { photoId: item.photoId })),
      });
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
  circleInput.addEventListener("focus", () => {
    circleActive = 0;
    const showAll = circleInput.value.trim() === circleLabel(state.circleId);
    paintCircleList(showAll ? "" : circleInput.value);
  });
  circleInput.addEventListener("input", () => {
    circleActive = 0;
    paintCircleList(circleInput.value);
    setDirty(true);
  });
  circleInput.addEventListener("blur", () => {
    if (circleList.contains(document.activeElement)) return;
    commitCircleText();
  });
  circleInput.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (circleList.hidden) {
        circleActive = 0;
        const showAll = circleInput.value.trim() === circleLabel(state.circleId);
        paintCircleList(showAll ? "" : circleInput.value);
        return;
      }
      moveCircle(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Enter" && !circleList.hidden) {
      event.preventDefault();
      const option = circleList.querySelector("[aria-selected='true']");
      if (option) chooseCircle(option.getAttribute("data-value") ?? "");
      return;
    }
    if (event.key === "Escape") {
      circleInput.value = circleLabel(state.circleId);
      closeCircleList();
    }
  });
  newAuthorUrl.addEventListener("input", () => {
    if (!authorUrlError.hidden) showAuthorUrlError("");
  });
  function onAuthorKey(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addAuthor();
  }
  newAuthorName.addEventListener("keydown", onAuthorKey);
  newAuthorUrl.addEventListener("keydown", onAuthorKey);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save(false);
  });
  window.addEventListener("paste", onPaste);

  circleInput.value = circleLabel(state.circleId);
  newCircleWrap.hidden = state.circleId !== "__new__";
  paintAuthors();
  paintPhotos();
  drop.append(
    h("p", { class: "help", text: "ファイルを選ぶか、ここに画像をドロップします。コピーした画像は Ctrl+V や長押しの貼り付けでも入れられます。横長の写真も登録できます。" }),
    h("div", { class: "row-actions" }, [
      h("label", { class: "btn secondary", text: "写真を追加" }, [file]),
    ]),
  );
  form.append(
    pageHead(book ? "本を編集" : "本を追加"),
    field("タイトル", title),
    h("div", { class: "field" }, [
      h("span", { text: "本の写真" }),
      h("small", { class: "help", text: "1枚目が表紙です。おまけは何枚でも追加できます。" }),
      photoList,
      drop,
    ]),
    h("div", { class: "field" }, [
      h("span", { text: "サークル" }),
      h("div", { class: "combo" }, [circleInput, circleList]),
      h("small", { class: "help", text: "先頭の文字で絞り込めます。例: AA で AAA、AAB。" }),
    ]),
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
        onclick: () => addAuthor(),
      }),
    ]),
    authorUrlError,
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
    for (const item of state.photos) {
      if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
    }
  };
}
