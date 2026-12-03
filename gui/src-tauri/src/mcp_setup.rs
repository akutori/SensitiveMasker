//! 「MCP連携」画面が使う、`masker-mcp`/`masker`の場所と、実行環境の情報。
//! 登録の実行(外部コマンドの起動・他アプリの設定ファイルの書き換え)は行わない。画面が、ここで得た絶対パスを
//! 登録コマンドの文字列に組み立て、利用者がコピーして自分で実行する。

use std::path::{Path, PathBuf};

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
    /// VS Codeのコマンドラインツール(Windowsは`code.cmd`、macOSは`code`)の、既定のインストール先にあるものの絶対パス。
    /// 無ければ`None`(PATHの`code.cmd`・`code`に任せる)。PATHの並び順によっては、`code`がコマンドラインツールでなく本体に
    /// 解決され、`--add-mcp`が何も書き込まずに終わるため、既定のインストール先を先に当てにする。
    vscode_cli_path: Option<String>,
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

/// VS Codeのコマンドラインツールの、既定のインストール先の候補(優先順)。ユーザー単位のインストールを先にする。
/// Linuxは、パッケージがPATHの通った場所へ`code`を置くため、候補を持たない。
fn vscode_cli_candidates(os: &str, local_app_data: Option<&Path>, program_files: Option<&Path>) -> Vec<PathBuf> {
    match os {
        // 環境変数が空・相対パスのときは、GUIの作業ディレクトリ基準の相対パスになり、利用者のシェルでは別の場所を指しうるため、
        // 絶対パスのものだけを使う。
        "windows" => [local_app_data.map(|dir| dir.join("Programs")), program_files.map(Path::to_path_buf)]
            .into_iter()
            .flatten()
            .filter(|base| base.is_absolute())
            .map(|base| base.join("Microsoft VS Code").join("bin").join("code.cmd"))
            .collect(),
        "macos" => vec![PathBuf::from("/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code")],
        _ => Vec::new(),
    }
}

/// 候補のうち、ファイルとして存在する最初のものの絶対パス。UTF-8で表せない場所は、`locate_in`と同じ理由で、無いものとして扱う。
fn locate_first(candidates: &[PathBuf]) -> Option<String> {
    candidates.iter().find(|path| path.is_file()).and_then(|path| path.to_str()).map(str::to_string)
}

fn build_info(exe_dir: Option<&Path>, appimage: bool, vscode_cli_candidates: &[PathBuf]) -> McpSetupInfo {
    McpSetupInfo {
        masker_mcp_path: exe_dir.and_then(|dir| locate_in(dir, "masker-mcp")),
        masker_path: exe_dir.and_then(|dir| locate_in(dir, "masker")),
        os: std::env::consts::OS,
        ephemeral_location: appimage,
        vscode_cli_path: locate_first(vscode_cli_candidates),
    }
}

fn info_for_current_process() -> McpSetupInfo {
    let exe = std::env::current_exe().ok();
    let appimage = std::env::var_os("APPIMAGE").is_some();
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let program_files = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let candidates = vscode_cli_candidates(std::env::consts::OS, local_app_data.as_deref(), program_files.as_deref());
    build_info(exe.as_deref().and_then(Path::parent), appimage, &candidates)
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

        let info = build_info(Some(dir.path()), false, &[]);

        assert_eq!(info.masker_mcp_path, dir.path().join(bin_name("masker-mcp")).to_str().map(str::to_string));
        assert_eq!(info.masker_path, dir.path().join(bin_name("masker")).to_str().map(str::to_string));
    }

    #[test]
    fn reports_none_when_the_binaries_are_missing() {
        let dir = tempfile::tempdir().unwrap();

        let info = build_info(Some(dir.path()), false, &[]);

        assert_eq!(info.masker_mcp_path, None);
        assert_eq!(info.masker_path, None);
    }

    #[test]
    fn masker_mcp_and_masker_are_located_independently() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(bin_name("masker-mcp")), b"").unwrap();

        let info = build_info(Some(dir.path()), false, &[]);

        assert!(info.masker_mcp_path.is_some());
        assert_eq!(info.masker_path, None, "maskerが無いことを、masker-mcpの有無に引きずられず報告するはず");
    }

    // 同名のディレクトリはバイナリではない。登録コマンドへ埋め込むと、起動できないパスを案内してしまう。
    #[test]
    fn a_directory_with_the_binary_name_is_not_a_binary() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join(bin_name("masker-mcp"))).unwrap();

        assert_eq!(build_info(Some(dir.path()), false, &[]).masker_mcp_path, None);
    }

    #[test]
    fn reports_none_when_the_executable_directory_is_unknown() {
        let info = build_info(None, false, &[]);

        assert_eq!(info.masker_mcp_path, None);
        assert_eq!(info.masker_path, None);
    }

    #[test]
    fn passes_the_appimage_flag_through() {
        let dir = tempfile::tempdir().unwrap();

        assert!(build_info(Some(dir.path()), true, &[]).ephemeral_location);
        assert!(!build_info(Some(dir.path()), false, &[]).ephemeral_location);
    }

    #[test]
    fn os_is_one_of_the_values_the_frontend_understands() {
        assert!(["windows", "macos", "linux"].contains(&build_info(None, false, &[]).os));
    }

    // フロントエンド(src/lib/mcp-setup-ipc.ts)が読むキー名。変えると、画面が値を受け取れない。
    #[test]
    fn serializes_with_the_key_names_the_frontend_reads() {
        let value = serde_json::to_value(build_info(None, true, &[])).unwrap();
        let mut keys: Vec<_> = value.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["ephemeral_location", "masker_mcp_path", "masker_path", "os", "vscode_cli_path"]);
    }

    #[test]
    fn windows_candidates_are_the_user_install_then_the_system_install() {
        let local = std::env::temp_dir().join("local-app-data");
        let program_files = std::env::temp_dir().join("program-files");

        let candidates = vscode_cli_candidates("windows", Some(&local), Some(&program_files));

        let tail = Path::new("Microsoft VS Code").join("bin").join("code.cmd");
        assert_eq!(candidates, vec![local.join("Programs").join(&tail), program_files.join(&tail)]);
    }

    #[test]
    fn windows_candidates_skip_unset_environment_variables() {
        let local = std::env::temp_dir().join("local-app-data");

        assert!(vscode_cli_candidates("windows", None, None).is_empty());
        assert_eq!(vscode_cli_candidates("windows", Some(&local), None).len(), 1);
    }

    // 空・相対パスの環境変数から作った候補は、GUIの作業ディレクトリ基準で存在を調べ、相対パスのまま返してしまう。
    #[test]
    fn windows_candidates_ignore_empty_and_relative_environment_values() {
        let absolute = std::env::temp_dir().join("program-files");

        let candidates = vscode_cli_candidates("windows", Some(Path::new("")), Some(Path::new("relative")));
        assert!(candidates.is_empty());

        let candidates = vscode_cli_candidates("windows", Some(Path::new("relative")), Some(&absolute));
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].starts_with(&absolute));
    }

    #[test]
    fn macos_candidate_is_the_command_inside_the_app_bundle() {
        assert_eq!(
            vscode_cli_candidates("macos", None, None),
            vec![PathBuf::from("/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code")]
        );
    }

    #[test]
    fn linux_has_no_candidates() {
        assert!(vscode_cli_candidates("linux", Some(Path::new("LOCAL")), Some(Path::new("PROGRAMFILES"))).is_empty());
    }

    #[test]
    fn picks_the_first_existing_candidate_in_priority_order() {
        let dir = tempfile::tempdir().unwrap();
        let first = dir.path().join("first-code");
        let second = dir.path().join("second-code");
        std::fs::write(&second, b"").unwrap();

        // 先の候補が無ければ、次の候補を使う。
        assert_eq!(locate_first(&[first.clone(), second.clone()]), second.to_str().map(str::to_string));

        // 両方あれば、先の候補を使う(ユーザー単位のインストールを、システム全体より優先する)。
        std::fs::write(&first, b"").unwrap();
        assert_eq!(locate_first(&[first.clone(), second]), first.to_str().map(str::to_string));
    }

    #[test]
    fn reports_none_when_no_candidate_exists_or_is_a_directory() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("code-dir")).unwrap();

        assert_eq!(locate_first(&[dir.path().join("missing"), dir.path().join("code-dir")]), None);
        assert_eq!(locate_first(&[]), None);
    }

    #[test]
    fn build_info_carries_the_located_vscode_cli() {
        let dir = tempfile::tempdir().unwrap();
        let cli = dir.path().join("code");
        std::fs::write(&cli, b"").unwrap();

        let info = build_info(None, false, &[cli.clone()]);

        assert_eq!(info.vscode_cli_path, cli.to_str().map(str::to_string));
    }
}
