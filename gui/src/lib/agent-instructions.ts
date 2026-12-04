// AIエージェントの指示ファイル(CLAUDE.mdなど)へ貼る、masker-mcpを使わせるための指示文。MCPクライアントへの登録だけでは、
// AIエージェントが、機微情報を含みうるコマンドで、Bashでなくこのツールを選ぶとは限らないため、利用者が貼って伝える。
//
// ツール名・引数名は、crates/masker-mcp/src/server.rsの実装と一致させる(agent-instructions.test.tsが、一致を確かめる)。

import type { McpClient } from "./mcp-register-command";

export const AGENT_INSTRUCTIONS = [
  "## 機微情報のマスク(SensitiveMasker)",
  "",
  "機微情報(電話番号・パスワード・IPアドレス・認証情報など)が出力に含まれうるコマンドは、",
  "Bash などのシェルを実行するツールではなく、MCPツール `run_masked_command` で実行してください。",
  "出力は、マスクされてから返されます。",
  "",
  "### 対象の例",
  "- ログの表示(tail・cat・journalctl など)",
  "- terraform、asterisk -rx、fs_cli など、設定や通話の情報を出すコマンド",
  "- 出力に機微情報が含まれるか分からないコマンド",
  "",
  "### 使い方",
  "- `command` に、実行するコマンドを渡します。",
  "- 長く動くコマンドは、`timeout_seconds` を指定します。",
  "- 出力が UTF-8 でないときは、`encoding`(例: shift-jis)を指定します。",
  "",
  "### 注意",
  "- 標準エラー出力は、マスクされません。",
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
    { scope: "全プロジェクト共通", where: "~/.codex/AGENTS.md" },
    { scope: "プロジェクトごと", where: "プロジェクトの AGENTS.md" },
  ],
  vscode: [{ scope: "プロジェクトごと", where: "プロジェクトの .github/copilot-instructions.md" }],
};
