import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(import.meta.dirname, "globals.css"), "utf8");

/** The text of every block that starts with `head`, braces included. */
function blocks(head: string) {
  const found: string[] = [];
  for (let at = css.indexOf(head); at !== -1; at = css.indexOf(head, at + 1)) {
    let depth = 0;
    let end = css.indexOf("{", at);
    do {
      if (css[end] === "{") depth += 1;
      if (css[end] === "}") depth -= 1;
      end += 1;
    } while (depth > 0 && end < css.length);
    found.push(css.slice(at, end));
  }
  return found;
}

describe("motion", () => {
  it("has one set of tokens", () => {
    expect(css).toContain("--motion-fast: 150ms;");
    expect(css).toContain("--motion: 200ms;");
    expect(css).toContain("--ease-enter:");
    expect(css).toContain("--ease-leave:");
  });

  it("turns every transition off when the teacher asks for reduced motion", () => {
    const [reduced] = blocks("@media (prefers-reduced-motion: reduce)");
    expect(reduced).toContain("transition: none !important");
  });

  it("describes movement only for those who have not asked for less of it", () => {
    let rest = css;
    for (const head of [
      "@media (prefers-reduced-motion: no-preference)",
      "@media (prefers-reduced-motion: reduce)",
    ]) {
      for (const block of blocks(head)) rest = rest.replace(block, "");
    }
    expect(rest).not.toMatch(/transition(-[a-z]+)?:/);
    expect(rest).not.toContain("@starting-style");
  });
});

describe("popups", () => {
  const root = path.join(import.meta.dirname, "..");
  const sources = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => [file, readFileSync(path.join(root, file), "utf8")] as const);

  it("all come and go with one of the shared motions", () => {
    const still = sources.flatMap(([file, source]) =>
      source
        .split(/(?=<\w+\.(?:Popup|Backdrop|Root)\b|<dialog\s)/)
        .filter((part) =>
          /^<(?:\w+\.(?:Popup|Backdrop)\b|Toast\.Root\b|dialog\s)/.test(part),
        )
        .filter(
          (part) =>
            !/motion-(?:fade|pop|dialog|toast|native)|popupClass/.test(
              part.slice(0, 900),
            ),
        )
        .map((part) => `${file}: ${part.split("\n")[0]}`),
    );
    expect(still).toEqual([]);
  });

  it("spin only for those who have not asked for less motion", () => {
    const bare = sources.filter(([, source]) =>
      /(?<!motion-safe:)animate-spin/.test(source),
    );
    expect(bare.map(([file]) => file)).toEqual([]);
  });
});
