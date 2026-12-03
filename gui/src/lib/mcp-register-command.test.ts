import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buildRegisterCommand, MCP_CLIENTS, type McpClient, type McpOs } from "./mcp-register-command";

const UNIX_PATH = "/Applications/SensitiveMasker.app/Contents/MacOS/masker-mcp";
const UNIX_SPACE_PATH = "/home/dummy user/Sensitive Masker/masker-mcp";
const WINDOWS_PATH = "C:\\Users\\dummy\\AppData\\Local\\SensitiveMasker\\masker-mcp.exe";
const WINDOWS_SPACE_PATH = "C:\\Program Files\\SensitiveMasker\\masker-mcp.exe";

describe("Claude Code・Codexの登録コマンド", () => {
  it("Claude Codeは、ユーザー全体のスコープで、`--`の後に実行ファイルを渡す", () => {
    expect(buildRegisterCommand("claude-code", "linux", UNIX_PATH)).toBe(
      `claude mcp add --scope user masker-mcp -- ${UNIX_PATH}`
    );
  });

  it("Codexは、`--`の後に実行ファイルを渡す", () => {
    expect(buildRegisterCommand("codex", "macos", UNIX_PATH)).toBe(`codex mcp add masker-mcp -- ${UNIX_PATH}`);
  });

  it("macOS・Linuxで空白を含むパスは、一重引用符で囲む", () => {
    expect(buildRegisterCommand("codex", "linux", UNIX_SPACE_PATH)).toBe(
      `codex mcp add masker-mcp -- '${UNIX_SPACE_PATH}'`
    );
  });

  it("macOS・Linuxで一重引用符を含むパスは、'\\''で一重引用符を表す", () => {
    expect(buildRegisterCommand("codex", "linux", "/home/it's/masker-mcp")).toBe(
      `codex mcp add masker-mcp -- '/home/it'\\''s/masker-mcp'`
    );
  });

  it("Windowsで空白の無いパスは、引用符を付けない", () => {
    expect(buildRegisterCommand("claude-code", "windows", WINDOWS_PATH)).toBe(
      `claude mcp add --scope user masker-mcp -- ${WINDOWS_PATH}`
    );
  });

  it("Windowsで空白を含むパスは、PowerShellの一重引用符(バックスラッシュはそのまま)で囲む", () => {
    expect(buildRegisterCommand("codex", "windows", WINDOWS_SPACE_PATH)).toBe(
      `codex mcp add masker-mcp -- '${WINDOWS_SPACE_PATH}'`
    );
  });

  it("Windowsで一重引用符を含むパスは、PowerShellの規則で、一重引用符を重ねる", () => {
    expect(buildRegisterCommand("codex", "windows", "C:\\Users\\it's\\masker-mcp.exe")).toBe(
      "codex mcp add masker-mcp -- 'C:\\Users\\it''s\\masker-mcp.exe'"
    );
  });

  // PowerShellは、曲がった一重引用符も、一重引用符として扱う。そのまま囲むと、そこで文字列が終わってしまう。
  it("Windowsで曲がった一重引用符(U+2019)を含むパスは、これも重ねる", () => {
    expect(buildRegisterCommand("codex", "windows", "C:\\Users\\it\u2019s\\masker-mcp.exe")).toBe(
      "codex mcp add masker-mcp -- 'C:\\Users\\it\u2019\u2019s\\masker-mcp.exe'"
    );
  });

  it("Windowsで、カンマ・括弧・セミコロン・$を含むパスは、引用符で囲む(囲まないと、PowerShellが別の意味に解釈する)", () => {
    for (const name of ["a,b", "a(b)", "a;b", "a$b", "a&b"]) {
      const command = buildRegisterCommand("codex", "windows", `C:\\${name}\\masker-mcp.exe`);
      expect(command, name).toBe(`codex mcp add masker-mcp -- 'C:\\${name}\\masker-mcp.exe'`);
    }
  });
});

describe("VS Codeの登録コマンド", () => {
  it("macOS・Linuxは、名前とコマンドのJSONを、一重引用符で囲んで1つの引数にする", () => {
    expect(buildRegisterCommand("vscode", "macos", UNIX_PATH)).toBe(
      `code --add-mcp '{"name":"masker-mcp","command":"${UNIX_PATH}"}'`
    );
  });

  it("Windowsは、本体のCode.exeに解決されないよう、code.cmdを名指しし、JSON中のバックスラッシュを\\\\にし、二重引用符を\\\"にして、PowerShellの一重引用符で囲む", () => {
    expect(buildRegisterCommand("vscode", "windows", WINDOWS_PATH)).toBe(
      "code.cmd --add-mcp '{\\\"name\\\":\\\"masker-mcp\\\",\\\"command\\\":\\\"C:\\\\Users\\\\dummy\\\\AppData\\\\Local\\\\SensitiveMasker\\\\masker-mcp.exe\\\"}'"
    );
  });

  it("Windowsで一重引用符を含むパスは、JSONの中でも、一重引用符を重ねる", () => {
    const command = buildRegisterCommand("vscode", "windows", "C:\\Users\\it's\\masker-mcp.exe");
    expect(command).toContain("it''s");
  });
});

// 組み立てたコマンドを、実際のsh(POSIXのシェル)に評価させ、実行ファイルへ渡る引数が、元のパスと一致することを確かめる
// (文字列の見た目の比較では、引用符の誤りを見逃す)。PowerShellは、この環境で実行できないため、上の文字列の比較で固定する。
describe.skipIf(process.platform === "win32")("macOS・Linux向けのコマンドは、実際のshで、元のパスを1つの引数として渡す", () => {
  const TRICKY_PATHS = [
    UNIX_PATH,
    UNIX_SPACE_PATH,
    "/home/it's/masker-mcp",
    '/home/"quoted"/masker-mcp',
    "/home/$HOME/`id`/masker-mcp",
    "/home/a;b&c|d/masker-mcp",
    "/home/日本語 ディレクトリ/masker-mcp",
    "/home/a\\b/masker-mcp",
    "/home/(paren)/masker-mcp",
  ];

  // コマンドの先頭の実行ファイル名を、引数をNUL区切りで出力するprintfへ置き換えて、sh -cに評価させる。
  function argsPassedBySh(command: string): string[] {
    const script = command.replace(/^(claude|codex|code) /, "printf '%s\\0' ");
    const output = execFileSync("sh", ["-c", script], { encoding: "utf8" });
    return output.split("\0").slice(0, -1);
  }

  const cases: Array<[McpClient, string]> = MCP_CLIENTS.flatMap(({ value }) =>
    TRICKY_PATHS.map((path): [McpClient, string] => [value, path])
  );

  it.each(cases)("%s: %s", (client, path) => {
    const command = buildRegisterCommand(client, "linux", path);
    expect(command).not.toBeNull();
    const args = argsPassedBySh(command as string);
    if (client === "vscode") {
      expect(args[0]).toBe("--add-mcp");
      expect(args).toHaveLength(2);
      expect(JSON.parse(args[1])).toEqual({ name: "masker-mcp", command: path });
    } else {
      expect(args[args.length - 2]).toBe("--");
      expect(args[args.length - 1]).toBe(path);
    }
  });
});

describe("組み立てられないパス", () => {
  const clients: McpClient[] = MCP_CLIENTS.map((c) => c.value);
  const oses: McpOs[] = ["windows", "macos", "linux"];

  it.each(clients.flatMap((client) => oses.map((os): [McpClient, McpOs] => [client, os])))(
    "%s・%s: 空のパス・改行・制御文字を含むパスは、nullを返す",
    (client, os) => {
      expect(buildRegisterCommand(client, os, "")).toBeNull();
      expect(buildRegisterCommand(client, os, "/home/a\nb/masker-mcp")).toBeNull();
      expect(buildRegisterCommand(client, os, "/home/a\u0000b/masker-mcp")).toBeNull();
    }
  );

  it("Windowsは、二重引用符を含むパス(Windowsのパスには使えない文字)を、nullとして扱う", () => {
    expect(buildRegisterCommand("codex", "windows", 'C:\\a"b\\masker-mcp.exe')).toBeNull();
  });

  it("macOS・Linuxは、二重引用符を含むパスも、組み立てられる", () => {
    expect(buildRegisterCommand("codex", "linux", '/home/a"b/masker-mcp')).not.toBeNull();
  });
});
