import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MCP_CLIENTS,
  MCP_CLIENT_SCOPE_NOTES,
  buildRegisterCommand,
  type McpClient,
} from "@/lib/mcp-register-command";
import type { McpSetupInfo } from "@/lib/mcp-setup-ipc";

export interface McpSetupScreenProps {
  /** 取得中はnull。 */
  info: McpSetupInfo | null;
  /** 情報の取得に失敗した。 */
  loadFailed?: boolean;
  client: McpClient;
  onClientChange: (client: McpClient) => void;
  onCopy: (command: string) => void;
  onClose: () => void;
}

// JSXの本文は、改行が空白になる。日本語の文の間に空白が入らないよう、1つの文字列として持つ。
const INTRO =
  "AIエージェント(MCPクライアント)から、機微情報をマスクしたコマンドの出力を使えるようにします。" +
  "下のコマンドをターミナルで実行すると、このアプリに同梱の masker-mcp が、クライアントに登録されます。" +
  "このアプリは、登録の操作を代わりには行いません。";

const MESSAGES = {
  loadFailed: "情報を取得できませんでした。アプリを再起動してください。",
  loading: "読み込み中…",
  ephemeralLocation:
    "AppImageは、起動のたびに実行ファイルの場所が変わるため、この場所を登録しても、次回の起動で使えなくなります。" +
    "登録するには、GitHub Releasesの masker-mcp-cli と masker-cli(いずれも単独の実行ファイル)をダウンロードし、" +
    "固定の場所に、masker-mcp と masker という名前で並べて置いてから、masker-mcp の絶対パスを登録してください" +
    "(masker-mcp は、同じ場所かPATHの masker を使います)。",
  missing:
    "このアプリと同じ場所に、masker-mcp が見つかりません。GUIインストーラー版には同梱されています。" +
    "個別に用意した masker-mcp を登録する手順は、docs/mcp/README.md を参照してください。",
  unsafePath:
    "masker-mcp の場所に、コマンドへ安全に埋め込めない文字が含まれるため、登録コマンドを表示できません。" +
    "docs/mcp/README.md を参照して、手動で登録してください。",
} as const;

export function McpSetupScreen({ info, loadFailed, client, onClientChange, onCopy, onClose }: McpSetupScreenProps) {
  const id = useId();

  return (
    <div className="flex h-screen flex-col overflow-y-auto p-5">
      <div className="flex shrink-0 items-center justify-between">
        <h1 className="text-lg font-bold">MCP連携</h1>
        <Button variant="outline" onClick={onClose}>
          閉じる(メイン画面へ)
        </Button>
      </div>

      <p className="mt-4 text-sm">{INTRO}</p>

      <div className="mt-4 flex shrink-0 items-center gap-2">
        <label htmlFor={`${id}-client`} className="text-sm">
          クライアント:
        </label>
        <Select value={client} onValueChange={(value) => onClientChange(value as McpClient)}>
          <SelectTrigger id={`${id}-client`} className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MCP_CLIENTS.map((entry) => (
              <SelectItem key={entry.value} value={entry.value}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <section className="mt-4" aria-labelledby={`${id}-command-heading`}>
        <h2 id={`${id}-command-heading`} className="text-sm font-bold">
          登録コマンド
        </h2>
        <CommandArea info={info} loadFailed={loadFailed} client={client} onCopy={onCopy} />
      </section>

      <section className="mt-5" aria-labelledby={`${id}-status-heading`}>
        <h2 id={`${id}-status-heading`} className="text-sm font-bold">
          状態
        </h2>
        <StatusList info={info} loadFailed={loadFailed} />
      </section>

      <section className="mt-5" aria-labelledby={`${id}-notes-heading`}>
        <h2 id={`${id}-notes-heading`} className="text-sm font-bold">
          注意
        </h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          <li>登録すると、AIエージェントが run_masked_command で、任意のシェルコマンドを実行できるようになります。</li>
          <li>マスクされるのは、コマンドの標準出力だけです。標準エラー出力は、マスクの対象外です。結果には含まれませんが、クライアントのログなどに残る場合があります。</li>
          <li>マスクには、アクティブプロファイルが使われます(ツールの引数でプロファイルを指定した場合は、そちら)。</li>
          <li data-testid="mcp-scope-note">{MCP_CLIENT_SCOPE_NOTES[client]}</li>
        </ul>
      </section>
    </div>
  );
}

function CommandArea({
  info,
  loadFailed,
  client,
  onCopy,
}: Pick<McpSetupScreenProps, "info" | "loadFailed" | "client" | "onCopy">) {
  if (loadFailed) {
    return <Notice>{MESSAGES.loadFailed}</Notice>;
  }
  if (!info) {
    return <Notice>{MESSAGES.loading}</Notice>;
  }
  if (info.ephemeralLocation) {
    return <Notice>{MESSAGES.ephemeralLocation}</Notice>;
  }
  if (!info.maskerMcpPath) {
    return <Notice>{MESSAGES.missing}</Notice>;
  }
  const command = buildRegisterCommand(client, info.os, info.maskerMcpPath);
  if (command === null) {
    return <Notice>{MESSAGES.unsafePath}</Notice>;
  }
  return (
    <div className="mt-1">
      <p className="text-xs text-muted-foreground">
        {info.os === "windows" ? "PowerShell 7(pwsh)で実行してください。" : "ターミナル(sh・bash・zsh)で実行してください。"}
      </p>
      <div className="mt-1 flex items-start gap-2">
        <pre
          className="min-w-0 flex-1 whitespace-pre-wrap break-all rounded-md border border-border bg-muted px-3 py-2 text-sm"
          data-testid="mcp-register-command"
          aria-label="登録コマンド"
        >
          {command}
        </pre>
        <Button variant="outline" onClick={() => onCopy(command)}>
          コピー
        </Button>
      </div>
    </div>
  );
}

function StatusList({ info, loadFailed }: Pick<McpSetupScreenProps, "info" | "loadFailed">) {
  if (loadFailed || !info) return <p className="mt-1 text-sm text-muted-foreground">-</p>;
  return (
    <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
      <dt>masker-mcp</dt>
      <dd className="break-all" data-testid="mcp-masker-mcp-status">
        {info.maskerMcpPath ?? "見つかりません"}
      </dd>
      <dt>masker</dt>
      <dd className="break-all" data-testid="mcp-masker-status">
        {info.maskerPath ?? "同じ場所に見つかりません(PATHにあれば、masker-mcp は動作します)"}
      </dd>
    </dl>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="mt-1 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground"
      data-testid="mcp-command-notice"
    >
      {children}
    </p>
  );
}
