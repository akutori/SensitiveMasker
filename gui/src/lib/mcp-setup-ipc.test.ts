import { beforeEach, describe, expect, it, vi } from "vitest";

const tauriCore = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => tauriCore);
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

import { listen } from "@tauri-apps/api/event";
import { getMcpSetupInfo, onOpenMcpSetup } from "./mcp-setup-ipc";

// Rust側のコマンド(mcp_setup.rsのget_mcp_setup_info)が返すキー名(snake_case)と、画面が使う名前(camelCase)の対応を固定する。
describe("MCP連携の情報のIPC", () => {
  beforeEach(() => {
    tauriCore.invoke.mockReset();
  });

  it("get_mcp_setup_infoの結果を、画面が使う名前へ詰め替えて返す", async () => {
    tauriCore.invoke.mockResolvedValue({
      masker_mcp_path: "/dummy/bin/masker-mcp",
      masker_path: null,
      os: "linux",
      ephemeral_location: true,
      vscode_cli_path: "/dummy/vscode/bin/code",
    });

    const info = await getMcpSetupInfo();

    expect(tauriCore.invoke).toHaveBeenCalledWith("get_mcp_setup_info");
    expect(info).toEqual({
      maskerMcpPath: "/dummy/bin/masker-mcp",
      maskerPath: null,
      os: "linux",
      ephemeralLocation: true,
      vscodeCliPath: "/dummy/vscode/bin/code",
    });
  });
});

// Rust側(tray.rsのOPEN_MCP_SETUP_EVENT)が、トレイメニューの「MCP連携」を知らせるイベントの名前を固定する。
describe("トレイからのMCP連携画面の通知", () => {
  it("onOpenMcpSetupは、Rust側が知らせるイベント名を購読し、購読の解除を返す", async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockResolvedValue(unlisten);
    const handler = vi.fn();

    const stop = await onOpenMcpSetup(handler);

    expect(listen).toHaveBeenCalledWith("open-mcp-setup", handler);
    expect(stop).toBe(unlisten);
  });
});
