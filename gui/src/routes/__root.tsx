import { Outlet, createRootRoute, useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { InitialSetupScreen } from "@/components/initial-setup-screen";
import { Toaster } from "@/components/ui/sonner";
import { useAppState } from "@/lib/app-state";
import { decideOpenMcpSetup } from "@/lib/open-mcp-setup-decision";
import { useOnOpenMcpSetup } from "@/lib/use-on-open-mcp-setup";

export const Route = createRootRoute({
  component: RootComponent,
});

function RootComponent() {
  const { initialized, start } = useAppState();
  const navigate = useNavigate();

  const pathname = useRouterState({ select: (state) => state.location.pathname });

  // トレイメニューの「MCP連携」(扱いは、decideOpenMcpSetup)。
  useOnOpenMcpSetup(() => {
    switch (decideOpenMcpSetup(initialized, pathname)) {
      case "navigate":
        void navigate({ to: "/mcp" });
        break;
      case "blocked-by-editing":
        toast.info("ルールを編集中のため、画面を移動しませんでした。保存してから、メイン画面の「MCP連携」を開いてください。");
        break;
      case "ignore":
        break;
    }
  });

  return (
    <>
      {initialized === null ? null : initialized ? <Outlet /> : <InitialSetupScreen onStart={start} />}
      <TanStackRouterDevtools position="bottom-right" />
      <Toaster />
    </>
  );
}
