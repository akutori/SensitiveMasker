import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { warning: vi.fn() } }));

import { toast } from "sonner";
import {
  NO_ENABLED_RULES_MESSAGE,
  NO_ENABLED_RULES_TOAST_DURATION_MS,
  hasNoEnabledRules,
  notifyNoEnabledRules,
} from "./no-enabled-rules-notice";

describe("hasNoEnabledRules", () => {
  it("ルールが1件も無ければ、true", () => {
    expect(hasNoEnabledRules([])).toBe(true);
  });

  it("全てのルールが無効なら、true", () => {
    expect(hasNoEnabledRules([{ enabled: false }, { enabled: false }])).toBe(true);
  });

  it("有効なルールが1件でもあれば、false", () => {
    expect(hasNoEnabledRules([{ enabled: false }, { enabled: true }])).toBe(false);
  });
});

describe("notifyNoEnabledRules", () => {
  beforeEach(() => {
    vi.mocked(toast.warning).mockClear();
  });

  it("有効なルールが無いとき、マスクされずにそのまま出力される旨の警告を、1回出す", () => {
    notifyNoEnabledRules([]);

    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toBe(NO_ENABLED_RULES_MESSAGE);
    expect(NO_ENABLED_RULES_MESSAGE).toContain("マスクされず");
  });

  it("閉じるボタンと自動で閉じる時間を付け、右寄せのボタンを覆わない左下に出す", () => {
    notifyNoEnabledRules([{ enabled: false }]);

    expect(vi.mocked(toast.warning).mock.calls[0][1]).toEqual({
      closeButton: true,
      duration: NO_ENABLED_RULES_TOAST_DURATION_MS,
      position: "bottom-left",
    });
  });

  it("有効なルールがあれば、出さない", () => {
    notifyNoEnabledRules([{ enabled: true }]);

    expect(toast.warning).not.toHaveBeenCalled();
  });
});
