import { describe, expect, it } from "vitest";
import { MCP_MANUAL_URL, RELEASES_URL, REPOSITORY_URL } from "./project-links";

describe("プロジェクトのリンク", () => {
  it("リリースとMCPの手順書のURLは、同じリポジトリのURLから作られる", () => {
    expect(RELEASES_URL).toBe(`${REPOSITORY_URL}/releases/latest`);
    expect(MCP_MANUAL_URL).toBe(`${REPOSITORY_URL}/blob/master/docs/mcp/README.md`);
  });

  it("末尾のスラッシュを含まない(連結で//にならない)", () => {
    expect(REPOSITORY_URL.endsWith("/")).toBe(false);
  });
});
