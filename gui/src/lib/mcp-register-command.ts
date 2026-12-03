// MCPクライアントへ`masker-mcp`を登録するコマンドの文字列を作る(画面が表示し、利用者がコピーして自分で実行する。
// アプリがこのコマンドを実行することはない)。
//
// 引用符の規則はシェルごとに違う。Windowsは、PowerShell 7(pwsh)で実行する前提で組み立てる。macOS・Linuxは、
// POSIXのシェル(sh・bash・zsh)の前提。

export type McpClient = "claude-code" | "codex" | "vscode";
export type McpOs = "windows" | "macos" | "linux";

export const MCP_SERVER_NAME = "masker-mcp";

export const MCP_CLIENTS: ReadonlyArray<{ value: McpClient; label: string }> = [
  { value: "claude-code", label: "Claude Code" },
  { value: "codex", label: "Codex" },
  { value: "vscode", label: "VS Code" },
];

// 各クライアントが、登録を保存する範囲。画面の注意書きに出す。
export const MCP_CLIENT_SCOPE_NOTES: Readonly<Record<McpClient, string>> = {
  "claude-code": "Claude Codeでは、ユーザー全体(すべてのプロジェクト)に登録されます。",
  codex: "Codexでは、共通の設定ファイル(~/.codex/config.toml)に登録されます。",
  vscode: "VS Codeでは、ユーザープロファイルに登録され、特定のワークスペースに限らず使えます。",
};

// 引用符で囲まなくてよい文字だけの語。-で始まる語は、オプションと解釈されるため、絶対パスだけを渡す前提(先頭は/またはドライブ名)。
const SH_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;
const PWSH_SAFE = /^[A-Za-z0-9_.:\\/-]+$/;

// 制御文字(改行を含む)は、1行のコマンドに安全に埋め込めない。
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function quoteSh(value: string): string {
  if (SH_SAFE.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

// PowerShellは、ASCIIの'のほかに、曲がった一重引用符(U+2018・U+2019・U+201A・U+201B)も、一重引用符として扱う。
// 一重引用符の中では、これらを重ねると、その文字そのものになる。
function quotePwsh(value: string): string {
  if (PWSH_SAFE.test(value)) return value;
  return `'${value.replace(/['‘’‚‛]/g, (quote) => quote + quote)}'`;
}

// JSON文字列を、ネイティブコマンドの1つの引数として渡す。Windowsのネイティブコマンドは、引数の文字列を、Cのランタイムの規則
// (二重引用符は、\"と書く。直前の連続するバックスラッシュは、2倍にする)で、引数へ分け直すため、二重引用符を\"にする。
function quotePwshJson(json: string): string {
  const forCrt = json.replace(/(\\*)"/g, (_, backslashes: string) => `${backslashes}${backslashes}\\"`);
  return quotePwsh(forCrt);
}

// VS Codeのコマンドラインツールの呼び出し方。既定のインストール先で見つかった絶対パスがあれば、それを呼ぶ。
// Windowsの`code`は、PATH上のフォルダの並び順によっては、コマンドラインの入口(bin\code.cmd)でなく、本体のCode.exeに解決され、
// Code.exeは--add-mcpを処理せず、何も書き込まずに終わる。既定の場所に無い(別の場所へ入れた)場合は、PATHの解決に任せ、
// Windowsは、Code.exeに当たらないよう、拡張子付きのcode.cmdを名指しする。
function vscodeProgram(os: McpOs, vscodeCliPath: string | null | undefined): string {
  const windows = os === "windows";
  const embeddable =
    vscodeCliPath != null &&
    vscodeCliPath !== "" &&
    !CONTROL_CHARS.test(vscodeCliPath) &&
    !(windows && vscodeCliPath.includes('"'));
  if (embeddable) return windows ? `& ${quotePwsh(vscodeCliPath)}` : quoteSh(vscodeCliPath);
  return windows ? "code.cmd" : "code";
}

/**
 * クライアントごとの登録コマンド。コマンドへ安全に埋め込めないパス(空・制御文字を含む・Windowsで二重引用符を含む)は、
 * 組み立てず、nullを返す。
 */
export function buildRegisterCommand(
  client: McpClient,
  os: McpOs,
  binaryPath: string,
  vscodeCliPath?: string | null
): string | null {
  if (binaryPath === "" || CONTROL_CHARS.test(binaryPath)) return null;
  const windows = os === "windows";
  if (windows && binaryPath.includes('"')) return null;

  const quotePath = windows ? quotePwsh : quoteSh;
  switch (client) {
    case "claude-code":
      return `claude mcp add --scope user ${MCP_SERVER_NAME} -- ${quotePath(binaryPath)}`;
    case "codex":
      return `codex mcp add ${MCP_SERVER_NAME} -- ${quotePath(binaryPath)}`;
    case "vscode": {
      const json = JSON.stringify({ name: MCP_SERVER_NAME, command: binaryPath });
      return `${vscodeProgram(os, vscodeCliPath)} --add-mcp ${windows ? quotePwshJson(json) : quoteSh(json)}`;
    }
  }
}
