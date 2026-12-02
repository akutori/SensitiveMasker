//! 「MCP連携」画面が使う、`masker-mcp`/`masker`の場所と、実行環境の情報。
//! 登録の実行(外部コマンドの起動・他アプリの設定ファイルの書き換え)は行わない。画面が、ここで得た絶対パスを
//! 登録コマンドの文字列に組み立て、利用者がコピーして自分で実行する。

use std::path::Path;

use serde::Serialize;

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct McpSetupInfo {
    /// GUIの実行ファイルと同じ場所にある`masker-mcp`の絶対パス。無ければ`None`。
    masker_mcp_path: Option<String>,
    /// GUIの実行ファイルと同じ場所にある`masker`の絶対パス。`masker-mcp`は、同じ場所→PATHの順で`masker`を探すため、
    /// 無くても、PATHにあれば動く。
    masker_path: Option<String>,
    /// `"windows"` / `"macos"` / `"linux"`。登録コマンドの引用符の規則を選ぶために使う。
    os: &'static str,
    /// 実行ファイルの場所が起動のたびに変わる(AppImage)場合はtrue。この場所を登録しても、次回の起動で無効になる。
    ephemeral_location: bool,
}

/// `dir`直下の`base`(Windowsでは`base.exe`)の絶対パス。ファイルとして存在しなければ`None`。
/// UTF-8で表せない場所は、登録コマンドの文字列へ安全に埋め込めないため、見つからないものとして扱う。
fn locate_in(dir: &Path, base: &str) -> Option<String> {
    let file_name = if cfg!(windows) { format!("{base}.exe") } else { base.to_string() };
    let path = dir.join(file_name);
    if !path.is_file() {
        return None;
    }
    path.to_str().map(str::to_string)
}

fn build_info(exe_dir: Option<&Path>, appimage: bool) -> McpSetupInfo {
    McpSetupInfo {
        masker_mcp_path: exe_dir.and_then(|dir| locate_in(dir, "masker-mcp")),
        masker_path: exe_dir.and_then(|dir| locate_in(dir, "masker")),
        os: std::env::consts::OS,
        ephemeral_location: appimage,
    }
}

fn info_for_current_process() -> McpSetupInfo {
    let exe = std::env::current_exe().ok();
    let appimage = std::env::var_os("APPIMAGE").is_some();
    build_info(exe.as_deref().and_then(Path::parent), appimage)
}

// ファイルの有無を調べるだけで軽いが、ネットワークドライブ上のインストール等で待たされてもUIスレッドを
// 塞がないよう、masking.rsのmask_textと同じ理由で非同期コマンドにする。
#[tauri::command]
pub async fn get_mcp_setup_info() -> McpSetupInfo {
    info_for_current_process()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bin_name(base: &str) -> String {
        if cfg!(windows) { format!("{base}.exe") } else { base.to_string() }
    }

    #[test]
    fn finds_both_binaries_next_to_the_executable() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(bin_name("masker-mcp")), b"").unwrap();
        std::fs::write(dir.path().join(bin_name("masker")), b"").unwrap();

        let info = build_info(Some(dir.path()), false);

        assert_eq!(info.masker_mcp_path, dir.path().join(bin_name("masker-mcp")).to_str().map(str::to_string));
        assert_eq!(info.masker_path, dir.path().join(bin_name("masker")).to_str().map(str::to_string));
    }

    #[test]
    fn reports_none_when_the_binaries_are_missing() {
        let dir = tempfile::tempdir().unwrap();

        let info = build_info(Some(dir.path()), false);

        assert_eq!(info.masker_mcp_path, None);
        assert_eq!(info.masker_path, None);
    }

    #[test]
    fn masker_mcp_and_masker_are_located_independently() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(bin_name("masker-mcp")), b"").unwrap();

        let info = build_info(Some(dir.path()), false);

        assert!(info.masker_mcp_path.is_some());
        assert_eq!(info.masker_path, None, "maskerが無いことを、masker-mcpの有無に引きずられず報告するはず");
    }

    // 同名のディレクトリはバイナリではない。登録コマンドへ埋め込むと、起動できないパスを案内してしまう。
    #[test]
    fn a_directory_with_the_binary_name_is_not_a_binary() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join(bin_name("masker-mcp"))).unwrap();

        assert_eq!(build_info(Some(dir.path()), false).masker_mcp_path, None);
    }

    #[test]
    fn reports_none_when_the_executable_directory_is_unknown() {
        let info = build_info(None, false);

        assert_eq!(info.masker_mcp_path, None);
        assert_eq!(info.masker_path, None);
    }

    #[test]
    fn passes_the_appimage_flag_through() {
        let dir = tempfile::tempdir().unwrap();

        assert!(build_info(Some(dir.path()), true).ephemeral_location);
        assert!(!build_info(Some(dir.path()), false).ephemeral_location);
    }

    #[test]
    fn os_is_one_of_the_values_the_frontend_understands() {
        assert!(["windows", "macos", "linux"].contains(&build_info(None, false).os));
    }

    // フロントエンド(src/lib/mcp-setup-ipc.ts)が読むキー名。変えると、画面が値を受け取れない。
    #[test]
    fn serializes_with_the_key_names_the_frontend_reads() {
        let value = serde_json::to_value(build_info(None, true)).unwrap();
        let mut keys: Vec<_> = value.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["ephemeral_location", "masker_mcp_path", "masker_path", "os"]);
    }
}
