import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDefaultSeed } from "@/features/curriculum";
import {
  GENERATION_SPEC_FILES,
  validateGoldenGenerationSet,
  validateGoldenOcrManifest,
  validateGoldenSolverSet,
} from "../schema/golden-set-schema";
import { scopeNotesByTopic } from "./run-eval";

const goldenSetDir = join(process.cwd(), "data", "golden-set");

async function readJson(dir: string, fileName: string): Promise<unknown> {
  return JSON.parse(await readFile(join(dir, fileName), "utf-8"));
}

// Looked up as the runner looks an item up: by its grade and topic key.
const known = scopeNotesByTopic(loadDefaultSeed().topics);
const resolves = (item: { grade: number; topicStableKey: string }) =>
  known.has(`${String(item.grade)}:${item.topicStableKey}`);

describe("GENERATION_SPEC_FILES", () => {
  it("lists every generation spec file of the golden set, so the eval runs them all", async () => {
    const onDisk = (await readdir(goldenSetDir)).filter((name) =>
      name.endsWith("-specs.v1.json"),
    );
    expect([...GENERATION_SPEC_FILES].sort()).toEqual(onDisk.sort());
  });
});

describe("generation-specs.v1.json", () => {
  it("is well-formed with unique ids", async () => {
    const raw = await readJson(goldenSetDir, "generation-specs.v1.json");
    const result = validateGoldenGenerationSet(raw);
    expect(result.ok, result.ok ? "" : result.errors.join("; ")).toBe(true);
  });

  it("has exactly 20 items, per P0-16's spec", async () => {
    const raw = await readJson(goldenSetDir, "generation-specs.v1.json");
    const result = validateGoldenGenerationSet(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    expect(result.value.items).toHaveLength(20);
  });

  it("every item resolves in the default curriculum seed", async () => {
    const raw = await readJson(goldenSetDir, "generation-specs.v1.json");
    const result = validateGoldenGenerationSet(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      expect(resolves(item), `unknown topic: ${item.topicStableKey}`).toBe(true);
    }
  });
});

describe("short-answer-specs.v1.json", () => {
  it("is well-formed, with isian singkat and hitungan on known topics", async () => {
    const result = validateGoldenGenerationSet(
      await readJson(goldenSetDir, "short-answer-specs.v1.json"),
    );
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      expect(item.type).toBe("short_answer");
      expect(resolves(item), item.topicStableKey).toBe(true);
    }
    expect(new Set(result.value.items.map((item) => item.variant))).toEqual(
      new Set([undefined, "hitungan"]),
    );
  });
});

describe("solver-problems.v1.json", () => {
  it("is well-formed with unique ids", async () => {
    const raw = await readJson(goldenSetDir, "solver-problems.v1.json");
    const result = validateGoldenSolverSet(raw);
    expect(result.ok, result.ok ? "" : result.errors.join("; ")).toBe(true);
  });

  it("has exactly 10 items, per P0-16's spec", async () => {
    const raw = await readJson(goldenSetDir, "solver-problems.v1.json");
    const result = validateGoldenSolverSet(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    expect(result.value.items).toHaveLength(10);
  });

  it("every item resolves in the default curriculum seed", async () => {
    const raw = await readJson(goldenSetDir, "solver-problems.v1.json");
    const result = validateGoldenSolverSet(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      expect(resolves(item), `unknown topic: ${item.topicStableKey}`).toBe(true);
    }
  });

  it("every option list contains the correctLabel exactly once", async () => {
    const raw = await readJson(goldenSetDir, "solver-problems.v1.json");
    const result = validateGoldenSolverSet(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      const matches = item.options.filter((o) => o.label === item.correctLabel);
      expect(matches, `item ${item.id}`).toHaveLength(1);
    }
  });
});

describe("ocr-pages-manifest.v1.json", () => {
  it("is well-formed with unique ids", async () => {
    const raw = await readJson(goldenSetDir, "ocr-pages-manifest.v1.json");
    const result = validateGoldenOcrManifest(raw);
    expect(result.ok, result.ok ? "" : result.errors.join("; ")).toBe(true);
  });

  it("has exactly 10 items, per P0-16's spec", async () => {
    const raw = await readJson(goldenSetDir, "ocr-pages-manifest.v1.json");
    const result = validateGoldenOcrManifest(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    expect(result.value.items).toHaveLength(10);
  });

  it("never contains real transcribed content, only ids and hashes", async () => {
    const raw = await readJson(goldenSetDir, "ocr-pages-manifest.v1.json");
    const text = JSON.stringify(raw);
    expect(text).not.toContain("expectedText_md");
  });

  it("covers all three OCR fixture kinds", async () => {
    const raw = await readJson(goldenSetDir, "ocr-pages-manifest.v1.json");
    const result = validateGoldenOcrManifest(raw);
    if (!result.ok) throw new Error(result.errors.join("; "));
    const kinds = new Set(result.value.items.map((i) => i.kind));
    expect(kinds.has("text_pdf")).toBe(true);
    expect(kinds.has("scan")).toBe(true);
    expect(kinds.has("phone_photo")).toBe(true);
  });
});

describe("complex-choice-specs.v1.json", () => {
  it("is well-formed, with every variant on known topics", async () => {
    const result = validateGoldenGenerationSet(
      await readJson(goldenSetDir, "complex-choice-specs.v1.json"),
    );
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      expect(item.type).toBe("complex_choice");
      expect(resolves(item), item.topicStableKey).toBe(true);
    }
    expect(new Set(result.value.items.map((item) => item.variant))).toEqual(
      new Set(["multi_select", "true_false", "agree"]),
    );
  });
});

describe.each([
  ["essay-specs.v1.json", "essay"],
  ["two-tier-specs.v1.json", "two_tier"],
  ["matching-specs.v1.json", "matching"],
])("%s", (file, type) => {
  it("is well-formed, on known topics", async () => {
    const result = validateGoldenGenerationSet(await readJson(goldenSetDir, file));
    if (!result.ok) throw new Error(result.errors.join("; "));
    expect(result.value.items).toHaveLength(6);
    for (const item of result.value.items) {
      expect(item.type).toBe(type);
      expect(resolves(item), item.topicStableKey).toBe(true);
    }
  });
});

describe("stimulus-set-specs.v1.json", () => {
  it("is well-formed, with sets of three on known topics", async () => {
    const result = validateGoldenGenerationSet(
      await readJson(goldenSetDir, "stimulus-set-specs.v1.json"),
    );
    if (!result.ok) throw new Error(result.errors.join("; "));
    for (const item of result.value.items) {
      expect(item.stimulusSet).toBe(true);
      expect(item.count).toBeGreaterThanOrEqual(3);
      expect(resolves(item), item.topicStableKey).toBe(true);
    }
  });
});
