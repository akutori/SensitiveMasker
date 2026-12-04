# masker-mcp ツール一覧

`masker-mcp`はstdioトランスポートのMCPサーバー。`masking-core`/`profile-store`には依存せず、対象コマンドの出力を`masker mask --stream`にパイプするだけの薄い層として実装されている(理由は[CLAUDE.md](../../CLAUDE.md#アーキテクチャ原則疎結合)を参照)。提供するツールは`run_masked_command`のみ。

## run_masked_command

指定したシェルコマンドを実行し、その標準出力を`masker mask --stream`経由でマスクしてから返す。`terraform`・`asterisk -rx`・`fs_cli`・`tail -f`等、機微情報が出力に混じりうるコマンドの実行を想定している。

| 引数 | 必須 | 内容 |
|---|---|---|
| `command` | 必須 | 実行するシェルコマンド。空文字列・改行を含む文字列は拒否される(`cmd.exe /C`が埋め込まれた改行以降を無警告で無視するため) |
| `timeout_seconds` | 省略可 | 収集を打ち切るまでの秒数(既定300秒。3600秒を超える値は3600秒に丸められる) |
| `profile` | 省略可 | 使用するプロファイル名(省略時はアクティブプロファイル) |
| `encoding` | 省略可 | 対象コマンドの出力のエンコーディング([WHATWGラベル名](https://encoding.spec.whatwg.org/#names-and-labels)、例: `shift-jis`。省略時はUTF-8) |

**警告**: `masker`が標準エラー出力へ出した警告(使うプロファイルに有効なルールが1件もなく、入力がマスクされないとき、入力のエンコーディングの変換エラーなど)は、結果の先頭に`[masker-mcp: 警告: …]`として付く(タイムアウト・出力の上限で打ち切った場合も、それまでに出た分が付く)。警告が付いても、出力は、そのまま返る。

**実行の仕組み**: `command`をOSのシェル(Unix: `sh -c`、Windows: `cmd /C`)経由で起動し、その標準出力のみをパイプで`masker mask --stream`(+`--profile`/`--encoding`)へ直接接続する。対象コマンドの標準エラー出力は対象外(マスクされず、呼び出し元にも返されない)。

**使うデータ**: `masker-mcp`が呼ぶ`masker`が読む、鍵ファイル・暗号化DB(GUI・CLIと同じ保存先。Windowsは`%USERPROFILE%\.sensitivemasker`、macOS・Linuxはアプリデータフォルダ配下)。`masker-mcp`自身は、鍵・DBを読まない。

**制限事項**:

- 出力は10MiBを超えると打ち切られる(末尾に`[masker-mcp: 出力が大きすぎるため打ち切りました]`を付与)
- タイムアウトに達すると対象コマンドとその子孫プロセスを含めて強制終了する(末尾に`[masker-mcp: タイムアウトにより打ち切りました]`を付与)
- `masker`側が異常終了した場合(プロファイル不在等)、標準エラー出力の内容を含むエラー結果を返す

## セットアップ

GUIの「MCP連携」画面(メイン画面のボタン、またはトレイメニューから開く。詳細は[docs/gui/README.md](../gui/README.md#mcp連携画面))で、Claude Code・Codex・VS Codeへの登録コマンドを、`masker-mcp`の絶対パス入りで表示・コピーできる。以下は、GUIを使わずに手動で登録する場合の手順。

MCPクライアントの設定に`masker-mcp`実行ファイルの絶対パスを登録する。`masker`実行ファイル自体は、`masker-mcp`と同じディレクトリに置くか、PATHに追加しておく必要がある(検索は`masker-mcp`自身と同じディレクトリ→PATHの順。GUIインストーラー同梱の場合は同じディレクトリに配置されるため追加の設定は不要。個別ダウンロードの場合は[README.mdのPATH追加手順](../../README.md#cliをターミナルから呼べるようにするpathへの追加)を参照)。

設定例(多くのMCPクライアントに共通する`mcpServers`形式):

```json
{
  "mcpServers": {
    "masker-mcp": {
      "command": "/absolute/path/to/masker-mcp"
    }
  }
}
```

Claude Codeの場合はCLIから登録できる。

```bash
claude mcp add masker-mcp -- /absolute/path/to/masker-mcp
```

この形は、Claude Codeの既定のスコープ(そのプロジェクトのみ)に登録される。すべてのプロジェクトで使うには、`claude mcp add --scope user masker-mcp -- /absolute/path/to/masker-mcp`と書く(GUIの「MCP連携」画面が表示するコマンドは、こちら)。

## AIエージェントに使わせる

登録しただけでは、AIエージェントが、機微情報を含みうるコマンドで、Bashでなく`run_masked_command`を選ぶとは限らない。次の指示文を、AIエージェントの指示ファイルに貼る(GUIの「MCP連携」画面にも、同じ指示文と、貼り付け先が表示される)。

```markdown
## 機微情報のマスク(SensitiveMasker)

機微情報(電話番号・パスワード・IPアドレス・認証情報など)が出力に含まれうる、ログや状態を確認するコマンドは、
Bash などのシェルを実行するツールではなく、MCPツール `run_masked_command` で実行してください。
プロファイルのルールに一致した情報は、マスクされてから返されます。ルールに無い情報は、マスクされません。

### 対象の例
- ログや設定ファイルの表示(tail・cat・journalctl など)。組み込みの読み取りツールで開かず、このツールで実行してください。
- 状態や設定を表示するコマンド(terraform plan・terraform show、asterisk -rx "core show channels"、fs_cli -x "show channels" など)

### 対象外
- ファイルの削除や変更、terraform apply など、変更を加えるコマンドは、このツールでなく、通常のツールで、利用者の許可を得て実行してください。
- ソースコードの編集・ビルド・テスト・git の操作など、通常は実データを出さないコマンドも、通常のツールで構いません。

### 使い方
- `command` に、実行するコマンドを1行で渡します(改行を含むと拒否されます。パイプも使えます)。
- `timeout_seconds` は秒です。省略すると300秒で打ち切られます。
- 出力が UTF-8 でないときは、`encoding`(例: shift-jis)を指定します。

### 注意
- 対象コマンドの標準エラー出力は、マスクされず、結果にも含まれません。エラーの内容が必要なときは、エラーを出すコマンドに `2>&1` を付けて、標準出力にまとめてください。
- 結果の先頭に「警告」が付いているときは、その出力は、マスクされていない機微情報を含みうるものとして扱ってください(「有効なルールが1件もない」という警告は、全くマスクされていないことを意味します)。
  出力の内容を、利用者への返答への引用・要約・他のツールへの入力に使わず、同じコマンドを他のツールで実行し直すこともせず、警告の文面だけを利用者に伝えて、作業を止めてください。その出力は、すでにあなたに渡されているため、ルールの確認も、利用者に依頼してください。
- このツールが無い、または使えないとき(masker の未初期化など)は、他のツールで代わりに実行せず、利用者に伝えてください。
```

貼り付け先(全プロジェクト共通を先に示す):

| AIエージェント | 全プロジェクト共通 | プロジェクトごと |
|---|---|---|
| Claude Code | `~/.claude/CLAUDE.md` | プロジェクトの`CLAUDE.md` |
| Codex | `~/.codex/AGENTS.md`(環境変数`CODEX_HOME`を設定している場合は、そのフォルダの中) | プロジェクトの`AGENTS.md` |
| VS Code | ユーザープロファイルの指示(VS Codeの設定画面から追加) | プロジェクトの`.github/copilot-instructions.md`(GitHub Copilot用) |

指示文は、AIエージェントへの依頼であり、強制ではない。AIエージェントがBashを使うことは、止められない。

## 制約

プロファイル・ルールの作成/編集/削除はできない(CLI/GUIから行う)。`masking-core`/`profile-store`に依存しない設計のため、これらの操作を追加するにはCLIのサブコマンド(`masker profile ...`)を新たにサブプロセスとして呼び出す形になる。
