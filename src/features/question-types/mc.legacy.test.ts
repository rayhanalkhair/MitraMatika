// Versions written before the registry must keep reading: fromVersion never refuses a stored row,
// it reports what it cannot read as null.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { questionVersions } from "@/lib/db/schema";
import { FIXTURE, seedFixtures } from "@/lib/db/test-fixtures";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { questionJson } from "@/features/generation";
import { isReviewableMcBody, multipleChoiceType } from "./mc";
import type { StoredVersion } from "./types";

const { fromVersion, searchText, keyParts } = multipleChoiceType;

const STORED: StoredVersion = {
  stemMd: "Hitung $3 + 3$.",
  options: [
    { label: "A", text_md: "5" },
    { label: "B", text_md: "6" },
    { label: "C", text_md: "7" },
    { label: "D", text_md: "8" },
  ],
  answer: { display_md: "6", machine: "6", correctLabel: "B" },
  explanationMd: "Jumlahkan.",
  steps: ["Tulis.", "Jumlahkan."],
};

describe("multiple choice: stored versions", () => {
  let test: TestDatabase;

  beforeAll(async () => {
    test = await createTestDatabase();
    await seedFixtures(test.db);
  }, DB_TEST_TIMEOUT);

  afterAll(async () => {
    await test.client.close();
  });

  it("reads a seeded row with no options, answer or steps", async () => {
    const [row] = await test.db
      .select()
      .from(questionVersions)
      .where(eq(questionVersions.id, FIXTURE.version(1)));
    const body = fromVersion(row);
    expect(body).toEqual({
      type: "multiple_choice",
      stemMd: "Berapa 2 + 3?",
      options: [],
      correctLabel: null,
      answerDisplayMd: null,
      answerMachine: null,
      explanationMd: "Jawab",
      steps: [],
    });
    expect(isReviewableMcBody(body)).toBe(false);
    expect(keyParts(body, 10)).toEqual([{ answerMd: "", points: 10 }]);
    expect(searchText(row)).toEqual(["Berapa 2 + 3?", "Jawab"]);
  });

  it("reads a complete row, whatever extra columns and keys it carries", () => {
    const body = fromVersion({
      ...STORED,
      answer: { ...(STORED.answer as object), unit: "cm" },
      // Columns of the row that are not content (answer_rules, teacher_override) are ignored.
      ...{ answerRules: { unit: "cm" }, teacherOverride: { note: "ok" } },
    });
    expect(body.correctLabel).toBe("B");
    expect(body.options).toHaveLength(4);
    expect(isReviewableMcBody(body)).toBe(true);
  });

  it("reports an unreadable field without losing the others", () => {
    const body = fromVersion({
      ...STORED,
      options: [{ label: "E", text_md: "5" }],
      answer: { correctLabel: "C" },
      steps: "bukan daftar",
    });
    expect(body.options).toBeNull();
    expect(body.correctLabel).toBe("C");
    expect(body.answerDisplayMd).toBeNull();
    expect(body.answerMachine).toBeNull();
    expect(body.steps).toBeNull();
  });

  it("reads a null answer", () => {
    expect(fromVersion({ ...STORED, answer: null }).correctLabel).toBeNull();
  });

  it("refuses to review three options or a repeated label", () => {
    const options = STORED.options as { label: string; text_md: string }[];
    expect(
      isReviewableMcBody(fromVersion({ ...STORED, options: options.slice(1) })),
    ).toBe(false);
    expect(
      isReviewableMcBody(
        fromVersion({
          ...STORED,
          options: [options[0], options[0], options[2], options[3]],
        }),
      ),
    ).toBe(false);
  });

  it("reads mistake notes where a row has them, and drops an unreadable one", () => {
    const options = STORED.options as { label: string; text_md: string }[];
    const body = fromVersion({
      ...STORED,
      options: [
        { ...options[0], mistake_md: "Mengurangi satu." },
        options[1],
        { ...options[2], mistake_md: 7 },
        options[3],
      ],
    });
    expect(body.options).toEqual([
      { label: "A", textMd: "5", mistakeMd: "Mengurangi satu." },
      { label: "B", textMd: "6" },
      { label: "C", textMd: "7" },
      { label: "D", textMd: "8" },
    ]);
  });

  it("never stores a mistake note on the key", () => {
    const ai = multipleChoiceType.aiSchema.parse({
      ...questionJson(3),
      options: questionJson(3).options.map((option) => ({
        ...option,
        mistake_md: "Catatan.",
      })),
    });
    const stored = fromVersion(multipleChoiceType.toVersion(ai)).options;
    expect(stored?.map((option) => option.mistakeMd)).toEqual([
      "Catatan.",
      undefined,
      "Catatan.",
      "Catatan.",
    ]);
  });
});
