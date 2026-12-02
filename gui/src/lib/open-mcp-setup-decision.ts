// トレイメニューの「MCP連携」を受けたときに、画面をどうするか。
//
// ルール編集画面は、編集内容を保存するまで画面の中にしか持たず、離れるときの確認も無い。トレイからの遷移で、保存していない
// 編集が黙って失われないよう、この画面にいるときは遷移しない。

export type OpenMcpSetupDecision = "navigate" | "ignore" | "blocked-by-editing";

export function decideOpenMcpSetup(initialized: boolean | null, pathname: string): OpenMcpSetupDecision {
  // 初回セットアップが済む前は、画面(Outlet)を出していない。遷移すると、セットアップ完了後に、メイン画面でなくこの画面が開く。
  if (initialized !== true) return "ignore";
  if (pathname === "/mcp") return "ignore";
  if (pathname === "/rules" || pathname.startsWith("/rules/")) return "blocked-by-editing";
  return "navigate";
}
