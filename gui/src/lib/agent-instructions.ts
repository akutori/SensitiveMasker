// AIエージェントの指示ファイル(CLAUDE.mdなど)へ貼る、masker-mcpを使わせるための指示文。MCPクライアントへの登録だけでは、
// AIエージェントが、機微情報を含みうるコマンドで、Bashでなくこのツールを選ぶとは限らないため、利用者が貼って伝える。
//
// ツール名・引数名は、crates/masker-mcp/src/server.rsの実装と一致させる(agent-instructions.test.tsが、一致を確かめる)。

import type { McpClient } from "./mcp-register-command";

export const AGENT_INSTRUCTIONS = [
  "## 機微情報のマスク(SensitiveMasker)",
  "",
  "機微情報(電話番号・パスワード・IPアドレス・認証情報など)が出力に含まれうる、ログや状態を確認するコマンドは、",
  "Bash などのシェルを実行するツールではなく、MCPツール `run_masked_command` で実行してください。",
  "プロファイルのルールに一致した情報は、マスクされてから返されます。ルールに無い情報は、マスクされません。",
  "",
  "### 対象の例",
  "- ログや設定ファイルの表示(tail・cat・journalctl など)。組み込みの読み取りツールで開かず、このツールで実行してください。",
  "- terraform、asterisk -rx、fs_cli など、設定や通話の情報を出すコマンド",
  "",
  "### 対象外",
  "- ファイルの削除や変更など、副作用のあるコマンドは、このツールでなく、通常のツールで実行してください。",
  "- ソースコードの編集・ビルド・テスト・git の操作など、実データを出さないコマンドも、通常のツールで構いません。",
  "",
  "### 使い方",
  "- `command` に、実行するコマンドを渡します(パイプも使えます)。",
  "- `timeout_seconds` は秒です。省略すると300秒で打ち切られます。",
  "- 出力が UTF-8 でないときは、`encoding`(例: shift-jis)を指定します。",
  "",
  "### 注意",
  "- 標準エラー出力は、マスクされず、結果にも含まれません。エラーの内容が必要なときは、コマンドに `2>&1` を付けて、標準出力にまとめてください。",
  "- このツールが無い、またはエラーになるときは、他のツールで代わりに実行せず、利用者に伝えてください。",
].join("\n");

/** 指示文に出てくる、ツール名と引数名。実装(server.rs)との一致を、テストで確かめる。 */
export const AGENT_INSTRUCTIONS_TOOL_NAME = "run_masked_command";
export const AGENT_INSTRUCTIONS_PARAMETER_NAMES = ["command", "timeout_seconds", "encoding"] as const;

export interface InstructionTarget {
  /** 例: 「全プロジェクト共通」。 */
  scope: string;
  /** 例: 「~/.claude/CLAUDE.md」。 */
  where: string;
}

// 各AIエージェントの、指示ファイルの置き場所。全プロジェクト共通を先に示す(登録も、全プロジェクトへ行うため)。
export const AGENT_INSTRUCTION_TARGETS: Readonly<Record<McpClient, ReadonlyArray<InstructionTarget>>> = {
  "claude-code": [
    { scope: "全プロジェクト共通", where: "~/.claude/CLAUDE.md" },
    { scope: "プロジェクトごと", where: "プロジェクトの CLAUDE.md" },
  ],
  codex: [
    { scope: "全プロジェクト共通", where: "~/.codex/AGENTS.md(環境変数 CODEX_HOME を設定している場合は、そのフォルダの中)" },
    { scope: "プロジェクトごと", where: "プロジェクトの AGENTS.md" },
  ],
  vscode: [
    { scope: "全プロジェクト共通", where: "ユーザープロファイルの指示(VS Codeの設定画面から追加)" },
    { scope: "プロジェクトごと", where: "プロジェクトの .github/copilot-instructions.md(GitHub Copilot 用)" },
  ],
};

// 登録の手順で示す、指示ファイルの名前。
export const AGENT_INSTRUCTION_FILE_NAMES: Readonly<Record<McpClient, string>> = {
  "claude-code": "CLAUDE.md",
  codex: "AGENTS.md",
  vscode: "copilot-instructions.md",
};
