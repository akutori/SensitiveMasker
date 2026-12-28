import { describe, expect, it } from "vitest";
import type { RuleListItem } from "@/components/rule-edit-screen";
import type { MaskTextResult } from "./masking-ipc";
import { createMaskRunHandlers, type MaskRunDeps } from "./mask-run-handlers";

// 決着を、テストから握れるPromise。
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const PROFILE = { id: "1", name: "dummy-profile" };
const RULES: RuleListItem[] = [
  {
    id: "rule-1",
    name: "dummy-rule",
    patternType: "literal",
    pattern: "0120-000-000",
    mode: "fixed",
    fixedValue: "[TEL]",
    prefix: "",
    enabled: true,
    description: "",
  },
];
const INPUT = "tel: 0120-000-000";
const RESULT: MaskTextResult = { text: "tel: [TEL]", matchCounts: [{ ruleName: "dummy-rule", count: 1 }] };

function setup(overrides: Partial<MaskRunDeps> = {}) {
  const calls: string[] = [];
  const rules = deferred<RuleListItem[]>();
  const masking = deferred<MaskTextResult>();
  const clearCount = { current: 0 };
  const deps: MaskRunDeps = {
    activeProfile: PROFILE,
    inputText: INPUT,
    getRules: (profileName) => {
      calls.push(`getRules:${profileName}`);
      return rules.promise;
    },
    mask: (profileId, profileName, _rules, text) => {
      calls.push(`mask:${profileId}:${profileName}:${text}`);
      return masking.promise;
    },
    clearMappings: (profileId) => {
      calls.push(`clearMappings:${profileId}`);
      return Promise.resolve();
    },
    setInputText: (text) => calls.push(`setInputText:${text}`),
    setOutputText: (text) => calls.push(`setOutputText:${text}`),
    setStatusText: (text) => calls.push(`setStatusText:${text}`),
    notifyResult: (_rules, matchCounts) => calls.push(`notifyResult:${matchCounts.length}`),
    showError: (error) => calls.push(`showError:${(error as Error).message}`),
    ...overrides,
  };
  return { calls, rules, masking, clearCount, handlers: createMaskRunHandlers(deps, clearCount) };
}

// 保留中のPromiseの続きが、全て実行されるまで待つ。
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const CLEAR_CALLS = ["setInputText:", "setOutputText:", `clearMappings:${PROFILE.id}`];
const MASK_CALLS = [`getRules:${PROFILE.name}`, `mask:${PROFILE.id}:${PROFILE.name}:${INPUT}`];

describe("createMaskRunHandlers", () => {
  it("マスク実行の結果を、出力欄と状態表示へ反映して知らせる", async () => {
    const { calls, rules, masking, handlers } = setup();

    const running = handlers.runMask();
    rules.resolve(RULES);
    masking.resolve(RESULT);
    await running;

    expect(calls).toEqual([
      ...MASK_CALLS,
      "setOutputText:tel: [TEL]",
      `setStatusText:アクティブプロファイル: ${PROFILE.name} ・ 直近のマスク実行でマッピング1件を置換`,
      "notifyResult:1",
    ]);
  });

  it("アクティブなプロファイルが無ければ、マスク実行は何もしない", async () => {
    const { calls, handlers } = setup({ activeProfile: undefined });

    await handlers.runMask();

    expect(calls).toEqual([]);
  });

  it("マスク実行に失敗したら、エラーと状態表示で知らせる", async () => {
    const { calls, rules, masking, handlers } = setup();

    const running = handlers.runMask();
    rules.resolve(RULES);
    masking.reject(new Error("dummy-failure"));
    await running;

    expect(calls).toEqual([
      ...MASK_CALLS,
      "showError:dummy-failure",
      `setStatusText:アクティブプロファイル: ${PROFILE.name} ・ マスク実行に失敗しました`,
    ]);
  });

  it("クリアは、入力欄・出力欄を空にし、対応表を破棄する(状態表示は変えない)", () => {
    const { calls, handlers } = setup();

    handlers.clearInputAndOutput();

    expect(calls).toEqual(CLEAR_CALLS);
  });

  it("アクティブなプロファイルが無くても、クリアは両方の欄を空にする", () => {
    const { calls, handlers } = setup({ activeProfile: undefined });

    handlers.clearInputAndOutput();

    expect(calls).toEqual(["setInputText:", "setOutputText:"]);
  });

  it("対応表の破棄に失敗しても、クリアは例外を出さない", async () => {
    const { calls, handlers } = setup({ clearMappings: () => Promise.reject(new Error("dummy-failure")) });

    handlers.clearInputAndOutput();
    await flush();

    expect(calls).toEqual(["setInputText:", "setOutputText:"]);
  });

  it("ルールの取得中にクリアしたら、マスクせず、何も反映しない", async () => {
    const { calls, rules, handlers } = setup();

    const running = handlers.runMask();
    handlers.clearInputAndOutput();
    rules.resolve(RULES);
    await running;

    expect(calls).toEqual([`getRules:${PROFILE.name}`, ...CLEAR_CALLS]);
  });

  it("マスクの処理中にクリアしたら、後から届いた結果を反映しない", async () => {
    const { calls, rules, masking, handlers } = setup();

    const running = handlers.runMask();
    rules.resolve(RULES);
    await flush();
    handlers.clearInputAndOutput();
    masking.resolve(RESULT);
    await running;

    expect(calls).toEqual([...MASK_CALLS, ...CLEAR_CALLS]);
  });

  it("クリアの後に届いた失敗は、知らせない", async () => {
    const { calls, rules, masking, handlers } = setup();

    const running = handlers.runMask();
    rules.resolve(RULES);
    await flush();
    handlers.clearInputAndOutput();
    masking.reject(new Error("dummy-failure"));
    await running;

    expect(calls).toEqual([...MASK_CALLS, ...CLEAR_CALLS]);
  });

  // 画面の再描画で作り直された後のクリアも、実行中のマスクに効く(回数は、呼び出し側が持つ)。
  it("マスク実行を始めた後に作り直したハンドラのクリアでも、結果を反映しない", async () => {
    const { calls, rules, masking, clearCount, handlers } = setup();
    const recreated = createMaskRunHandlers(
      {
        activeProfile: undefined,
        inputText: "",
        getRules: () => Promise.resolve([]),
        mask: () => Promise.resolve(RESULT),
        clearMappings: () => Promise.resolve(),
        setInputText: () => {},
        setOutputText: () => {},
        setStatusText: () => {},
        notifyResult: () => {},
        showError: () => {},
      },
      clearCount
    );

    const running = handlers.runMask();
    rules.resolve(RULES);
    await flush();
    recreated.clearInputAndOutput();
    masking.resolve(RESULT);
    await running;

    expect(calls).toEqual(MASK_CALLS);
  });

  it("クリアの後に始めたマスク実行の結果は、反映する", async () => {
    const { calls, rules, masking, handlers } = setup();

    handlers.clearInputAndOutput();
    const running = handlers.runMask();
    rules.resolve(RULES);
    masking.resolve(RESULT);
    await running;

    expect(calls).toContain("setOutputText:tel: [TEL]");
  });
});
