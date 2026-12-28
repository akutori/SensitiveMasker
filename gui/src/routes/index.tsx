import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { MainScreen } from "@/components/main-screen";
import { ProfileNameDialog } from "@/components/profile-name-dialog";
import { FileImportChoiceDialog } from "@/components/file-import-choice-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MatchCountConfirmDialog, type MatchCountRow } from "@/components/match-count-confirm-dialog";
import { ImportPassphraseDialog } from "@/components/import-passphrase-dialog";
import { ImportKeyFileDialog } from "@/components/import-key-file-dialog";
import { ImportConfirmDialog, type ImportPreviewRow } from "@/components/import-confirm-dialog";
import { useAppState, SMX_FILE_FILTERS, toImportPreviewRows } from "@/lib/app-state";
import { createImportConfirmHandlers } from "@/lib/import-confirm-handlers";
import { actionOnHiddenToTray } from "@/lib/hidden-to-tray";
import { keyFileNameOf } from "@/lib/key-file";
import { useImportKeyFile } from "@/lib/use-import-key-file";
import { createImportPassphraseHandlers } from "@/lib/import-passphrase-handlers";
import { isExportImportError } from "@/lib/profile-ipc";
import { openFileDialog, saveFileDialog } from "@/lib/file-dialog";
import { getAppVersion } from "@/lib/app-info-ipc";
import { hasNoEnabledRules } from "@/lib/no-enabled-rules-notice";
import { maskText } from "@/lib/masking-ipc";
import { readTextFile, writeTextFile } from "@/lib/text-file-ipc";
import { useOnHiddenToTray } from "@/lib/use-on-hidden-to-tray";

export const Route = createFileRoute("/")({
  component: MainRoute,
});

// 元のファイル名から既定の保存先ファイル名を作る(拡張子の手前に_maskedを挿む。
// 拡張子が無い場合は.txtを付与する)。
function deriveMaskedFileName(sourcePath: string): string {
  const baseName = sourcePath.split(/[\\/]/).pop() ?? "output.txt";
  const dotIndex = baseName.lastIndexOf(".");
  return dotIndex > 0
    ? `${baseName.slice(0, dotIndex)}_masked${baseName.slice(dotIndex)}`
    : `${baseName}_masked.txt`;
}

type DialogState =
  | { kind: "none" }
  | { kind: "newProfile" }
  | { kind: "fileImportChoice"; sourcePath: string; content: string }
  | { kind: "overwriteConfirm"; content: string }
  | { kind: "matchCountConfirm"; rows: MatchCountRow[]; noEnabledRules: boolean; maskedText: string; sourcePath: string }
  | { kind: "importPassphrase"; session: number; sourcePath: string; fileName: string }
  | { kind: "importKeyFile"; session: number; sourcePath: string; fileName: string }
  | { kind: "importConfirm"; rows: ImportPreviewRow[]; passphraseTrimmed: boolean };

function MainRoute() {
  const navigate = useNavigate();
  const appState = useAppState();
  const { profiles, activeProfileId } = appState;

  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  // 取得に失敗しても、バージョンの表示が出ないだけで、マスキングの操作には影響しないため、握りつぶす。
  const [version, setVersion] = useState<string | undefined>();
  useEffect(() => {
    let disposed = false;
    getAppVersion().then(
      (value) => {
        if (!disposed) setVersion(value);
      },
      () => {}
    );
    return () => {
      disposed = true;
    };
  }, []);
  const [draftName, setDraftName] = useState("");
  const [draftError, setDraftError] = useState<string | undefined>();
  const [passphrase, setPassphrase] = useState("");
  const [passphraseError, setPassphraseError] = useState<string | undefined>();
  // 「直接マスクして別ファイルに保存」の非同期処理(getProfileDetail+maskText)が
  // 完了する前に、ユーザーが確認ダイアログを閉じる・別のファイルを読み込み直す等で
  // 先に進んでしまった場合、古い呼び出しの結果で新しい状態を上書きしないためのgeneration
  // カウンタ(profiles.tsxのcopyGenerationと同じ方針)。sourcePathの値比較だけでは、
  // 同じパスのファイルを読み込み直した場合(内容が変わっていても)に古い結果を
  // 誤って受理してしまうため、値ではなく「これが最新の呼び出しか」で判定する。
  const maskAndSaveGeneration = useRef(0);

  // パスフレーズ入力画面で、復号している間だけtrue(理由はimport-passphrase-handlers.ts)。
  const importDecrypting = useRef(false);
  // この画面が所有する保留(復号の結果として、Rust側に保留された内容)の識別子。確認画面の確定・破棄・離脱は、
  // その保留だけを対象にする(他の画面が始めた復号の保留には触れない)。無ければnull。
  const ownedPendingImportId = useRef<number | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  // 非同期の完了時に、最新の画面の状態を読むための写し(クロージャは、操作した時点の古い状態を掴む)。
  const dialogRef = useRef(dialog);
  useLayoutEffect(() => {
    dialogRef.current = dialog;
  });
  // パスフレーズ入力画面を開いた回の番号(開くたびに増やす)。同じファイルを開き直しても、別の画面として区別する
  // (復号の結果を、OKを押した時の画面にだけ返すため。理由はimport-passphrase-handlers.ts)。
  const importSessionCounter = useRef(0);
  // この画面が破棄されていないか(破棄された後に届いた復号の結果は、見る人が居ない)。
  const mounted = useRef(true);

  const closeDialog = () => setDialog({ kind: "none" });

  const importConfirmHandlers = createImportConfirmHandlers(
    {
      isOpen: () => dialog.kind === "importConfirm",
      commit: (pendingId) => appState.commitImport(pendingId),
      discardPending: (pendingId) => {
        void appState.clearPendingImport(pendingId);
      },
      close: closeDialog,
      closeIfStillOpen: () =>
        setDialog((current) => (current.kind === "importConfirm" ? { kind: "none" } : current)),
    },
    ownedPendingImportId
  );

  const importPassphraseHandlers = createImportPassphraseHandlers(
    {
      target: () =>
        dialog.kind === "importPassphrase"
          ? { session: dialog.session, sourcePath: dialog.sourcePath, passphrase: passphrase }
          : null,
      preview: (sourcePath, passphrase) => appState.previewImport(sourcePath, passphrase),
      isStillOpen: (session) => {
        const shown = dialogRef.current;
        return mounted.current && shown.kind === "importPassphrase" && shown.session === session;
      },
      showConfirm: (result) => {
        setDialog({
          kind: "importConfirm",
          rows: toImportPreviewRows(result.preview),
          passphraseTrimmed: result.passphraseTrimmed,
        });
        // 復号は完了済みでこの先パスフレーズ自体は不要になるため、state上に残さない。
        setPassphrase("");
      },
      showError: (error) => {
        // Rust側は復号失敗・フォーマット不一致・規模超過・名前重複等を原因ごとに
        // 別々の具体的なメッセージとして返すため、1つの汎用文言に一本化しない
        // (一本化すると、正しいパスフレーズでも「誤っている」という誤案内になり、
        // 正当なバックアップファイルを誤って破棄しかねない)。ExportImportError以外の
        // 想定外の例外(Tauri IPC自体の失敗等)の場合のみ汎用文言にフォールバックする
        // (原因を辿れるよう、ログには残す)。
        if (!isExportImportError(error)) console.error("preview_import failed", error);
        setPassphraseError(
          isExportImportError(error)
            ? error.message
            : "パスフレーズが誤っているか、対応していないファイル形式です"
        );
      },
      discardPending: (pendingId) => appState.clearPendingImport(pendingId),
      onBusyChange: setImportBusy,
    },
    importDecrypting,
    ownedPendingImportId
  );

  // 鍵ファイル方式の取り込み。パスフレーズ入力と同じ流れ(復号している間の再入の防止・閉じられた画面の結果の破棄・
  // 保留の所有の記録)を使う。流れの中で、入力の値として渡すのは、鍵ファイルのパス(鍵の中身は、画面へ渡さない)。
  const importKeyFile = useImportKeyFile(dialog.kind === "importKeyFile", importBusy);
  const importKeyFileHandlers = createImportPassphraseHandlers(
    {
      target: () =>
        dialog.kind === "importKeyFile" && importKeyFile.keyFilePath !== null
          ? { session: dialog.session, sourcePath: dialog.sourcePath, passphrase: importKeyFile.keyFilePath }
          : null,
      preview: (sourcePath, keyPath) => appState.previewImportWithKeyFile(sourcePath, keyPath),
      isStillOpen: (session) => {
        const shown = dialogRef.current;
        return mounted.current && shown.kind === "importKeyFile" && shown.session === session;
      },
      showConfirm: (result) => {
        setDialog({
          kind: "importConfirm",
          rows: toImportPreviewRows(result.preview),
          passphraseTrimmed: false,
        });
        importKeyFile.reset();
      },
      showError: (error) => {
        // Rust側は、鍵ファイルの形式・別の鍵ファイル・データの破損などを、原因ごとに、具体的な文言で返す。
        if (!isExportImportError(error)) console.error("preview_import_with_key_file failed", error);
        importKeyFile.setError(isExportImportError(error) ? error.message : "鍵ファイルで復号できませんでした");
      },
      discardPending: (pendingId) => appState.clearPendingImport(pendingId),
      onBusyChange: setImportBusy,
    },
    importDecrypting,
    ownedPendingImportId
  );

  // この画面を離れる(破棄される)と、復号済みの内容(Rust側の保留)を確認する人が居なくなるため、この画面が
  // 所有する保留を破棄する(破棄しない場合の理由はimport-confirm-handlers.ts)。復号している最中に離れた場合は、
  // 結果が届いた時に、isStillOpenがfalseになって、その結果の保留が破棄される。
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      importConfirmHandlers.onLeave();
    };
  }, []);

  // ウィンドウがトレイへ格納されたとき(Rust側が知らせる)。インポートのパスフレーズ入力・確認画面は、格納している間、
  // パスフレーズ・復号済みの内容を残さないよう、閉じる(画面ごとの扱いはactionOnHiddenToTray)。
  useOnHiddenToTray(() => {
    const shown = dialogRef.current;
    if (actionOnHiddenToTray(shown.kind) !== "close") return;
    // 閉じる画面の写し(dialogRef)を、再描画より先に、閉じた状態へ進める。復号の結果が、再描画の前に届いても、閉じた画面を、
    // まだ開いているとは見ない(isStillOpen)ため。
    dialogRef.current = { kind: "none" };
    switch (shown.kind) {
      case "importPassphrase":
        closeDialog();
        setPassphrase("");
        break;
      case "importKeyFile":
        closeDialog();
        importKeyFile.reset();
        break;
      case "importConfirm":
        importConfirmHandlers.onOpenChange(false);
        break;
      default:
        closeDialog();
    }
  });

  const confirmNewProfileName = async () => {
    if (profiles.some((p) => p.name === draftName)) {
      setDraftError("同じ名前のプロファイルが既に存在します");
      return;
    }
    const id = await appState.createProfile(draftName);
    closeDialog();
    navigate({ to: "/rules/$profileId", params: { profileId: id } });
  };

  return (
    <>
      <MainScreen
        version={version}
        profiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
        activeProfileId={activeProfileId}
        onActiveProfileIdChange={(id) => appState.setActiveProfileId(id)}
        onOpenProfileList={() => navigate({ to: "/profiles" })}
        onOpenMcpSetup={() => navigate({ to: "/mcp" })}
        onImport={async () => {
          const path = await openFileDialog({ multiple: false, filters: SMX_FILE_FILTERS });
          if (!path || Array.isArray(path)) return;
          // ファイルの選択を待つ間に別の画面が開かれていたら、置き換えない(その画面の内容や、確認待ちの
          // 復号済みの内容を、失うため)。
          if (dialogRef.current.kind !== "none") return;
          // ファイルの先頭の、平文のヘッダーから、復号の方式(パスフレーズ・鍵ファイル)を判別する。失敗の通知は、
          // appState側のtoastが行う。
          const method = await appState.detectImportMethod(path).catch(() => null);
          if (method === null) return;
          // 判別を待つ間に別の画面が開かれていたら、同じ理由で、置き換えない。
          if (dialogRef.current.kind !== "none") return;
          const session = ++importSessionCounter.current;
          const fileName = path.split(/[\\/]/).pop() ?? path;
          if (method === "key_file") {
            importKeyFile.reset();
            setDialog({ kind: "importKeyFile", session, sourcePath: path, fileName });
            return;
          }
          setPassphrase("");
          setPassphraseError(undefined);
          setDialog({ kind: "importPassphrase", session, sourcePath: path, fileName });
        }}
        onReload={async () => {
          try {
            await appState.reloadProfiles();
          } catch {
            // 失敗の通知はappState側のtoastが行う。
          }
        }}
        onNewProfile={() => {
          setDraftName("新しいプロファイル");
          setDraftError(undefined);
          setDialog({ kind: "newProfile" });
        }}
        onEditProfile={() => {
          if (activeProfileId) {
            navigate({ to: "/rules/$profileId", params: { profileId: activeProfileId } });
          }
        }}
        inputText={appState.inputText}
        onInputTextChange={appState.setInputText}
        onLoadFromFile={async () => {
          const path = await openFileDialog({ multiple: false });
          if (!path || Array.isArray(path)) return;
          try {
            const { text, hadInvalidUtf8 } = await readTextFile(path);
            // ファイルの読み込み中に別の画面が開かれていたら、置き換えない(その画面の内容や、確認待ちの
            // 復号済みの内容を、失うため)。読み込んだ内容を使わないので、読み込んだことの通知も出さない。
            if (dialogRef.current.kind !== "none") return;
            if (hadInvalidUtf8) {
              toast.warning("ファイルの一部に不正なバイト列があったため、置き換えて読み込みました");
            }
            // 新しい読み込みは、進行中の(古い)「直接マスクして別ファイルに保存」を
            // 無効化する(同じパスの再読み込みでも内容が変わっている可能性があるため)。
            maskAndSaveGeneration.current += 1;
            setDialog({ kind: "fileImportChoice", sourcePath: path, content: text });
          } catch (error) {
            console.error("read_text_file failed", error);
            toast.error("ファイルを読み込めませんでした");
          }
        }}
        onMaskExecute={appState.runMask}
        onClear={appState.clearInputAndOutput}
        outputText={appState.outputText}
        onSaveToFile={async () => {
          const destPath = await saveFileDialog({ defaultPath: "masked.txt" });
          if (!destPath) return;
          try {
            await appState.saveOutputToFile(destPath);
            toast.success("ファイルに保存しました");
          } catch {
            // 失敗の通知はappState側のtoastが行う。
          }
        }}
        onCopyToClipboard={async () => {
          try {
            await appState.copyOutputToClipboard();
            toast.success("クリップボードにコピーしました");
          } catch {
            // 失敗の通知はappState側のtoastが行う。
          }
        }}
        statusText={appState.statusText}
      />

      <ProfileNameDialog
        open={dialog.kind === "newProfile"}
        onOpenChange={(open) => !open && closeDialog()}
        name={draftName}
        onNameChange={(name) => {
          setDraftName(name);
          setDraftError(undefined);
        }}
        errorMessage={draftError}
        onConfirm={() => confirmNewProfileName()}
      />

      <FileImportChoiceDialog
        open={dialog.kind === "fileImportChoice"}
        onOpenChange={(open) => {
          if (open) return;
          // 進行中の(古い)「直接マスクして別ファイルに保存」が、閉じた後に
          // 無言で確認ダイアログを開き直すことがないよう無効化する。
          maskAndSaveGeneration.current += 1;
          closeDialog();
        }}
        filePath={dialog.kind === "fileImportChoice" ? dialog.sourcePath : ""}
        onLoadIntoInput={() => {
          if (dialog.kind !== "fileImportChoice") return;
          const { content } = dialog;
          // このダイアログのもう一方のボタン(直接マスクして別ファイルに保存)が
          // 進行中の場合、そちらを無効化する(setDialogを介さずこの分岐へ抜けるため
          // onOpenChangeのガードを経由しない。これが無いと、保留中のマスク結果が
          // この後開く上書き確認/マッチ件数確認ダイアログを無言で置き換えてしまう)。
          maskAndSaveGeneration.current += 1;
          if (appState.inputText.trim().length > 0) {
            setDialog({ kind: "overwriteConfirm", content });
          } else {
            appState.setInputText(content);
            closeDialog();
          }
        }}
        onMaskAndSaveAs={async () => {
          if (dialog.kind !== "fileImportChoice") return;
          const { sourcePath, content } = dialog;
          const activeProfile = profiles.find((p) => p.id === activeProfileId);
          if (!activeProfile) return;
          // このスナップショット以降に新しい読み込み・キャンセル・別のマスク実行が
          // 起きていないかを、値の一致(sourcePath等)ではなく「これが最新の呼び出しか」
          // で判定する(profiles.tsxのcopyGenerationと同じ方針。同じパスを読み込み
          // 直した場合、値だけの比較では内容が変わっていても古い結果を通してしまう)。
          const generation = ++maskAndSaveGeneration.current;
          try {
            const { rules } = await appState.getProfileDetail(activeProfile.id);
            const { text: maskedText, matchCounts } = await maskText(
              activeProfile.id,
              activeProfile.name,
              rules,
              content
            );
            if (maskAndSaveGeneration.current !== generation) return;
            const rows: MatchCountRow[] = rules
              .filter((r) => r.enabled)
              .map((rule) => ({
                ruleName: rule.name,
                matchCount: matchCounts.find((m) => m.ruleName === rule.name)?.count ?? 0,
              }));
            setDialog({ kind: "matchCountConfirm", rows, noEnabledRules: hasNoEnabledRules(rules), maskedText, sourcePath });
          } catch (error) {
            if (maskAndSaveGeneration.current !== generation) return;
            // 失敗時は確認ダイアログを開かない(成功したように見せない)。
            console.error("mask_text failed", error);
            toast.error("マスク実行に失敗しました");
          }
        }}
      />

      <ConfirmDialog
        open={dialog.kind === "overwriteConfirm"}
        onOpenChange={(open) => !open && closeDialog()}
        title="上書き確認"
        description="入力テキスト欄に既に入力されている内容は上書きされます。よろしいですか?"
        onConfirm={() => {
          if (dialog.kind !== "overwriteConfirm") return;
          appState.setInputText(dialog.content);
          closeDialog();
        }}
      />

      <MatchCountConfirmDialog
        open={dialog.kind === "matchCountConfirm"}
        onOpenChange={(open) => !open && closeDialog()}
        rows={dialog.kind === "matchCountConfirm" ? dialog.rows : []}
        noEnabledRules={dialog.kind === "matchCountConfirm" && dialog.noEnabledRules}
        onConfirm={async () => {
          if (dialog.kind !== "matchCountConfirm") return;
          const { maskedText, sourcePath } = dialog;
          const destPath = await saveFileDialog({ defaultPath: deriveMaskedFileName(sourcePath) });
          if (!destPath) return;
          try {
            await writeTextFile(destPath, maskedText);
            toast.success("マスク結果をファイルに保存しました");
            closeDialog();
          } catch (error) {
            // write_text_fileの失敗はRust側が既に安全な具体的文言を返す
            // (例:「アプリのデータフォルダには保存できません」)ため、固定文言に
            // 置き換えずそのまま表示する(app-state.tsxのreportFileErrorAndRethrowと同じ理由)。
            const message = typeof error === "string" ? error : "ファイルへの保存に失敗しました";
            console.error(message, error);
            toast.error(message);
          }
        }}
      />

      <ImportPassphraseDialog
        open={dialog.kind === "importPassphrase"}
        onOpenChange={(open) => {
          if (open) return;
          closeDialog();
          setPassphrase("");
        }}
        fileName={dialog.kind === "importPassphrase" ? dialog.fileName : ""}
        passphrase={passphrase}
        onPassphraseChange={(value) => {
          setPassphrase(value);
          setPassphraseError(undefined);
        }}
        errorMessage={passphraseError}
        onConfirm={importPassphraseHandlers.onConfirm}
        busy={importBusy}
      />

      <ImportKeyFileDialog
        open={dialog.kind === "importKeyFile"}
        onOpenChange={(open) => {
          if (open) return;
          closeDialog();
          importKeyFile.reset();
        }}
        fileName={dialog.kind === "importKeyFile" ? dialog.fileName : ""}
        keyFileName={importKeyFile.keyFilePath === null ? null : keyFileNameOf(importKeyFile.keyFilePath)}
        dragActive={importKeyFile.dragActive}
        onSelectKeyFile={importKeyFile.selectKeyFile}
        errorMessage={importKeyFile.error}
        onConfirm={importKeyFileHandlers.onConfirm}
        busy={importBusy}
      />

      <ImportConfirmDialog
        open={dialog.kind === "importConfirm"}
        onOpenChange={importConfirmHandlers.onOpenChange}
        rows={dialog.kind === "importConfirm" ? dialog.rows : []}
        passphraseTrimmed={dialog.kind === "importConfirm" ? dialog.passphraseTrimmed : false}
        onConfirm={importConfirmHandlers.onConfirm}
      />
    </>
  );
}
