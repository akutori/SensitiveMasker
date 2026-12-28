// メイン画面の「マスク実行」と「クリア」の流れ。
//
// マスク実行は非同期で、結果が届くまでの間も「クリア」を押せる。クリアより前に始めたマスク実行の結果(失敗を含む)は、
// 画面に反映しない(反映すると、空にした出力欄に、結果が現れるため)。

import type { RuleListItem } from "@/components/rule-edit-screen";
import type { MaskMatchCount, MaskTextResult } from "./masking-ipc";

export interface MaskRunDeps {
  // 操作した時点のアクティブなプロファイル。無ければundefined。
  activeProfile: { id: string; name: string } | undefined;
  inputText: string;
  getRules: (profileName: string) => Promise<RuleListItem[]>;
  mask: (profileId: string, profileName: string, rules: RuleListItem[], text: string) => Promise<MaskTextResult>;
  // プロファイルの対応表(元の値→ダミー値)を破棄する。
  clearMappings: (profileId: string) => Promise<void>;
  setInputText: (text: string) => void;
  setOutputText: (text: string) => void;
  setStatusText: (text: string) => void;
  notifyResult: (rules: RuleListItem[], matchCounts: MaskMatchCount[]) => void;
  showError: (error: unknown) => void;
}

// clearCountは、「クリア」を押した回数。画面の再描画をまたいで保つため、呼び出し側が持つ(refを渡す)。
export function createMaskRunHandlers(deps: MaskRunDeps, clearCount: { current: number }) {
  return {
    async runMask() {
      const { activeProfile } = deps;
      if (!activeProfile) return;
      const clearCountAtStart = clearCount.current;
      const clearedSinceStart = () => clearCount.current !== clearCountAtStart;
      try {
        const rules = await deps.getRules(activeProfile.name);
        // クリアの後にマスクすると、破棄した対応表が、作り直される。
        if (clearedSinceStart()) return;
        const { text, matchCounts } = await deps.mask(activeProfile.id, activeProfile.name, rules, deps.inputText);
        if (clearedSinceStart()) return;
        const totalMatches = matchCounts.reduce((sum, m) => sum + m.count, 0);
        deps.setOutputText(text);
        deps.setStatusText(
          `アクティブプロファイル: ${activeProfile.name} ・ 直近のマスク実行でマッピング${totalMatches}件を置換`
        );
        deps.notifyResult(rules, matchCounts);
      } catch (error) {
        if (clearedSinceStart()) return;
        deps.showError(error);
        deps.setStatusText(`アクティブプロファイル: ${activeProfile.name} ・ マスク実行に失敗しました`);
      }
    },
    clearInputAndOutput() {
      clearCount.current += 1;
      deps.setInputText("");
      deps.setOutputText("");
      // 対応表は実在の機微情報を保持するため、破棄する。失敗しても、プロセス内のメモリの後始末だけの問題なので、
      // 知らせない。
      if (deps.activeProfile) deps.clearMappings(deps.activeProfile.id).catch(() => {});
    },
  };
}
