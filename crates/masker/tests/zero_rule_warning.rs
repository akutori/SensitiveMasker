//! 実際の`masker`バイナリを起動し、有効なルールが1件もないプロファイルで、警告が標準エラー出力へ1回出て、入力がそのまま
//! (終了コード0で)返ることを確かめる。データフォルダは、一時フォルダ(`SENSITIVEMASKER_DATA_DIR`。debugビルド限定の迂回路)で、
//! 実際の鍵・DBには触れない。releaseビルドには、この迂回路が無く、実際の保存先を書き換えてしまうため、テストを行わない。

use std::io::Write;
use std::path::Path;
use std::process::{Command, Output, Stdio};

const DUMMY_INPUT: &str = "tel 0120-000-000";

fn masker(data_dir: &Path, args: &[&str], stdin: &str) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_masker"))
        .args(args)
        .env("SENSITIVEMASKER_DATA_DIR", data_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("maskerを起動できるはず");
    child.stdin.take().unwrap().write_all(stdin.as_bytes()).unwrap();
    child.wait_with_output().unwrap()
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// 鍵・DBを初期化した一時データフォルダと、ルールが0件の「empty」(アクティブ)・有効なルールが1件の「with_rule」を用意する。
fn prepared_data_dir() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    assert!(masker(dir.path(), &["init"], "").status.success());
    assert!(masker(dir.path(), &["profile", "create", "empty"], "").status.success());
    let rules = dir.path().join("rules.json");
    std::fs::write(
        &rules,
        r#"[{"name":"tel","pattern_type":"regex","pattern":"0120-\\d{3}-\\d{3}","mode":"fixed","fixed_value":"__TEL__","prefix":null,"enabled":true,"description":null}]"#,
    )
    .unwrap();
    let created = masker(dir.path(), &["profile", "create", "with_rule", "--from-json", rules.to_str().unwrap()], "");
    assert!(created.status.success(), "{}", text(&created.stderr));
    dir
}

#[test]
fn warns_once_and_passes_the_input_through_when_the_active_profile_has_no_rules() {
    if !cfg!(debug_assertions) {
        return;
    }
    let dir = prepared_data_dir();

    let output = masker(dir.path(), &["mask"], DUMMY_INPUT);

    assert!(output.status.success(), "終了コードは0のまま");
    assert_eq!(text(&output.stdout).trim_end(), DUMMY_INPUT, "入力は、そのまま返る");
    let stderr = text(&output.stderr);
    assert_eq!(stderr.matches("警告:").count(), 1, "{stderr}");
    assert!(stderr.contains("有効なルールが1件もない"), "{stderr}");
    assert!(!stderr.contains("empty"), "プロファイル名を含めない: {stderr}");
}

#[test]
fn warns_once_in_stream_mode_even_with_many_lines() {
    if !cfg!(debug_assertions) {
        return;
    }
    let dir = prepared_data_dir();

    let output = masker(dir.path(), &["mask", "--stream"], &format!("{DUMMY_INPUT}\n{DUMMY_INPUT}\n{DUMMY_INPUT}\n"));

    assert!(output.status.success());
    assert_eq!(text(&output.stdout).lines().count(), 3);
    assert_eq!(text(&output.stderr).matches("警告:").count(), 1, "{}", text(&output.stderr));
}

#[test]
fn warns_when_the_named_profile_has_no_rules_even_if_the_active_profile_has_rules() {
    if !cfg!(debug_assertions) {
        return;
    }
    let dir = prepared_data_dir();
    assert!(masker(dir.path(), &["profile", "use", "with_rule"], "").status.success());

    let output = masker(dir.path(), &["mask", "--profile", "empty"], DUMMY_INPUT);

    assert!(output.status.success());
    assert_eq!(text(&output.stdout).trim_end(), DUMMY_INPUT);
    assert!(text(&output.stderr).contains("警告:"), "{}", text(&output.stderr));
}

#[test]
fn does_not_warn_and_masks_when_the_profile_has_an_enabled_rule() {
    if !cfg!(debug_assertions) {
        return;
    }
    let dir = prepared_data_dir();

    let output = masker(dir.path(), &["mask", "--profile", "with_rule"], DUMMY_INPUT);

    assert!(output.status.success());
    assert_eq!(text(&output.stdout).trim_end(), "tel __TEL__");
    assert_eq!(text(&output.stderr), "", "警告は出ないはず");
}
