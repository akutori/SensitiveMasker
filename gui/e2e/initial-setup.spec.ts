import { readFileSync } from "node:fs";
import path from "node:path";

// 画面に出る版の出所はtauri.conf.json(Rust側のget_app_version)。
const EXPECTED_VERSION = (
  JSON.parse(readFileSync(path.resolve(__dirname, "../src-tauri/tauri.conf.json"), "utf8")) as { version: string }
).version;

describe("初回セットアップ", () => {
  it("「始める」を押すとメイン画面(マスク実行ボタン)へ遷移する", async () => {
    const startButton = await $("button=始める");
    await startButton.waitForExist({ timeout: 10000 });
    await startButton.click();

    const maskButton = await $("button*=マスク実行");
    await maskButton.waitForExist({ timeout: 10000 });
    await expect(maskButton).toBeDisplayed();
  });

  it("メイン画面の見出しの横に、アプリのバージョンが「v」付きで表示される", async () => {
    const version = await $('[data-testid="app-version"]');
    await version.waitForExist({ timeout: 10000 });
    await expect(version).toHaveText(`v${EXPECTED_VERSION}`);
    // 見出し自体の文字列は、バージョンを含まない。
    await expect($("h1=SensitiveMasker")).toExist();
  });

  // OSのタイトルバーの文字列。画面(DOM)の外のため、Tauriのウィンドウ取得コマンド(core:defaultに含まれる権限)で読む。
  it("OSのウィンドウタイトルに、バージョンが付く", async () => {
    const title = await browser.tauri.execute(({ core }) => core.invoke("plugin:window|title", { label: "main" }));
    await expect(title).toBe(`SensitiveMasker v${EXPECTED_VERSION}`);
  });
});
