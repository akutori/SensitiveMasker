import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { McpClient } from "@/lib/mcp-register-command";
import type { McpSetupInfo } from "@/lib/mcp-setup-ipc";
import { McpSetupScreen, type McpSetupScreenProps } from "./mcp-setup-screen";

const meta = {
  component: McpSetupScreen,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof McpSetupScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

const LINUX_INFO: McpSetupInfo = {
  maskerMcpPath: "/usr/bin/masker-mcp",
  maskerPath: "/usr/bin/masker",
  os: "linux",
  ephemeralLocation: false,
};

const WINDOWS_INFO: McpSetupInfo = {
  maskerMcpPath: "C:\\Program Files\\SensitiveMasker\\masker-mcp.exe",
  maskerPath: "C:\\Program Files\\SensitiveMasker\\masker.exe",
  os: "windows",
  ephemeralLocation: false,
};

const BASE_ARGS: McpSetupScreenProps = {
  info: LINUX_INFO,
  client: "claude-code",
  onClientChange: () => {},
  onCopy: () => {},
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
    await expect(canvas.getByText("ターミナル(sh・bash・zsh)で実行してください。")).toBeInTheDocument();
  },
};

// クライアントを切り替えると、コマンドと、登録される範囲の説明が、そのクライアントのものに変わる。
export const SwitchClient: Story = {
  args: BASE_ARGS,
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas }) => {
    const command = await canvas.findByTestId("mcp-register-command");

    await userEvent.click(canvas.getByRole("combobox", { name: "クライアント:" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Codex" }));
    await expect(command).toHaveTextContent("codex mcp add masker-mcp -- /usr/bin/masker-mcp");
    await expect(canvas.getByTestId("mcp-scope-note")).toHaveTextContent("~/.codex/config.toml");

    await userEvent.click(canvas.getByRole("combobox", { name: "クライアント:" }));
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
    await expect(canvas.getByText("PowerShell 7(pwsh)で実行してください。")).toBeInTheDocument();
  },
};

// 「コピー」は、表示しているコマンドそのものを渡す。
export const CopyPassesTheDisplayedCommand: Story = {
  args: { ...BASE_ARGS, onCopy: fn() },
  render: (args) => <Stateful {...args} />,
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "コピー" }));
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
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("masker-mcp が見つかりません");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "コピー" })).not.toBeInTheDocument();
    await expect(canvas.getByTestId("mcp-masker-mcp-status")).toHaveTextContent("見つかりません");
  },
};

// AppImageは、起動のたびに場所が変わる。登録コマンドは出さず、固定の場所に置いた単独の実行ファイルを案内する。
export const AppImageLocation: Story = {
  args: { ...BASE_ARGS, info: { ...LINUX_INFO, maskerMcpPath: "/tmp/.mount_dummy/usr/bin/masker-mcp", ephemeralLocation: true } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("AppImage");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "コピー" })).not.toBeInTheDocument();
  },
};

// 埋め込めないパス(改行を含む)は、コマンドを組み立てず、手動の登録を案内する。
export const UnsafePath: Story = {
  args: { ...BASE_ARGS, info: { ...LINUX_INFO, maskerMcpPath: "/home/dummy\nuser/masker-mcp" } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("安全に埋め込めない文字");
    await expect(canvas.queryByTestId("mcp-register-command")).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { ...BASE_ARGS, info: null },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("読み込み中");
  },
};

export const LoadFailed: Story = {
  args: { ...BASE_ARGS, info: null, loadFailed: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("mcp-command-notice")).toHaveTextContent("情報を取得できませんでした");
  },
};
