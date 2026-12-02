import { Outlet, createRootRoute, useNavigate } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { InitialSetupScreen } from "@/components/initial-setup-screen";
import { Toaster } from "@/components/ui/sonner";
import { useAppState } from "@/lib/app-state";
import { useOnOpenMcpSetup } from "@/lib/use-on-open-mcp-setup";

export const Route = createRootRoute({
  component: RootComponent,
});

function RootComponent() {
  const { initialized, start } = useAppState();
  const navigate = useNavigate();

  // トレイメニューの「MCP連携」。初回セットアップが済む前は、画面(Outlet)を出していないため、遷移しない
  // (遷移すると、セットアップ完了後に、メイン画面でなく、この画面が開く)。
  useOnOpenMcpSetup(() => {
    if (initialized) void navigate({ to: "/mcp" });
  });

  return (
    <>
      {initialized === null ? null : initialized ? <Outlet /> : <InitialSetupScreen onStart={start} />}
      <TanStackRouterDevtools position="bottom-right" />
      <Toaster />
    </>
  );
}
