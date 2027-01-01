import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runAsUser } from "@/lib/db/client";
import { assessments, questions, questionVersions } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { seedCurriculum } from "@/features/generation";
import {
  addItems,
  createAssessment,
  setShuffle,
  type AssessmentDb,
} from "@/features/assessments";
import {
  ASSESSMENT_INPUT,
  clearAll,
  seedBankedQuestions,
} from "@/features/assessments/test-support";
import { buildDocumentModel, keyRows } from "./document-model";
import { loadExportSnapshot } from "./load-snapshot";
import { renderHtml } from "./render-html";
import type { McItem } from "./layouts/mc";

let database: TestDatabase;
const db = () => database.db as unknown as AssessmentDb;
const asUser = <T>(userId: string, fn: (tx: AssessmentDb) => Promise<T>) =>
  runAsUser(db(), userId, (tx) => fn(tx as unknown as AssessmentDb));

async function seed(figure?: () => unknown) {
  const curriculum = await seedCurriculum(database.db);
  const questionIds = await seedBankedQuestions(database, {
    ownerId: USER_A,
    count: 4,
    curriculum,
    figure,
  });
  const created = await asUser(USER_A, async (tx) => {
    const result = await createAssessment(tx, {
      ownerId: USER_A,
      input: ASSESSMENT_INPUT,
    });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  });
  await asUser(USER_A, (tx) =>
    addItems(tx, {
      ownerId: USER_A,
      assessmentId: created.id,
      sectionId: created.sectionId,
      questionIds,
    }),
  );
  return { assessmentId: created.id };
}

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  await clearAll(database);
});

describe("loadExportSnapshot", () => {
  it(
    "carries the pinned version's figure into the printed item",
    async () => {
      const { assessmentId } = await seed(() => ({
        kind: "solid",
        shape: "cube",
        side: { label: "5 cm" },
      }));
      const loaded = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_A, assessmentId }),
      );
      if (!loaded.ok) throw new Error(loaded.error);
      const items = buildDocumentModel(loaded.data, null).sections.flatMap(
        (s) => s.items,
      );
      expect(items.map((item) => item.figure?.alt)).toEqual(
        Array.from({ length: 4 }, () => "Kubus, sisi 5 cm."),
      );
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "reads the pinned versions' content and builds a paper whose key matches it (shuffle on)",
    async () => {
      const { assessmentId } = await seed();
      await asUser(USER_A, (tx) =>
        setShuffle(tx, { ownerId: USER_A, assessmentId, mode: "on" }),
      );
      const loaded = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_A, assessmentId }),
      );
      if (!loaded.ok) throw new Error(loaded.error);
      const snapshot = loaded.data;
      expect(snapshot.shuffleSeed).not.toBeNull();
      expect(snapshot.versions.size).toBe(4);

      const doc = buildDocumentModel(snapshot, null);
      const paper = doc.sections.flatMap((s) => s.items);
      expect(paper.map((i) => i.number)).toEqual([1, 2, 3, 4]);
      for (const item of paper) {
        const row = (
          await database.db
            .select()
            .from(questionVersions)
            .where(
              eq(
                questionVersions.id,
                snapshot.sections
                  .flatMap((s) => s.items)
                  .find((i) => i.itemId === item.itemId)?.versionId ?? "",
              ),
            )
        )[0];
        expect(item.stemMd).toBe(row.stemMd);
        expect((item as McItem).options).toHaveLength(4);
        expect(item.answerMd).toMatch(/^[A-D]$/);
        expect(item.steps.length).toBeGreaterThan(0);
      }
      expect(keyRows(doc).map((r) => r.answer)).toEqual(paper.map((i) => i.answerMd));
      expect(renderHtml(doc, "key", doc.page)).toContain("Kunci Jawaban");
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "reads the rule from the version's row; an unreadable one is no rule",
    async () => {
      const { assessmentId } = await seed();
      await database.db.update(questions).set({ type: "essay" });
      const rule = { exactness: { kind: "round", places: 2 }, unit: "required" };
      const load = async () => {
        const loaded = await asUser(USER_A, (tx) =>
          loadExportSnapshot(tx, { ownerId: USER_A, assessmentId }),
        );
        if (!loaded.ok) throw new Error(loaded.error);
        return [...loaded.data.versions.values()];
      };
      // Versions are immutable; the test rewrites them without the trigger.
      const store = (answerRules: unknown) =>
        database.db.transaction(async (tx) => {
          await tx.execute(sql`set local session_replication_role = replica`);
          await tx.update(questionVersions).set({
            answer: { display_md: "7,07", machine: "7.07" },
            parts: { key_points: ["Satu.", "Dua."], unit: "cm" },
            answerRules,
          });
        });

      await store(rule);
      for (const version of await load()) {
        expect(version).toMatchObject({ unit: "cm", answerRules: rule });
      }
      await store({ exactness: { kind: "round", places: 9 }, unit: "required" });
      for (const version of await load()) {
        expect(version).not.toHaveProperty("answerRules");
      }
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "is null for another teacher's, an unknown and a malformed assessment",
    async () => {
      const { assessmentId } = await seed();
      const other = await asUser(USER_B, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_B, assessmentId }),
      );
      expect(other).toEqual({ ok: false, error: "notFound" });
      const unknown = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, {
          ownerId: USER_A,
          assessmentId: "00000000-0000-4000-8000-000000000000",
        }),
      );
      expect(unknown).toEqual({ ok: false, error: "notFound" });
      const bad = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_A, assessmentId: "nope" }),
      );
      expect(bad).toEqual({ ok: false, error: "notFound" });
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "prints nothing when a pinned question has a type that is not built",
    async () => {
      const { assessmentId } = await seed();
      await database.db.update(questions).set({ type: "matching" });
      const result = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_A, assessmentId }),
      );
      expect(result).toEqual({ ok: false, error: "missingVersion" });
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "is null for a trashed assessment",
    async () => {
      const { assessmentId } = await seed();
      await database.db
        .update(assessments)
        .set({ deletedAt: new Date() })
        .where(eq(assessments.id, assessmentId));
      const result = await asUser(USER_A, (tx) =>
        loadExportSnapshot(tx, { ownerId: USER_A, assessmentId }),
      );
      expect(result).toEqual({ ok: false, error: "notFound" });
    },
    DB_TEST_TIMEOUT,
  );
});
