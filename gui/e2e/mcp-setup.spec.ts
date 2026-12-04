// 「MCP連携」画面の、メイン画面からの遷移・登録コマンドの表示・クライアントの切り替え・コピー・トレイからの遷移を、実IPCで検証する。
//
// 登録コマンドに入るmasker-mcpの場所は、GUIの実行ファイル(target/debug/gui.exe)と同じ場所のmasker-mcp.exe
// (e2e:buildが、cargo build -p masker-mcpで置く)。
//
// トレイメニューの「MCP連携」自体は、WebDriverから操作できない(OSのトレイ)。Rust側の通知(tray.rsのopen_mcp_setup)は、
// Rustの単体テストで確かめ、ここでは、その通知と同じイベントを画面へ送って、画面が遷移することを確かめる。

import path from "node:path";

const MASKER_MCP_PATH = path.resolve(__dirname, "../../target/debug/masker-mcp.exe");

async function completeInitialSetup() {
  const startButton = await $("button=始める");
  try {
    await startButton.waitForExist({ timeout: 5000 });
    await startButton.click();
  } catch {
    // 既に初期化済み。
  }
  const maskButton = await $("button*=マスク実行");
  await maskButton.waitForExist({ timeout: 10000 });
}

async function openMcpSetupFromMainScreen() {
  await (await $("button=MCP連携")).click();
  await $("h1=MCP連携").waitForExist({ timeout: 10000 });
}

async function backToMainScreen() {
  await (await $("button=閉じる(メイン画面へ)")).click();
  await (await $("button=再読み込み")).waitForExist({ timeout: 10000 });
}

// 切り替えた直後の描画を待つため、表示が目的の内容になるまで待つ。
async function waitForCommandContaining(expected: string) {
  await browser.waitUntil(async () => (await (await $('[data-testid="mcp-register-command"]')).getText()).includes(expected), {
    timeout: 10000,
    timeoutMsg: `登録コマンドに「${expected}」が現れなかった`,
  });
}

async function selectClient(label: string) {
  await (await $('[role="combobox"]')).click();
  await (await $(`[role="option"]=${label}`)).click();
}

describe("MCP連携画面", () => {
  it("メイン画面の「MCP連携」から開き、Claude Codeの登録コマンドに、同梱のmasker-mcpの場所が入る", async () => {
    await completeInitialSetup();
    await openMcpSetupFromMainScreen();

    const command = await $('[data-testid="mcp-register-command"]');
    await command.waitForExist({ timeout: 10000 });
    const text = await command.getText();
    expect(text.startsWith("claude mcp add --scope user masker-mcp -- ")).toBe(true);
    // Windowsのパスは、大文字小文字を区別しない(ドライブ文字などの表記の差を吸収する)。
    expect(text.toLowerCase()).toContain(MASKER_MCP_PATH.toLowerCase());

    await backToMainScreen();
  });

  it("クライアントを切り替えると、登録コマンドが、そのクライアントのものになる", async () => {
    await completeInitialSetup();
    await openMcpSetupFromMainScreen();

    await selectClient("Codex");
    await waitForCommandContaining("codex mcp add masker-mcp -- ");

    await selectClient("VS Code");
    // VS Codeの既定のインストール先にあれば、その絶対パスで呼び、無ければcode.cmdを名指しする(どちらもcode.cmdを呼ぶ)。
    await waitForCommandContaining("code.cmd");
    await waitForCommandContaining(" --add-mcp ");

    await backToMainScreen();
  });

  it("「コピー」を押すと、成功のトーストが出る", async () => {
    await completeInitialSetup();
    await openMcpSetupFromMainScreen();

    await (await $("button=コマンドをコピー")).click();
    await $("div*=登録コマンドをコピーしました").waitForExist({ timeout: 10000 });

    await backToMainScreen();
  });

  it("AIエージェントへの指示文が表示され、「指示文をコピー」を押すと、成功のトーストが出る", async () => {
    await completeInitialSetup();
    await openMcpSetupFromMainScreen();

    // 指示文の全文は、既定では折りたたまれている(閉じた要素のgetTextは、空になるため、開いてから読む)。
    const summary = await $("summary=指示文の全文を表示");
    await summary.waitForExist({ timeout: 10000 });
    await summary.click();
    const instructions = await $('[data-testid="mcp-instructions"]');
    await instructions.waitForDisplayed({ timeout: 10000 });
    expect(await instructions.getText()).toContain("run_masked_command");

    await (await $("button=指示文をコピー")).click();
    await $("div*=指示文をコピーしました").waitForExist({ timeout: 10000 });

    await backToMainScreen();
  });

  it("トレイメニューの「MCP連携」と同じ通知(open-mcp-setup)を受けると、メイン画面から、この画面へ遷移する", async () => {
    await completeInitialSetup();

    await browser.tauri.execute(({ core }) => core.invoke("plugin:event|emit", { event: "open-mcp-setup" }));

    await $("h1=MCP連携").waitForExist({ timeout: 10000 });

    await backToMainScreen();
  });
});
