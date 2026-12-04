// マスク実行で、アクティブなプロファイルに有効なルールが1件も無いとき(ルールが無い、または全て無効)、トーストで知らせる。
// 何もマスクされず、入力がそのまま出力されるため、マスクされたと誤解して、外部のLLMへ貼り付けるのを防ぐ。
import { toast } from "sonner";

export const NO_ENABLED_RULES_MESSAGE =
  "このプロファイルには有効なルールが1件もないため、入力はマスクされず、そのまま出力されています。外部に貼らずに、ルールを追加・有効にしてから、もう一度マスクしてください。";

// 文言が長く、読み終えるまでの時間が要るため、マッチ0件の通知と同じく、既定(4秒)より少し長くしている。
export const NO_ENABLED_RULES_TOAST_DURATION_MS = 5000;

export function hasNoEnabledRules(rules: { enabled: boolean }[]): boolean {
  return !rules.some((rule) => rule.enabled);
}

// 左下に出す理由は、zero-match-notice.tsと同じ(右寄せのボタンを覆わないため)。
export function notifyNoEnabledRules(rules: { enabled: boolean }[]): void {
  if (!hasNoEnabledRules(rules)) return;
  toast.warning(NO_ENABLED_RULES_MESSAGE, {
    closeButton: true,
    duration: NO_ENABLED_RULES_TOAST_DURATION_MS,
    position: "bottom-left",
  });
}
