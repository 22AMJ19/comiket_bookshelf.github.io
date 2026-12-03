import { askPhrase, h, toast } from "./dom.js";
import { pageOrigin, redirectUri, startRedirectLogin } from "./sync.js";
import { store } from "./store.js";
import { formatWhen } from "./util.js";

export function mountSettings(parent) {
  const settings = store.settings;
  const clientId = h("input", {
    id: "client-id",
    spellcheck: "false",
    autocomplete: "off",
    placeholder: "xxxx.apps.googleusercontent.com",
    value: settings.clientId || "",
  });
  const eventName = h("input", {
    id: "event-name",
    placeholder: "C109",
    maxlength: "40",
    value: settings.eventName || "",
  });
  const replace = h("input", { id: "import-replace", type: "checkbox" });
  const file = h("input", { id: "import-file", type: "file", accept: "application/json,.json" });
  const origin = pageOrigin();
  const back = redirectUri();

  async function remember() {
    await store.updateSettings({
      clientId: clientId.value.trim(),
      eventName: eventName.value.trim(),
    });
  }

  const form = h("form", {}, [
    h("h1", { text: "設定" }),
    h("section", { class: "panel" }, [
      h("h2", { text: "この端末" }),
      h("p", { class: "help", text: "入力した内容は、まずこの端末の中に保存されます。通信がなくても、最後に開いていたデータを表示します。" }),
      h("p", { text: settings.lastOnlineAt ? `最後にオンラインだった時刻: ${formatWhen(settings.lastOnlineAt)}` : "オンラインになった記録はまだありません。" }),
      h("p", { text: settings.lastSyncAt ? `最後の同期: ${formatWhen(settings.lastSyncAt)}` : "Google Driveとはまだ同期していません。" }),
      settings.lastSyncError ? h("p", { class: "warn", text: settings.lastSyncError }) : null,
    ]),
    h("section", { class: "panel" }, [
      h("h2", { text: "次のコミケの名前" }),
      h("label", { class: "field" }, [
        h("span", { text: "表示名" }),
        eventName,
        h("small", { class: "help", text: "サークルの配置の見出しに出します。空でも構いません。" }),
      ]),
    ]),
    h("section", { class: "panel" }, [
      h("h2", { text: "パソコンとスマホで同じデータを見る" }),
      h("p", { class: "help", text: "サイト自体にデータは入りません。同期すると、自分のGoogle Driveの「コミケ本棚」フォルダにだけ保存されます。料金はかかりません。Drive APIも、個人利用の範囲では無料です。" }),
      h("label", { class: "field" }, [
        h("span", { text: "OAuthクライアントID" }),
        clientId,
      ]),
      h("div", { class: "row-actions" }, [
        h("button", {
          type: "button",
          class: "btn",
          text: "ポップアップで同期",
          onclick: async () => {
            await remember();
            document.dispatchEvent(new CustomEvent("app-sync", { detail: { mode: "popup" } }));
          },
        }),
        h("button", {
          type: "button",
          class: "btn secondary",
          text: "この画面で同期",
          onclick: async () => {
            await remember();
            try {
              startRedirectLogin(clientId.value.trim());
            } catch (error) {
              toast(error.message || "同期を始められませんでした");
            }
          },
        }),
      ]),
      h("details", { class: "guide", open: settings.clientId ? null : true }, [
        h("summary", { text: "GoogleクライアントIDの作り方" }),
        h("ol", { class: "steps" }, [
          h("li", { text: "Google Cloud Console を開きます。課金の登録は不要です。" }),
          h("li", { text: "新しいプロジェクトを作ります。" }),
          h("li", { text: "「APIとサービス」のライブラリで Google Drive API を有効にします。" }),
          h("li", { text: "OAuth同意画面を「外部」で作り、テストユーザーに自分のGmailを追加します。" }),
          h("li", { text: "認証情報で、種類「ウェブアプリケーション」のOAuthクライアントIDを作ります。" }),
          h("li", {}, [
            "承認済みのJavaScript生成元に、次のオリジンだけを追加します（パスは付けません）。",
            h("code", { class: "copy-line", text: origin }),
            h("button", { type: "button", class: "btn ghost", text: "オリジンをコピー", onclick: () => copyText(origin) }),
          ]),
          h("li", {}, [
            "スマホで「この画面で同期」を使うときは、承認済みのリダイレクトURIにも次を追加します。",
            h("code", { class: "copy-line", text: back }),
            h("button", { type: "button", class: "btn ghost", text: "URIをコピー", onclick: () => copyText(back) }),
          ]),
          h("li", { text: "表示されたクライアントIDを上の欄に貼り、パソコンとスマホの両方で同じGoogleアカウントを選んで同期します。" }),
        ]),
        h("p", { class: "help", text: "ホーム画面に追加したアイコンと、ブラウザの通常タブは、iPhoneでは保存場所が別になることがあります。同期は、普段使う開き方で行ってください。" }),
      ]),
    ]),
    h("section", { class: "panel" }, [
      h("h2", { text: "ファイルで持ち運ぶ" }),
      h("p", { class: "help", text: "Googleの設定がまだのときは、書き出したJSONをDriveやメールで送り、もう一方の端末で読み込めます。写真もファイルに含まれます。" }),
      h("div", { class: "row-actions" }, [
        h("button", { type: "button", class: "btn secondary", text: "書き出す", onclick: exportFile }),
      ]),
      h("label", { class: "check" }, [
        replace,
        h("span", { text: "この端末のデータを消してから読み込む" }),
      ]),
      h("label", { class: "field" }, [
        h("span", { text: "バックアップを読み込む" }),
        file,
      ]),
    ]),
    h("section", { class: "panel" }, [
      h("h2", { text: "ホーム画面に置く" }),
      h("p", { class: "help", text: "iPhoneは共有ボタンから「ホーム画面に追加」、Androidはブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」です。追加したあとも、オフラインでは最後にオンラインだったときのデータを表示します。" }),
    ]),
    h("section", { class: "panel danger-zone" }, [
      h("h2", { text: "この端末のデータを消す" }),
      h("p", { class: "help", text: "この端末の本、サークル、作者、写真を消します。Drive上のファイルは残ります。" }),
      h("button", {
        type: "button",
        class: "btn danger-solid",
        text: "すべて削除",
        onclick: async () => {
          const ok = await askPhrase("消すには、下の欄へ「削除」と入力してください。");
          if (!ok) return;
          await store.resetAll();
          toast("この端末のデータを削除しました");
          document.dispatchEvent(new CustomEvent("app-render"));
        },
      }),
    ]),
  ]);

  form.addEventListener("submit", (event) => event.preventDefault());
  file.addEventListener("change", async () => {
    const picked = file.files?.[0];
    file.value = "";
    if (!picked) return;
    try {
      const data = JSON.parse(await picked.text());
      await store.importBundle(data, { replace: replace.checked });
      toast(replace.checked ? "読み込んで置き換えました" : "読み込みました。更新時刻が新しい方を残しています");
      document.dispatchEvent(new CustomEvent("app-render"));
    } catch (error) {
      toast(error.message || "読み込めませんでした");
    }
  });
  parent.append(form);
  return () => {};
}

async function exportFile() {
  try {
    const bundle = await store.exportBundle();
    const blob = new Blob([JSON.stringify(bundle)], { type: "application/json" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `comike-shelf-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("書き出しました");
  } catch (error) {
    toast(error.message || "書き出せませんでした");
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("コピーしました");
  } catch {
    toast("コピーできませんでした。表示されている文字を選択してください");
  }
}
