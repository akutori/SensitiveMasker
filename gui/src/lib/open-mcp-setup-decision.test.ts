import { describe, expect, it } from "vitest";
import { decideOpenMcpSetup } from "./open-mcp-setup-decision";

describe("トレイの「MCP連携」を受けたときの画面の扱い", () => {
  it("メイン画面・プロファイル管理画面からは、遷移する", () => {
    expect(decideOpenMcpSetup(true, "/")).toBe("navigate");
    expect(decideOpenMcpSetup(true, "/profiles")).toBe("navigate");
  });

  it("ルール編集画面では、未保存の編集を失わないよう、遷移しない", () => {
    expect(decideOpenMcpSetup(true, "/rules/12")).toBe("blocked-by-editing");
    expect(decideOpenMcpSetup(true, "/rules")).toBe("blocked-by-editing");
  });

  it("名前が似ているだけの経路(/rules-x、/profiles/rules)は、ルール編集画面とみなさない", () => {
    expect(decideOpenMcpSetup(true, "/rules-x")).toBe("navigate");
    expect(decideOpenMcpSetup(true, "/profiles/rules")).toBe("navigate");
  });

  it("既にMCP連携画面なら、何もしない", () => {
    expect(decideOpenMcpSetup(true, "/mcp")).toBe("ignore");
  });

  it("初回セットアップが済む前(false)と、状態が未確定(null)のときは、何もしない", () => {
    expect(decideOpenMcpSetup(false, "/")).toBe("ignore");
    expect(decideOpenMcpSetup(null, "/")).toBe("ignore");
  });
});
