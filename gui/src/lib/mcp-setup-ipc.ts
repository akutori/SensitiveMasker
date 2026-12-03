import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { McpOs } from "./mcp-register-command";

export interface McpSetupInfo {
  /** GUIの実行ファイルと同じ場所にあるmasker-mcpの絶対パス。無ければnull。 */
  maskerMcpPath: string | null;
  /** GUIの実行ファイルと同じ場所にあるmaskerの絶対パス。無ければnull(PATHにあれば、masker-mcpは動く)。 */
  maskerPath: string | null;
  os: McpOs;
  /** 実行ファイルの場所が、起動のたびに変わる(AppImage)。この場所を登録しても、次回の起動で無効になる。 */
  ephemeralLocation: boolean;
  /** VS Codeのコマンドラインツールの、既定のインストール先にあるものの絶対パス。無ければnull(PATHに任せる)。 */
  vscodeCliPath: string | null;
}

interface McpSetupInfoResponse {
  masker_mcp_path: string | null;
  masker_path: string | null;
  os: McpOs;
  ephemeral_location: boolean;
  vscode_cli_path: string | null;
}

export async function getMcpSetupInfo(): Promise<McpSetupInfo> {
  const response = await invoke<McpSetupInfoResponse>("get_mcp_setup_info");
  return {
    maskerMcpPath: response.masker_mcp_path,
    maskerPath: response.masker_path,
    os: response.os,
    ephemeralLocation: response.ephemeral_location,
    vscodeCliPath: response.vscode_cli_path,
  };
}

// トレイメニューの「MCP連携」が、Rust側から知らせるイベント。イベント名は、Rust側(tray.rs)のOPEN_MCP_SETUP_EVENTと同じにする。
export function onOpenMcpSetup(handler: () => void): Promise<() => void> {
  return listen("open-mcp-setup", handler);
}
