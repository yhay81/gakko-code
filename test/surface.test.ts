import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("product surface", () => {
  const worker = read("src/worker.tsx");
  const client = read("public/app.js");
  const css = read("public/styles.css");
  const migration = read("migrations/0001_telemetry.sql");
  const source = read("SOURCE.md");
  const surface = `${worker}\n${client}`;

  it("communicates through a school cabinet, code drawer, cards, and carry-out tray", () => {
    expect(worker).toContain('class="campus-cabinet"');
    expect(worker).toContain('class="school-row"');
    expect(worker).toContain('class="code-drawer"');
    expect(worker).toContain('class="code-tray"');
    expect(client).toContain('element("article", `school-card');
    expect(client).toContain('element("code", "school-code"');
    expect(css.toLowerCase()).not.toContain("gradient");
    expect(css).not.toMatch(/h1\s*\{[^}]*font-size:\s*(?:[4-9]\d|[1-9]\d{2})px/su);
  });

  it("keeps school search and filter choices in the browser", () => {
    expect(worker).toContain('app.post("/api/telemetry"');
    expect(worker).not.toContain('app.post("/api/search"');
    expect(client).toContain('fetch("/data/index.json"');
    expect(client).toContain("fetch(`/data/${code}.json`");
    expect(client).toContain("localStorage");
    expect(client).toContain("saved.length >= 8");
    expect(client).toContain("saved.slice(0, 8)");
    expect(migration).not.toMatch(
      /prefecture_id|school_code|school_name|query|search_term|address|postal|email|phone|advertising/iu,
    );
    expect(client).not.toMatch(/history\.(?:pushState|replaceState)|location\.search\s*=/u);
  });

  it("handles direct codes and multi-target migrations without interpreting data as markup", () => {
    expect(client).toContain("code.slice(2, 4)");
    expect(client).toContain("Array.isArray(school.m)");
    expect(client).toContain("school.m.forEach");
    expect(client).toContain('emit("migration_opened")');
    expect(client).not.toContain("innerHTML");
    expect(worker).not.toContain("dangerouslySetInnerHTML");
    expect(client).toContain("textContent");
  });

  it("states source version, dimensions, terms, transformation, and provisional limits", () => {
    expect(source).toContain("令和8年5月1日時点（暫定版）");
    expect(source).toContain("60,285件");
    expect(source).toContain("55,593件");
    expect(source).toContain("4,692件");
    expect(source).toContain("文部科学省ウェブサイト利用規約");
    expect(source).toContain("加工して作成");
    expect(source).toContain("変更や誤り等がある可能性");
    expect(worker).toContain("名称・住所には変更や誤りがあり得ます");
  });

  it("contains no research copy and needs no account", () => {
    expect(surface).not.toMatch(
      /public validation|success criteria|experiment|仮説|成功条件|市場スコア|移行候補|収益性/iu,
    );
    expect(client).toContain("navigator.webdriver");
    expect(client).toContain('"x-gakko-code-qa"');
    expect(surface).not.toMatch(/better-auth|betterAuth/iu);
  });
});
