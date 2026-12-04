import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGENT_INSTRUCTIONS,
  AGENT_INSTRUCTIONS_PARAMETER_NAMES,
  AGENT_INSTRUCTIONS_TOOL_NAME,
  AGENT_INSTRUCTION_TARGETS,
} from "./agent-instructions";
import { MCP_CLIENTS } from "./mcp-register-command";

// WindowsでGitの改行変換(core.autocrlf)が有効だと、ファイルの改行がCRLFになる。複数行の一致を取るため、LFにそろえて読む。
const readLf = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const MCP_DOC = readLf("../../../docs/mcp/README.md");
const SERVER_RS = readLf("../../../crates/masker-mcp/src/server.rs");

// 指示文は、masker-mcpのツール名・引数名を、そのまま書く。実装側だけが変わると、指示文が、存在しないツールや引数を指す。
describe("指示文と、masker-mcpの実装(server.rs)の一致", () => {
  it("指示文が示すツール名は、実装のツール(関数名)と一致する", () => {
    expect(AGENT_INSTRUCTIONS).toContain(`\`${AGENT_INSTRUCTIONS_TOOL_NAME}\``);
    expect(SERVER_RS).toMatch(new RegExp(`async fn ${AGENT_INSTRUCTIONS_TOOL_NAME}\\(`));
  });

  it.each(AGENT_INSTRUCTIONS_PARAMETER_NAMES)("指示文が示す引数「%s」は、実装の引数と一致する", (name) => {
    expect(AGENT_INSTRUCTIONS).toContain(`\`${name}\``);
    expect(SERVER_RS).toMatch(new RegExp(`pub ${name}: `));
  });

  it("指示文が示す「commandは1行」は、実装が改行を拒否することと一致する", () => {
    expect(AGENT_INSTRUCTIONS).toContain("1行で渡します(改行を含むと拒否されます");
    expect(SERVER_RS).toMatch(/params\.command\.contains\(\[['"]\\n['"], ['"]\\r['"]\]\)/);
  });

  it("指示文が示すタイムアウトの既定値(秒)は、実装の既定値と一致する", () => {
    const match = SERVER_RS.match(/const DEFAULT_TIMEOUT_SECONDS: u64 = (\d+);/);
    expect(match, "server.rsにDEFAULT_TIMEOUT_SECONDSが見つからない").not.toBeNull();
    expect(AGENT_INSTRUCTIONS).toContain(`省略すると${match?.[1]}秒で打ち切られます`);
  });

  it("指示文が示す「結果の先頭の警告」は、実装が先頭に付ける警告の形と一致する", () => {
    expect(AGENT_INSTRUCTIONS).toContain("結果の先頭に「警告」が付いているとき");
    expect(SERVER_RS).toContain('"[masker-mcp: 警告: {warning}]');
  });

  it("実装の引数のうち、指示文に書かない引数(profile)は、指示文に出てこない", () => {
    expect(AGENT_INSTRUCTIONS).not.toContain("`profile`");
  });
});

// GUIを使わない利用者は、docsの指示文を使う。2つが食い違うと、画面とdocsで、別の指示をAIエージェントへ与える。
describe("指示文と、docs/mcp/README.mdの一致", () => {
  it("docsに、画面と同じ指示文が、そのまま載っている", () => {
    expect(MCP_DOC).toContain(AGENT_INSTRUCTIONS);
  });
});

describe("指示文の中身", () => {
  it("先頭は、見出しで、貼り付けた先で、他の文書の見出しとして読める", () => {
    expect(AGENT_INSTRUCTIONS.startsWith("## ")).toBe(true);
  });

  it("実在しない、利用者の情報(実際のパス・IP・電話番号)を含まない", () => {
    expect(AGENT_INSTRUCTIONS).not.toMatch(/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/);
    expect(AGENT_INSTRUCTIONS).not.toMatch(/\d{2,4}-\d{2,4}-\d{3,4}/);
  });
});

describe("指示ファイルの置き場所", () => {
  it("全てのクライアントに、置き場所が1つ以上ある", () => {
    for (const { value } of MCP_CLIENTS) {
      expect(AGENT_INSTRUCTION_TARGETS[value].length, value).toBeGreaterThan(0);
    }
  });

  it("全プロジェクト共通を、プロジェクトごとより先に示す(ある場合)", () => {
    for (const { value } of MCP_CLIENTS) {
      const scopes = AGENT_INSTRUCTION_TARGETS[value].map((target) => target.scope);
      const globalIndex = scopes.indexOf("全プロジェクト共通");
      if (globalIndex >= 0) expect(globalIndex, value).toBe(0);
    }
  });
});
