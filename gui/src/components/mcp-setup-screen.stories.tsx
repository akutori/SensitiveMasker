import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { McpClient } from "@/lib/mcp-register-command";
import { AGENT_INSTRUCTIONS } from "@/lib/agent-instructions";
import type { McpSetupInfo } from "@/lib/mcp-setup-ipc";
import { McpSetupScreen, type McpSetupScreenProps } from "./mcp-setup-screen";

const meta = {
  component: McpSetupScreen,
  // この画面は、アクセシビリティの違反をテストの失敗にする(共通の設定は、違反を表示するだけの'todo')。
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta<typeof McpSetupScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

const LINUX_INFO: McpSetupInfo = {
  maskerMcpPath: "/usr/bin/masker-mcp",
  maskerPath: "/usr/bin/masker",
  os: "linux",
  ephemeralLocation: false,
  vscodeCliPath: null,
};

const WINDOWS_INFO: McpSetupInfo = {
  maskerMcpPath: "C:\\Program Files\\SensitiveMasker\\masker-mcp.exe",
  maskerPath: "C:\\Program Files\\SensitiveMasker\\masker.exe",
  os: "windows",
  ephemeralLocation: false,
  vscodeCliPath: null,
};

const BASE_ARGS: McpSetupScreenProps = {
  info: LINUX_INFO,
  client: "claude-code",
  onClientChange: () => {},
  onCopy: () => {},
  onCopyInstructions: () => {},
  onClose: () => {},
};

// クライアントの選択は、画面の中の状態として保つ(アプリ本体では、ルートが保持する)。
function Stateful(props: McpSetupScreenProps) {
  const [client, setClient] = useState<McpClient>(props.client);
  return <McpSetupScreen {...props} client={client} onClientChange={setClient} />;
}

export const ClaudeCodeOnLinux: Story = {
  args: BASE_ARGS,
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-register-command")).toHaveTextContent(
      "claude mcp add --scope user masker-mcp -- /usr/bin/masker-mcp"
    );
    await expect(canvas.getByTestId("mcp-scope-note")).toHaveTextContent("ユーザー全体");
    await expect(canvas.getByTestId("mcp-masker-mcp-status")).toHaveTextContent("/usr/bin/masker-mcp");
    // 手順は、既定のウィンドウの高さに収めるため、既定で折りたたむ。AIエージェントの選択は、登録コマンドの下にある。
    await expect((canvas.getByTestId("mcp-steps-details") as HTMLDetailsElement).open).toBe(false);
    const select = canvas.getByRole("combobox", { name: "お使いのAIエージェント:" });
    await expect(
      canvas.getByTestId("mcp-register-command").compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    // リスク(削除や変更も含む任意のコマンド)を、太字の警告として、登録の手順より前に出す。
    const warning = canvas.getByText(/削除や変更も含む/).closest("p") as HTMLElement;
    await expect(warning).toHaveTextContent("信頼できるAIエージェントにだけ、登録してください。");
    await expect(warning.compareDocumentPosition(canvas.getByText("登録の手順")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getByText("ターミナル(bash・zsh など)に貼り付けて、Enterキーを押します。")).toBeInTheDocument();
  },
};

// クライアントを切り替えると、コマンドと、登録される範囲の説明が、そのクライアントのものに変わる。
export const SwitchClient: Story = {
  args: BASE_ARGS,
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    const command = await canvas.findByTestId("mcp-register-command");

    await userEvent.click(canvas.getByRole("combobox", { name: "お使いのAIエージェント:" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Codex" }));
    await expect(command).toHaveTextContent("codex mcp add masker-mcp -- /usr/bin/masker-mcp");
    await expect(canvas.getByTestId("mcp-scope-note")).toHaveTextContent("~/.codex/config.toml");

    await userEvent.click(canvas.getByRole("combobox", { name: "お使いのAIエージェント:" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "VS Code" }));
    await expect(command).toHaveTextContent(`code --add-mcp '{"name":"masker-mcp","command":"/usr/bin/masker-mcp"}'`);
    await expect(canvas.getByTestId("mcp-scope-note")).toHaveTextContent("ユーザープロファイル");
  },
};

export const WindowsWithSpaces: Story = {
  args: { ...BASE_ARGS, info: WINDOWS_INFO },
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-register-command")).toHaveTextContent(
      "claude mcp add --scope user masker-mcp -- 'C:\\Program Files\\SensitiveMasker\\masker-mcp.exe'"
    );
    await expect(canvas.getByText("PowerShell 7(pwsh)に貼り付けて、Enterキーを押します。")).toBeInTheDocument();
  },
};

// 登録しただけでは、AIエージェントがこのツールを選ぶとは限らない。指示ファイルへ貼る指示文を、貼り付け先とともに示す。
export const AgentInstructions: Story = {
  args: BASE_ARGS,
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-instructions")).toHaveTextContent("run_masked_command");
    // 全文は、既定では折りたたまれ(既定のウィンドウの高さに収めるため)、開くと見える。コピーのボタンは、閉じたままでも押せる。
    const details = canvas.getByTestId("mcp-instructions-details") as HTMLDetailsElement;
    await expect(details.open).toBe(false);
    await expect(canvas.getByRole("button", { name: "指示文をコピー" })).toBeVisible();
    await userEvent.click(canvas.getByText("指示文の全文を表示"));
    await expect(details.open).toBe(true);
    await expect(canvas.getByTestId("mcp-instructions")).toBeVisible();
    await expect(canvas.getByTestId("mcp-instruction-targets")).toHaveTextContent("~/.claude/CLAUDE.md");
    // 登録の手順に、指示文を貼る手順がある。
    await expect(
      await canvas.findByText("下の「AIエージェントへの指示文」を、指示ファイル(CLAUDE.md)に貼り付けます。")
    ).toBeInTheDocument();
    // 指示文は、このツールを使う対象と、対象外(副作用のあるコマンド)を示す。
    await expect(canvas.getByTestId("mcp-instructions")).toHaveTextContent("対象外");
  },
};

// 貼り付け先は、選んだAIエージェントのものになる。全プロジェクト共通を、プロジェクトごとより先に示す。
export const AgentInstructionTargetsFollowTheClient: Story = {
  args: BASE_ARGS,
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    const targets = await canvas.findByTestId("mcp-instruction-targets");
    const items = within(targets).getAllByRole("listitem");
    await expect(items[0]).toHaveTextContent("全プロジェクト共通: ~/.claude/CLAUDE.md");
    await expect(items[1]).toHaveTextContent("プロジェクトごと: プロジェクトの CLAUDE.md");

    await userEvent.click(canvas.getByRole("combobox", { name: "お使いのAIエージェント:" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Codex" }));
    await expect(targets).toHaveTextContent("~/.codex/AGENTS.md");
    await expect(targets).not.toHaveTextContent("CLAUDE.md");

    await userEvent.click(canvas.getByRole("combobox", { name: "お使いのAIエージェント:" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "VS Code" }));
    await expect(targets).toHaveTextContent(".github/copilot-instructions.md");
    await expect(within(targets).getAllByRole("listitem")[0]).toHaveTextContent("全プロジェクト共通");
    // 手順の、指示ファイルの名前も、選んだAIエージェントのものになる。
    await expect(await canvas.findByText(/指示ファイル\(copilot-instructions\.md など\)に貼り付けます/)).toBeInTheDocument();
  },
};

// 「指示文をコピー」は、画面に出している指示文そのものを渡す。
export const CopyInstructionsPassesTheDisplayedText: Story = {
  args: { ...BASE_ARGS, onCopyInstructions: fn() },
  render: (args) => <Stateful {...args} />,
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "指示文をコピー" }));
    await expect(args.onCopyInstructions).toHaveBeenCalledWith(AGENT_INSTRUCTIONS);
    await expect(canvas.getByTestId("mcp-instructions").textContent).toBe(AGENT_INSTRUCTIONS);
  },
};

// Windowsの VS Code は、既定のインストール先でコマンドラインツールが見つかれば、その絶対パスで呼ぶ(PATHの並び順で、
// codeが本体のCode.exeに解決される環境があるため)。
export const WindowsVsCodeAtDefaultPath: Story = {
  args: {
    ...BASE_ARGS,
    info: {
      ...WINDOWS_INFO,
      vscodeCliPath: "C:\\Users\\dummy\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd",
    },
    client: "vscode",
  },
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    const command = await canvas.findByTestId("mcp-register-command");
    await expect(
      command.textContent?.startsWith(
        "& 'C:\\Users\\dummy\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd' --add-mcp '"
      )
    ).toBe(true);
  },
};

// 既定のインストール先に無いときは、PATHの解決に任せる。Windowsは、本体のCode.exeに当たらないよう、code.cmdを名指しする。
export const WindowsVsCodeNotAtDefaultPath: Story = {
  args: { ...BASE_ARGS, info: WINDOWS_INFO, client: "vscode" },
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    const command = await canvas.findByTestId("mcp-register-command");
    await expect(command.textContent?.startsWith("code.cmd --add-mcp '")).toBe(true);
  },
};

// 「コピー」は、表示しているコマンドそのものを渡す。
export const CopyPassesTheDisplayedCommand: Story = {
  args: { ...BASE_ARGS, onCopy: fn() },
  render: (args) => <Stateful {...args} />,
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "コマンドをコピー" }));
    await expect(args.onCopy).toHaveBeenCalledWith(
      "claude mcp add --scope user masker-mcp -- /usr/bin/masker-mcp"
    );
  },
};

export const CloseReturnsToMain: Story = {
  args: { ...BASE_ARGS, onClose: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "閉じる(メイン画面へ)" }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

// masker-mcpが無いときは、登録コマンドを出さず、理由を示す。
export const MaskerMcpMissing: Story = {
  args: { ...BASE_ARGS, info: { ...LINUX_INFO, maskerMcpPath: null, maskerPath: null } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("masker-mcp が、このアプリと同じ場所に見つからない");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "コマンドをコピー" })).not.toBeInTheDocument();
    await expect(canvas.getByTestId("mcp-masker-mcp-status")).toHaveTextContent("見つかりません");
    // コマンドが無いのに、「コピーします」という手順や、登録先の注意を出さない。
    await expect(canvas.queryByText("登録の手順")).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("mcp-scope-note")).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("mcp-instructions")).not.toBeInTheDocument();
  },
};

// AppImageは、起動のたびに場所が変わる。登録コマンドは出さず、固定の場所に置いた単独の実行ファイルを案内する。
export const AppImageLocation: Story = {
  args: { ...BASE_ARGS, info: { ...LINUX_INFO, maskerMcpPath: "/tmp/.mount_dummy/usr/bin/masker-mcp", ephemeralLocation: true } },
  play: async ({ canvas }) => {
    const notice = await canvas.findByTestId("mcp-command-notice");
    await expect(notice).toHaveTextContent("AppImage");
    // 代わりの手順を、番号付きの手順として示す(masker-cli と masker-mcp-cli の両方を置く条件を含む)。
    await expect(within(notice).getAllByRole("listitem")).toHaveLength(3);
    await expect(notice).toHaveTextContent("masker-mcp-cli と masker-cli");
    await expect(canvas.queryByText("登録の手順")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("mcp-instructions")).not.toBeInTheDocument();
    // 登録に使えない場所を、「実行ファイルの場所」として見せない(見せると、その場所で登録してしまう)。
    await expect(canvas.queryByTestId("mcp-masker-mcp-status")).not.toBeInTheDocument();
    await expect(notice).toHaveTextContent("ここからは登録できません");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "コマンドをコピー" })).not.toBeInTheDocument();
  },
};

// 埋め込めないパス(改行を含む)は、コマンドを組み立てず、手動の登録を案内する。
export const UnsafePath: Story = {
  args: { ...BASE_ARGS, info: { ...LINUX_INFO, maskerMcpPath: "/home/dummy\nuser/masker-mcp" } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("安全に貼り付けられない文字");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
    await expect(canvas.queryByText("登録の手順")).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { ...BASE_ARGS, info: null },
  play: async ({ canvas }) => {
    // 切り替わりが、支援技術へ伝わるよう、状態の通知(status)として出す。
    await expect(await canvas.findByRole("status")).toHaveTextContent("読み込み中");
  },
};

export const LoadFailed: Story = {
  args: { ...BASE_ARGS, info: null, loadFailed: true },
  play: async ({ canvas }) => {
    // 失敗は、すぐ伝わるよう、警告(alert)として出す。
    await expect(await canvas.findByRole("alert")).toHaveTextContent("情報を取得できませんでした");
  },
};
