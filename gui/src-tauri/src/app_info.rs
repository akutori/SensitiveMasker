//! アプリ自身のバージョン表示。版の出所は`tauri.conf.json`の`version`(`app.package_info()`)で、
//! ウィンドウのタイトルと、画面(メイン画面の見出しの横)の両方が同じ値を使う。

use tauri::{AppHandle, Manager, Runtime};

use crate::tray::MAIN_WINDOW_LABEL;

fn version_of<R: Runtime>(app: &AppHandle<R>) -> String {
    app.package_info().version.to_string()
}

fn window_title(version: &str) -> String {
    format!("SensitiveMasker v{version}")
}

/// メインウィンドウのタイトルを「SensitiveMasker v0.0.0」の形にする。
/// ウィンドウが無い(トレイだけで起動する等)場合は何もしない。
pub fn apply_window_title<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    match app.get_webview_window(MAIN_WINDOW_LABEL) {
        Some(window) => window.set_title(&window_title(&version_of(app))),
        None => Ok(()),
    }
}

#[tauri::command]
pub fn get_app_version(app: AppHandle) -> String {
    version_of(&app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn window_title_puts_the_version_after_the_app_name_with_a_v_prefix() {
        assert_eq!(window_title("1.2.3"), "SensitiveMasker v1.2.3");
    }

    #[test]
    fn version_of_returns_the_version_without_a_v_prefix() {
        let app = tauri::test::mock_app();
        let version = version_of(app.handle());
        assert_eq!(version, app.package_info().version.to_string());
        assert!(!version.starts_with('v'));
    }

    // MockRuntimeのウィンドウはタイトルを保持しないため、設定後のタイトルの値は、E2E(gui/e2e/initial-setup.spec.ts)で確かめる。
    #[test]
    fn apply_window_title_succeeds_when_the_main_window_exists() {
        let app = tauri::test::mock_app();
        tauri::WebviewWindowBuilder::new(&app, MAIN_WINDOW_LABEL, Default::default()).build().unwrap();
        assert!(apply_window_title(app.handle()).is_ok());
    }

    // GUIの表示の出所はtauri.conf.json、CLIの表示の出所はcrates/masker/Cargo.tomlのため、版の更新の漏れで2つの表示がずれないよう、
    // 両方がこのcrateの版と揃っていることを固定する。
    #[test]
    fn tauri_conf_and_cli_versions_match_the_crate_version() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["version"], env!("CARGO_PKG_VERSION"));

        let cli_manifest = include_str!("../../../crates/masker/Cargo.toml");
        let cli_version = cli_manifest
            .lines()
            .find_map(|line| line.strip_prefix("version = \""))
            .and_then(|rest| rest.strip_suffix('"'))
            .expect("crates/masker/Cargo.tomlにversionが見つからない");
        assert_eq!(cli_version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn apply_window_title_without_a_main_window_is_a_no_op() {
        let app = tauri::test::mock_app();
        assert!(apply_window_title(app.handle()).is_ok());
    }
}
