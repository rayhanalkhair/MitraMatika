import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");

function components(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return components(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

const files = components(SRC).map((path) => ({
  name: relative(SRC, path).replaceAll("\\", "/"),
  source: readFileSync(path, "utf8"),
}));

// A line of text a teacher has to read is at least 14 px (`text-sm`); `text-xs` stays for badges,
// counts and navigation labels.
const SMALL_PARAGRAPH = /<(?:p|div)\s[^>]*?\btext-xs\b/;
const NOT_HELPER_TEXT = new Set([
  // The account email under the teacher's name.
  "components/shell/UserCard.tsx",
  // The question editor and the regenerate control change with the question types work.
  "features/review/ui/QuestionEditor.tsx",
  "features/review/ui/RegenerateControl.tsx",
]);

describe("small text", () => {
  it("has no tracked-uppercase eyebrow labels", () => {
    const found = files.filter(({ source }) =>
      source
        .split("\n")
        .some((line) => /\buppercase\b/.test(line) && /\btracking-wide/.test(line)),
    );
    expect(found.map((file) => file.name)).toEqual([]);
  });

  it("keeps helper text at 14 px or more", () => {
    const found = files.filter(
      ({ name, source }) => !NOT_HELPER_TEXT.has(name) && SMALL_PARAGRAPH.test(source),
    );
    expect(found.map((file) => file.name)).toEqual([]);
  });
});
