import { useEffect, useLayoutEffect, useRef } from "react";
import { onOpenMcpSetup } from "./mcp-setup-ipc";
import { subscribeUntilStopped } from "./subscription";

// トレイメニューの「MCP連携」(Rust側が知らせる)が選ばれたときに、handlerを呼ぶ。handlerは、描画のたびに新しくなるため、
// 最新のものを参照へ写し、購読は、この画面が表示されている間、1回だけにする(use-on-hidden-to-tray.tsと同じ方針)。
export function useOnOpenMcpSetup(handler: () => void): void {
  const latestHandler = useRef(handler);
  useLayoutEffect(() => {
    latestHandler.current = handler;
  });

  useEffect(() => subscribeUntilStopped(() => onOpenMcpSetup(() => latestHandler.current())), []);
}
