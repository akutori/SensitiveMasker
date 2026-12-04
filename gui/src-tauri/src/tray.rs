use tauri::{
    menu::{CheckMenuItemBuilder, Menu, MenuBuilder, MenuEvent, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_notification::NotificationExt as _;

use crate::profiles::{with_store, ProfileStoreState};

pub(crate) const MAIN_WINDOW_LABEL: &str = "main";
/// メインウィンドウをトレイへ格納したことを、画面(WebView)へ知らせるイベント。フロントエンドの
/// `onMainWindowHiddenToTray`(src/lib/profile-ipc.ts)と同じ名前にする。
const MAIN_WINDOW_HIDDEN_EVENT: &str = "main-window-hidden-to-tray";
/// 「MCP連携」画面を開くことを、画面(WebView)へ知らせるイベント。フロントエンドの
/// `onOpenMcpSetup`(src/lib/mcp-setup-ipc.ts)と同じ名前にする。
const OPEN_MCP_SETUP_EVENT: &str = "open-mcp-setup";
const TRAY_ID: &str = "main-tray";
const OPEN_ID: &str = "open";
const OPEN_MCP_SETUP_ID: &str = "open_mcp_setup";
const QUIT_ID: &str = "quit";
const MASK_CLIPBOARD_ID: &str = "mask_clipboard";
const TOGGLE_AUTOSTART_ID: &str = "toggle_autostart";
const TOGGLE_ALLOW_MULTIPLE_INSTANCES_ID: &str = "toggle_allow_multiple_instances";
const PROFILE_MENU_ID_PREFIX: &str = "profile:";

/// トレイアイコン+メニューを構築する(モックアップ「9_常駐トレイメニュー」の
/// 「開く」「終了」に加え、クリップボードからの直接マスク・プロファイル切り替え・
/// 自動起動を追加)。プロファイル一覧・アクティブ状態・自動起動の有効状態は
/// アプリ起動時点では確定していない(ストアはフロントエンド起動後に開かれる)ため、
/// 実際のメニュー内容は`refresh_menu`が担い、ここでは器(TrayIcon)を作るだけ。
pub fn setup<R: Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    let menu = build_menu(app.handle())?;

    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        // 右クリックでのメニュー表示はOS標準のまま。左クリックは自前でウィンドウ復帰に
        // 割り当てる(モックアップの「Windows/macOSは左クリックで復帰」に合わせるため)。
        .show_menu_on_left_click(false)
        .on_menu_event(handle_menu_event)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } =
                event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }

    tray.build(app)?;
    Ok(())
}

/// プロファイル一覧・アクティブプロファイル・自動起動の有効状態が変わりうる操作
/// (ストアを開く/初期化する、プロファイルの作成・更新・削除・切り替え、自動起動の
/// トグル)の後に呼び、トレイメニュー全体を最新の状態で作り直す。Tauriのトレイ
/// メニューはネイティブに構築された静的な構造であり、開かれる直前に内容を問い合わせる
/// フックが無いため、状態が変わるたびにメニュー全体を再構築して`set_menu`で
/// 差し替える方式を取る。メニュー再構築自体の失敗はUI同期の失敗に留まり、呼び出し元の
/// 本来の操作(プロファイル作成等)を失敗させるべきではないため、エラーは握りつぶす。
pub fn refresh_menu<R: Runtime>(app: &AppHandle<R>) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    let Ok(menu) = build_menu(app) else { return };
    let _ = tray.set_menu(Some(menu));
}

/// プロファイル一覧からアクティブなものを1件探す(高々1件という前提はDB側の
/// `upsert_active_profile_name`が保証する)。`build_menu`(チェック付与・有効/無効判定)と
/// `mask_clipboard`(対象プロファイルの決定)の両方で同じ判定を使うための共有ロジック。
fn find_active_profile(profiles: &[profile_store::ProfileSummary]) -> Option<&profile_store::ProfileSummary> {
    profiles.iter().find(|p| p.is_active)
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let profiles_state = app.state::<ProfileStoreState>();
    // 未初期化(セットアップ未完了)の間はlist_profilesがErrになる。トレイの起動時点
    // (フロントエンドがストアを開く前)は常にこの状態を通るため、エラーではなく
    // 「プロファイル無し」として扱う。
    let (profiles, has_active_profile) = with_store(&profiles_state, |store| store.list_profiles())
        .map(|profiles| {
            let has_active = find_active_profile(&profiles).is_some();
            (profiles, has_active)
        })
        .unwrap_or_default();

    let profile_submenu = SubmenuBuilder::new(app, "プロファイル切り替え").enabled(!profiles.is_empty());
    let profile_items: Vec<_> = profiles
        .iter()
        .map(|p| {
            CheckMenuItemBuilder::with_id(format!("{PROFILE_MENU_ID_PREFIX}{}", p.name), &p.name)
                .checked(p.is_active)
                .build(app)
        })
        .collect::<tauri::Result<_>>()?;
    let profile_submenu =
        profile_items.iter().fold(profile_submenu, |submenu, item| submenu.item(item)).build()?;

    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart_item = CheckMenuItemBuilder::with_id(TOGGLE_AUTOSTART_ID, "自動起動")
        .checked(autostart_enabled)
        .build(app)?;

    // 未解決(OSデータディレクトリを特定できない)場合もfalse(単一起動)扱いにする。
    // instance_settings::InstanceSettingsPath::allow_multiple_instancesと同じfail-safe defaults。
    let allow_multiple_instances = crate::instance_settings::InstanceSettingsPath::resolve()
        .map(|settings| settings.allow_multiple_instances())
        .unwrap_or(false);
    let allow_multiple_instances_item =
        CheckMenuItemBuilder::with_id(TOGGLE_ALLOW_MULTIPLE_INSTANCES_ID, "複数起動を許可")
            .checked(allow_multiple_instances)
            .build(app)?;

    MenuBuilder::new(app)
        .text(OPEN_ID, "開く")
        .text(MASK_CLIPBOARD_ID, "クリップボードをマスク")
        .item(&profile_submenu)
        .text(OPEN_MCP_SETUP_ID, "MCP連携")
        .item(&autostart_item)
        .item(&allow_multiple_instances_item)
        .separator()
        .text(QUIT_ID, "終了")
        .build()
        .map(|menu| {
            // メニュー全体のenabledは無いため、依存する項目のみ個別に無効化する。
            let _ = menu
                .get(MASK_CLIPBOARD_ID)
                .and_then(|item| item.as_menuitem().cloned())
                .map(|item| item.set_enabled(has_active_profile));
            menu
        })
}

fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let id = event.id().as_ref();
    if let Some(name) = id.strip_prefix(PROFILE_MENU_ID_PREFIX) {
        switch_active_profile(app, name);
        return;
    }
    match id {
        OPEN_ID => show_main_window(app),
        OPEN_MCP_SETUP_ID => open_mcp_setup(app),
        QUIT_ID => {
            // JS側のクリップボード自動クリアタイマーはプロセス終了と共に消えるため、
            // コピー直後に終了されると保留中のクリアが実行されないままパスフレーズが
            // 残り続ける。終了前に一度だけ、追跡している値のクリアを試みる。
            crate::clipboard::clear_pending_on_exit(app, &app.state::<crate::clipboard::ClipboardState>());
            app.exit(0);
        }
        MASK_CLIPBOARD_ID => mask_clipboard(app),
        TOGGLE_AUTOSTART_ID => toggle_autostart(app),
        TOGGLE_ALLOW_MULTIPLE_INSTANCES_ID => toggle_allow_multiple_instances(app),
        _ => {}
    }
}

fn switch_active_profile<R: Runtime>(app: &AppHandle<R>, name: &str) {
    let profiles_state = app.state::<ProfileStoreState>();
    match with_store(&profiles_state, |store| store.set_active_profile(name)) {
        Ok(()) => {
            let _ = app.emit("profiles-changed", ());
        }
        // ストア未初期化・対象プロファイルが既に削除済み等。mask_clipboard/toggle_autostart
        // と同様、無反応に見えないようエラーを通知する。
        Err(_) => notify_error(app, "プロファイルを切り替えられませんでした"),
    }
    // 失敗時もメニューを最新の状態に作り直す。チェックが付いたままにしないため。
    refresh_menu(app);
}

fn toggle_autostart<R: Runtime>(app: &AppHandle<R>) {
    let autolaunch = app.autolaunch();
    let currently_enabled = autolaunch.is_enabled().unwrap_or(false);
    let result = if currently_enabled { autolaunch.disable() } else { autolaunch.enable() };
    if result.is_err() {
        notify_error(app, "自動起動の設定を変更できませんでした");
    }
    refresh_menu(app);
}

/// 「複数起動を許可」をトグルする。single-instanceプラグインの登録可否は起動時(lib.rs::run)に
/// 一度だけ決まり実行中には変えられないため、自動起動と異なりこのプロセスの挙動には即反映されない
/// (次回起動から反映)。誤解を防ぐため、その旨を通知する。オフにする方向は、既に起動中の他の
/// プロセス(オンだった間に起動されたもの)までは統合しないため、その旨も併せて示す。
fn toggle_allow_multiple_instances<R: Runtime>(app: &AppHandle<R>) {
    let Some(settings) = crate::instance_settings::InstanceSettingsPath::resolve() else {
        notify(app, "設定を保存する場所を特定できませんでした");
        return;
    };
    match toggle_allow_multiple_instances_setting(&settings) {
        Ok(true) => notify(app, "「複数起動を許可」をオンにしました。次回起動から反映されます。"),
        Ok(false) => notify(
            app,
            "「複数起動を許可」をオフにしました。次回起動から単一起動になります。既に起動中の他のプロセスは終了しません(個別に終了してください)。",
        ),
        Err(_) => notify_error(app, "設定を変更できませんでした"),
    }
    refresh_menu(app);
}

/// 現在の設定を読んで反転させ、保存する(パスを引数で受け取り、実OSのデータディレクトリに
/// 依存せずテストできるようにする)。戻り値は反転後の新しい値(呼び出し側が、オンにしたのか
/// オフにしたのかで通知文言を出し分けるため)。
fn toggle_allow_multiple_instances_setting(
    settings: &crate::instance_settings::InstanceSettingsPath,
) -> std::io::Result<bool> {
    let new_value = !settings.allow_multiple_instances();
    settings.set_allow_multiple_instances(new_value)?;
    Ok(new_value)
}

/// アクティブプロファイルでクリップボードの内容をマスクし、結果をクリップボードへ
/// 書き戻す。パスフレーズ等の秘匿情報とは異なり、マスク済みテキストは外部LLMへ
/// 貼り付けることが目的の通常の出力のため、`clipboard::ClipboardState`による
/// 自動クリア対象にはしない(そのまま普通にクリップボードへ残す)。
fn mask_clipboard<R: Runtime>(app: &AppHandle<R>) {
    let profiles_state = app.state::<ProfileStoreState>();
    let active = with_store(&profiles_state, |store| {
        let profiles = store.list_profiles()?;
        let Some(summary) = find_active_profile(&profiles) else {
            return Ok(None);
        };
        let profile = store.get_profile(&summary.name)?;
        Ok(Some((summary.id, profile)))
    });

    let (profile_id, profile) = match active {
        Ok(Some(pair)) => pair,
        Ok(None) => {
            notify_error(app, "アクティブなプロファイルが設定されていません");
            return;
        }
        Err(_) => {
            notify_error(app, "プロファイルを読み込めませんでした");
            return;
        }
    };

    let Ok(text) = app.clipboard().read_text() else {
        notify_error(app, "クリップボードからテキストを読み取れませんでした");
        return;
    };

    let masking_state = app.state::<crate::masking::MaskingState>();
    let masked = crate::masking::mask_text_for_tray(&masking_state, profile_id.to_string(), &profile, &text);

    let clipboard_state = app.state::<crate::clipboard::ClipboardState>();
    if crate::clipboard::write_untracked(app, &clipboard_state, &masked).is_err() {
        notify_error(app, "マスク結果をクリップボードへ書き込めませんでした");
        return;
    }
    if let Some(message) = clipboard_mask_warning(&profile) {
        notify(app, message);
    }
}

/// 有効なルールが1件もない(ルールが無い、または全て無効)プロファイルでは、クリップボードの内容は、マスクされずに、そのまま書き戻される。
/// 外部のLLMへ貼り付けるための操作で、マスク済みと誤解されないよう、その旨の通知の文章を返す(有効なルールがあれば、`None`)。
fn clipboard_mask_warning(profile: &masking_core::RuleProfile) -> Option<&'static str> {
    (!profile.has_enabled_rules()).then_some(
        "有効なルールが1件もないため、クリップボードの内容は、マスクされずに、そのまま書き戻しました。外部に貼らずに、ルールを追加・有効にしてから、もう一度マスクしてください。",
    )
}

fn notify_error<R: Runtime>(app: &AppHandle<R>, message: &str) {
    notify(app, message);
}

/// エラーに限らない一般の通知(「複数起動を許可」トグル時の反映タイミングの案内等)。
fn notify<R: Runtime>(app: &AppHandle<R>, message: &str) {
    let _ = app.notification().builder().title("SensitiveMasker").body(message).show();
}

/// メインウィンドウを前面に出し、「MCP連携」画面を開くよう、画面へ知らせる(画面の遷移は、フロントエンドが行う)。
fn open_mcp_setup<R: Runtime>(app: &AppHandle<R>) {
    show_main_window(app);
    let _ = app.emit_to(MAIN_WINDOW_LABEL, OPEN_MCP_SETUP_EVENT, ());
}

/// lib.rs::runがsingle-instanceプラグインのコールバック(2つ目のプロセス起動を検知した時)からも呼ぶ。
pub(crate) fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return;
    };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// メイン画面の「閉じる」(Xボタン)ではアプリを終了せずトレイに格納する。
/// 実際の終了はトレイメニューの「終了」からのみ行う。
/// on_window_eventはBuilder全体に登録され全ウィンドウへ適用されるため、
/// メインウィンドウ以外(復帰手段を持たない)を誤って隠さないようlabelで絞る。
pub fn handle_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        on_main_window_close_requested(window, || api.prevent_close());
    }
}

/// メインウィンドウの「閉じる要求」: 閉じずに、トレイへ格納する。閉じるのを止める操作(CloseRequestApiは、テストで作れない)は、
/// 引数で受け取る。
pub(crate) fn on_main_window_close_requested<R: Runtime>(window: &tauri::Window<R>, prevent_close: impl FnOnce()) {
    prevent_close();
    hide_to_tray(window);
}

/// メインウィンドウをトレイへ格納する。WebViewは動き続けるため、格納している間、復号済みの内容(Rust側の保留)と、
/// パスフレーズなどを持つ画面が残り続けないよう、保留を全て破棄し、画面へ知らせる(画面側が、それらを持つ画面を
/// 閉じる。扱いはフロントエンドのactionOnHiddenToTray)。
fn hide_to_tray<R: Runtime>(window: &tauri::Window<R>) {
    let app = window.app_handle();
    crate::export_import::discard_pending_imports_on_hide(&app.state::<crate::export_import::PendingImportState>());
    let _ = window.hide();
    let _ = app.emit_to(MAIN_WINDOW_LABEL, MAIN_WINDOW_HIDDEN_EVENT, ());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn summary(name: &str, is_active: bool) -> profile_store::ProfileSummary {
        profile_store::ProfileSummary {
            id: 1,
            name: name.to_string(),
            rule_count: 0,
            enabled_rule_count: 0,
            is_favorite: false,
            is_active,
            updated_at: String::new(),
            tags: Vec::new(),
        }
    }

    // hide自体は、MockRuntimeでは何もしない(可視かどうかも、常にtrue)ため、ウィンドウが実際に隠れることは、
    // E2E(gui/e2e/export-import.spec.ts)で確かめる。ここでは、画面へ知らせるイベントが、メインウィンドウ宛てに
    // 発行されることを、メインウィンドウで受けて確かめる(他のウィンドウ宛てなら、届かない)。
    #[test]
    fn hiding_to_the_tray_notifies_the_main_window() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tauri::Listener;

        let app = tauri::test::mock_builder()
            .manage(crate::export_import::PendingImportState::default())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("MockRuntimeのアプリを組み立てられるはず");
        let webview = tauri::WebviewWindowBuilder::new(&app, MAIN_WINDOW_LABEL, Default::default())
            .build()
            .expect("MockRuntimeのウィンドウを作れるはず");
        let window = webview.as_ref().window();
        let notified = Arc::new(AtomicUsize::new(0));
        let seen = notified.clone();
        webview.listen(MAIN_WINDOW_HIDDEN_EVENT, move |_| {
            seen.fetch_add(1, Ordering::SeqCst);
        });

        hide_to_tray(&window);

        assert_eq!(notified.load(Ordering::SeqCst), 1, "格納したことが、ちょうど1回、知らされるはず");
    }

    // 画面の遷移は、フロントエンドが行う。Rust側は、メインウィンドウ宛てに、ちょうど1回、知らせる(他のウィンドウ宛てなら、届かない)。
    #[test]
    fn opening_the_mcp_setup_notifies_the_main_window() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tauri::Listener;

        let app = tauri::test::mock_builder()
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("MockRuntimeのアプリを組み立てられるはず");
        let webview = tauri::WebviewWindowBuilder::new(&app, MAIN_WINDOW_LABEL, Default::default())
            .build()
            .expect("MockRuntimeのウィンドウを作れるはず");
        let notified = Arc::new(AtomicUsize::new(0));
        let seen = notified.clone();
        webview.listen(OPEN_MCP_SETUP_EVENT, move |_| {
            seen.fetch_add(1, Ordering::SeqCst);
        });

        open_mcp_setup(app.handle());

        assert_eq!(notified.load(Ordering::SeqCst), 1);
    }

    // イベント名は、フロントエンド(src/lib/mcp-setup-ipc.tsのonOpenMcpSetup。その名前は、mcp-setup-ipc.test.tsが固定する)と
    // 同じ文字列でなければ、トレイからの操作が画面へ届かない。
    #[test]
    fn the_open_mcp_setup_event_name_is_the_one_the_frontend_listens_to() {
        assert_eq!(OPEN_MCP_SETUP_EVENT, "open-mcp-setup");
    }

    // イベント名は、フロントエンド(src/lib/profile-ipc.tsのonMainWindowHiddenToTray。その名前は、profile-ipc.test.tsが固定する)と
    // 同じ文字列でなければ、格納の通知が画面へ届かない。
    #[test]
    fn the_hidden_event_name_is_the_one_the_frontend_listens_to() {
        assert_eq!(MAIN_WINDOW_HIDDEN_EVENT, "main-window-hidden-to-tray");
    }

    #[test]
    fn find_active_profile_returns_none_for_an_empty_list() {
        assert!(find_active_profile(&[]).is_none());
    }

    #[test]
    fn find_active_profile_returns_none_when_no_profile_is_active() {
        let profiles = vec![summary("a", false), summary("b", false)];
        assert!(find_active_profile(&profiles).is_none());
    }

    #[test]
    fn find_active_profile_finds_the_one_active_profile_among_others() {
        let profiles = vec![summary("a", false), summary("b", true), summary("c", false)];
        assert_eq!(find_active_profile(&profiles).map(|p| p.name.as_str()), Some("b"));
    }

    #[test]
    fn toggling_allow_multiple_instances_flips_false_to_true() {
        let dir = tempfile::tempdir().unwrap();
        let settings = crate::instance_settings::InstanceSettingsPath::at(dir.path());

        let new_value = toggle_allow_multiple_instances_setting(&settings).expect("トグルに成功するはず");

        assert!(new_value, "戻り値は反転後の新しい値(true)のはず");
        assert!(settings.allow_multiple_instances(), "既定(false)からの1回目のトグルはtrueになるはず");
    }

    #[test]
    fn toggling_allow_multiple_instances_flips_true_back_to_false() {
        let dir = tempfile::tempdir().unwrap();
        let settings = crate::instance_settings::InstanceSettingsPath::at(dir.path());
        settings.set_allow_multiple_instances(true).unwrap();

        let new_value = toggle_allow_multiple_instances_setting(&settings).expect("トグルに成功するはず");

        assert!(!new_value, "戻り値は反転後の新しい値(false)のはず");

        assert!(!settings.allow_multiple_instances(), "trueからの2回目のトグルはfalseに戻るはず");
    }

    fn profile_with_rules(enabled: &[bool]) -> masking_core::RuleProfile {
        let rules = enabled
            .iter()
            .enumerate()
            .map(|(i, enabled)| {
                masking_core::Rule::new(
                    format!("rule{i}"),
                    masking_core::PatternType::Literal,
                    "x",
                    masking_core::Mode::Fixed,
                    Some("y".to_string()),
                    None,
                    *enabled,
                    None,
                )
                .unwrap()
            })
            .collect();
        masking_core::RuleProfile::new("p", None, rules).unwrap()
    }

    // 外部のLLMへ貼り付ける経路のため、有効なルールが1件もないとき(ルールが無い・全て無効)は、マスクされなかったことを通知する。
    #[test]
    fn the_clipboard_mask_warns_when_there_is_no_enabled_rule() {
        assert!(clipboard_mask_warning(&profile_with_rules(&[])).is_some());
        assert!(clipboard_mask_warning(&profile_with_rules(&[false, false])).is_some());
    }

    #[test]
    fn the_clipboard_mask_does_not_warn_when_a_rule_is_enabled() {
        assert!(clipboard_mask_warning(&profile_with_rules(&[false, true])).is_none());
    }
}
