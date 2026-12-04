import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { InitialSetupScreen } from "./initial-setup-screen";

const meta = {
  component: InitialSetupScreen,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof InitialSetupScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    onStart: () => console.log("start clicked"),
  },
  // 保存先は、Windowsだけ、AppDataの外(ユーザーフォルダ直下)にする。画面の説明も、その場所を示す。
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/保存先: Windowsはユーザーフォルダ直下の「\.sensitivemasker」/)).toBeInTheDocument();
  },
};
