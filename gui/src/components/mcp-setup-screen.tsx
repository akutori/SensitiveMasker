import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MCP_CLIENTS,
  MCP_CLIENT_SCOPE_NOTES,
  buildRegisterCommand,
  type McpClient,
} from "@/lib/mcp-register-command";
import { AGENT_INSTRUCTIONS, AGENT_INSTRUCTION_FILE_NAMES, AGENT_INSTRUCTION_TARGETS } from "@/lib/agent-instructions";
import type { McpSetupInfo } from "@/lib/mcp-setup-ipc";
import { MCP_MANUAL_URL, RELEASES_URL } from "@/lib/project-links";

export interface McpSetupScreenProps {
  /** 取得中はnull。 */
  info: McpSetupInfo | null;
  /** 情報の取得に失敗した。 */
  loadFailed?: boolean;
  client: McpClient;
  onClientChange: (client: McpClient) => void;
  onCopy: (command: string) => void;
  /** 指示文のコピー。指示文は、画面が持つ(AGENT_INSTRUCTIONS)。 */
  onCopyInstructions: (instructions: string) => void;
  onClose: () => void;
}

// 1文を1行にして表示する(文の途中で折り返さず、文の切れ目で改行する)。JSXの本文は、改行が空白になり、日本語の
// 文の間に空白が入るため、文は文字列の配列で持つ。
const PURPOSE = "AIエージェントが実行したコマンドの出力を、機微情報をマスクしてから受け取れるようにします。";
const WARNING = [
  "登録すると、AIエージェントが、このPC上で任意のコマンド(削除や変更も含む)を実行できるようになります。",
  "信頼できるAIエージェントにだけ、登録してください。",
] as const;

const NOTES: ReadonlyArray<ReadonlyArray<string>> = [
  [
    "マスクされるのは、コマンドの通常の出力だけです。",
    "エラー出力はマスクされず、結果にも含まれませんが、AIエージェントのログなどに残る場合があります。",
  ],
  ["マスクには、メイン画面で選んでいるプロファイルが使われます。", "AIエージェントが別のプロファイルを指定した場合は、そちらが使われます。"],
];

const MESSAGES = {
  loadFailed: ["情報を取得できませんでした。", "アプリを再起動してください。"],
  loading: ["読み込み中…"],
  missing: [
    "登録コマンドを表示できません。",
    "masker-mcp が、このアプリと同じ場所に見つからないためです。",
    "インストーラー版のアプリには、付属しています。",
    `別に入手した masker-mcp を登録する手順は、次をご覧ください。 ${MCP_MANUAL_URL}`,
  ],
  unsafePath: [
    "登録コマンドを表示できません。",
    "masker-mcp の場所に、コマンドへ安全に貼り付けられない文字(改行など)が含まれているためです。",
    `次の手順で、手動で登録してください。 ${MCP_MANUAL_URL}`,
  ],
  ephemeralLocationHead: ["AppImageで起動しているため、ここからは登録できません。", "次の手順で、登録できます。"],
} as const;

const EPHEMERAL_LOCATION_STEPS = [
  `次のページから、masker-mcp-cli と masker-cli をダウンロードします。 ${RELEASES_URL}`,
  "同じフォルダに置き、ファイル名を masker-mcp と masker に変えます。",
  `置いた masker-mcp の場所を、AIエージェントに登録します。登録のしかた: ${MCP_MANUAL_URL}`,
] as const;

function Lines({ lines }: { lines: ReadonlyArray<string> }) {
  return (
    <>
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </>
  );
}

function shellName(info: McpSetupInfo | null): string {
  if (!info) return "ターミナル";
  return info.os === "windows" ? "PowerShell 7(pwsh)" : "ターミナル(bash・zsh など)";
}

// 登録コマンドを表示できるかどうか。表示できないとき(取得中・失敗・AppImage・実行ファイルが無い・埋め込めないパス)は、
// 理由を示し、コマンドを前提にした手順や、登録先の注意は出さない(コマンドが無いのに「コピーします」と案内しないため)。
function resolveCommand(info: McpSetupInfo | null, loadFailed: boolean | undefined, client: McpClient): string | null {
  if (loadFailed || !info || info.ephemeralLocation || !info.maskerMcpPath) return null;
  return buildRegisterCommand(client, info.os, info.maskerMcpPath, info.vscodeCliPath);
}

export function McpSetupScreen({
  info,
  loadFailed,
  client,
  onClientChange,
  onCopy,
  onCopyInstructions,
  onClose,
}: McpSetupScreenProps) {
  const id = useId();
  const command = resolveCommand(info, loadFailed, client);

  return (
    <div className="flex h-screen flex-col overflow-y-auto p-5">
      <div className="flex shrink-0 items-center justify-between">
        <h1 className="text-lg font-bold">MCP連携</h1>
        <Button variant="outline" onClick={onClose}>
          閉じる(メイン画面へ)
        </Button>
      </div>

      <div className="mt-4 space-y-1 text-sm">
        <p>{PURPOSE}</p>
        <p className="font-bold">
          <Lines lines={WARNING} />
        </p>
      </div>

      {/* 手順は、既定のウィンドウの高さに収めるため、折りたたむ。コマンドが無い状態では、手順が成り立たないため、出さない。 */}
      {command !== null && (
        <details className="mt-5" data-testid="mcp-steps-details">
          <summary className="cursor-pointer text-sm font-bold">登録の手順</summary>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
            <li>「登録コマンド」の下で、お使いのAIエージェントを選びます。</li>
            <li>下の「登録コマンド」を、コピーします。</li>
            <li>{shellName(info)}に貼り付けて、Enterキーを押します。</li>
            <li>下の「AIエージェントへの指示文」を、指示ファイル({AGENT_INSTRUCTION_FILE_NAMES[client]})に貼り付けます。</li>
          </ol>
          <p className="mt-2 text-sm">
            <Lines lines={["手順3で、コマンドを実行すると、登録されます。", "実行するまでは、設定は何も変わりません。"]} />
          </p>
        </details>
      )}

      <section className="mt-5" aria-labelledby={`${id}-command-heading`}>
        <h2 id={`${id}-command-heading`} className="text-sm font-bold">
          登録コマンド
        </h2>
        <CommandArea info={info} loadFailed={loadFailed} command={command} onCopy={onCopy} />
        {command !== null && (
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor={`${id}-client`}>お使いのAIエージェント:</label>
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
            <p className="mt-1 text-xs text-muted-foreground" data-testid="mcp-scope-note">
              {MCP_CLIENT_SCOPE_NOTES[client]}
            </p>
          </div>
        )}
      </section>

      {command !== null && (
        <section className="mt-5" aria-labelledby={`${id}-instructions-heading`}>
          <h2 id={`${id}-instructions-heading`} className="text-sm font-bold">
            AIエージェントへの指示文
          </h2>
          <div className="mt-1 space-y-1 text-sm">
            <p>登録しただけでは、AIエージェントは、マスクされない通常のツールで、コマンドを実行することがあります。</p>
            <p>次の指示文を、指示ファイルに貼り付けると、このツールが使われやすくなります。</p>
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm" data-testid="mcp-instruction-targets">
            {AGENT_INSTRUCTION_TARGETS[client].map((target) => (
              <li key={target.where}>
                {target.scope}: {target.where}
              </li>
            ))}
          </ul>
          {/* 全文は長く、既定のウィンドウの高さに収まらないため、折りたたむ。コピーは、開かずに行える。 */}
          <div className="mt-2">
            <Button variant="outline" onClick={() => onCopyInstructions(AGENT_INSTRUCTIONS)}>
              指示文をコピー
            </Button>
          </div>
          <details className="mt-2" data-testid="mcp-instructions-details">
            <summary className="cursor-pointer text-sm font-bold">指示文の全文を表示</summary>
            <pre
              className="mt-1 whitespace-pre-wrap break-all rounded-md border border-border bg-muted px-3 py-2 text-sm"
              data-testid="mcp-instructions"
            >
              {AGENT_INSTRUCTIONS}
            </pre>
          </details>
        </section>
      )}

      {/* 登録コマンドに、場所が入っている。通常は見なくてよいため、折りたたむ。AppImageでは、場所が登録に使えないため、出さない。 */}
      {!info?.ephemeralLocation && (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-bold">実行ファイルの場所(通常は、確認しなくても大丈夫です)</summary>
          <StatusList info={info} loadFailed={loadFailed} />
        </details>
      )}

      <section className="mt-5" aria-labelledby={`${id}-notes-heading`}>
        <h2 id={`${id}-notes-heading`} className="text-sm font-bold">
          注意
        </h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {NOTES.map((lines) => (
            <li key={lines[0]}>
              <Lines lines={lines} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function CommandArea({
  info,
  loadFailed,
  command,
  onCopy,
}: Pick<McpSetupScreenProps, "info" | "loadFailed" | "onCopy"> & { command: string | null }) {
  // 切り替わりを、支援技術にも伝える(取得中は、丁寧な通知。失敗は、すぐ伝える通知)。
  if (loadFailed) {
    return (
      <Notice role="alert">
        <Lines lines={MESSAGES.loadFailed} />
      </Notice>
    );
  }
  if (!info) {
    return (
      <Notice role="status">
        <Lines lines={MESSAGES.loading} />
      </Notice>
    );
  }
  if (info.ephemeralLocation) {
    return (
      <Notice>
        <Lines lines={MESSAGES.ephemeralLocationHead} />
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          {EPHEMERAL_LOCATION_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Notice>
    );
  }
  if (!info.maskerMcpPath) {
    return (
      <Notice>
        <Lines lines={MESSAGES.missing} />
      </Notice>
    );
  }
  if (command === null) {
    return (
      <Notice>
        <Lines lines={MESSAGES.unsafePath} />
      </Notice>
    );
  }
  return (
    <div className="mt-1 flex items-start gap-2">
      <pre
        className="min-w-0 flex-1 whitespace-pre-wrap break-all rounded-md border border-border bg-muted px-3 py-2 text-sm"
        data-testid="mcp-register-command"
      >
        {command}
      </pre>
      <Button variant="outline" onClick={() => onCopy(command)}>
        コマンドをコピー
      </Button>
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
        {info.maskerPath ?? "同じ場所に見つかりません(PATHに登録されていれば、masker-mcp は動作します)"}
      </dd>
    </dl>
  );
}

function Notice({ children, role }: { children: ReactNode; role?: "status" | "alert" }) {
  return (
    <div
      role={role}
      className="mt-1 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]"
      data-testid="mcp-command-notice"
    >
      {children}
    </div>
  );
}
