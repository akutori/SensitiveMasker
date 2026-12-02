import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 画面の文言は日本語。lang="en"のままだと、スクリーンリーダーが日本語を英語の音声で読む(WCAG 3.1.1)。
// axeは、lang属性が「有る」ことしか見ないため、値が合っていることは、ここで固定する。
describe("画面の言語の宣言(index.html)", () => {
  it("<html>のlang属性が、日本語(ja)である", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    expect(html).toMatch(/<html[^>]*\blang="ja"/);
  });
});
