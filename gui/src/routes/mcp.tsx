import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { McpSetupScreen } from "@/components/mcp-setup-screen";
import { writeClipboardTextUntracked } from "@/lib/clipboard-ipc";
import type { McpClient } from "@/lib/mcp-register-command";
import { getMcpSetupInfo, type McpSetupInfo } from "@/lib/mcp-setup-ipc";

export const Route = createFileRoute("/mcp")({
  component: McpSetupRoute,
});

function McpSetupRoute() {
  const navigate = useNavigate();
  const [info, setInfo] = useState<McpSetupInfo | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [client, setClient] = useState<McpClient>("claude-code");

  useEffect(() => {
    let disposed = false;
    getMcpSetupInfo().then(
      (value) => {
        if (!disposed) setInfo(value);
      },
      () => {
        if (!disposed) setLoadFailed(true);
      }
    );
    return () => {
      disposed = true;
    };
  }, []);

  // 登録コマンドは、パスを含むだけで、秘匿情報ではない。追跡して終了時に消す対象(writeClipboardText)にはしない。
  const copy = async (command: string) => {
    try {
      await writeClipboardTextUntracked(command);
      toast.success("登録コマンドをコピーしました");
    } catch {
      toast.error("クリップボードへコピーできませんでした。コマンドを選択して、手動でコピーしてください。");
    }
  };

  const copyInstructions = async (instructions: string) => {
    try {
      await writeClipboardTextUntracked(instructions);
      toast.success("指示文をコピーしました");
    } catch {
      toast.error("クリップボードへコピーできませんでした。指示文を選択して、手動でコピーしてください。");
    }
  };

  return (
    <McpSetupScreen
      info={info}
      loadFailed={loadFailed}
      client={client}
      onClientChange={setClient}
      onCopy={copy}
      onCopyInstructions={copyInstructions}
      onClose={() => void navigate({ to: "/" })}
    />
  );
}
