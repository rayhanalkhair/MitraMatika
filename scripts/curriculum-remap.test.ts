import { join } from "node:path";
import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ holder: { db: {} } }));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => mocks.holder.db }));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: vi.fn() }));

import {
  addItems,
  approve,
  createAssessment,
  getApprovalState,
  verifyApproval,
} from "@/features/assessments";
import {
  ASSESSMENT_INPUT,
  clearAll,
  seedBankedQuestions,
} from "@/features/assessments/test-support";
import { bankQuerySchema, getBankList } from "@/features/bank";
import { buildDocumentModel } from "@/features/export/service/document-model";
import { loadVersions } from "@/features/export/service/load-snapshot";
import {
  createRegenerateQuestionHandler,
  requestRegeneration,
} from "@/features/generation/service/regenerate";
import { getQuestionTrace } from "@/features/generation/service/trace";
import {
  buildContext,
  seedGenerationRequest,
} from "@/features/generation/service/test-support";
import { persistRegeneratedVersion } from "@/features/generation/service/verify-persist";
import { essayQuestionSchema, matchingQuestionSchema } from "@/features/question-types";
import { relations } from "@/lib/db/relations";
import {
  essayQuestionJson,
  matchingQuestionJson,
  multipleChoiceQuestionSchema,
  persistDrafts,
  questionJson,
  type AnyDb,
} from "@/features/generation";
import { confirmStructure } from "@/features/materials/service/structure";
import { seedMaterial, seedPages } from "@/features/materials/fixtures/library";
import {
  findMaterialTopic,
  matchMaterialTopic,
} from "@/features/generation/service/material-topic";
import { resetE2eAi, setScenario } from "@/lib/ai/e2e/control";
import { createRuntimeGateway } from "@/lib/ai/runtime";
import type { TokenBudget } from "@/lib/ai";
import {
  curriculumVersions,
  jobs,
  materials,
  materialSections,
  questions,
  questionSources,
  questionVersions,
  topics,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { Grade } from "@/lib/grades";
import type { CurriculumSeed } from "@/features/curriculum/schema/seed-schema";
import {
  loadGrade8SeedV1,
  loadSeedFromFile,
} from "@/features/curriculum/service/load-seed";
import { createCurriculumRepository } from "@/features/curriculum/service/repository";
import { teacherSourceAnchor } from "@/features/curriculum/service/teacher-anchor";
import { writeSeed } from "@/features/curriculum/service/seed-writer";

let database: TestDatabase;
const db = () => database.db as unknown as AnyDb;
const OLD = loadGrade8SeedV1();
const NEW = loadSeedFromFile(join(process.cwd(), "data/curriculum/fase-d-v2.json"));
const NOW = new Date("2026-11-20T03:00:00.000Z");
const PROPOSED_AT = "2026-11-20T02:00:00.000Z";

// The same database, with every statement recorded.
function loggedDb() {
  const statements: string[] = [];
  const db = drizzle({
    client: database.client,
    relations,
    logger: { logQuery: (query) => void statements.push(query) },
  });
  return { db, statements };
}

const activate = (seed: CurriculumSeed = NEW, dryRun = false) =>
  writeSeed(database.db, seed, { activate: true, dryRun });

async function topicOf(grade: Grade, stableKey: string) {
  const topic = await createCurriculumRepository(database.db).getTopic({
    grade,
    stableKey,
  });
  if (!topic) throw new Error(`no topic ${String(grade)}:${stableKey}`);
  return topic;
}

async function banked(ownerId: string, stableKey: string) {
  const topic = await topicOf(8, stableKey);
  const [id] = await seedBankedQuestions(database, {
    ownerId,
    count: 1,
    curriculum: {
      versionId: topic.version.id,
      topicId: topic.id,
      sourceRef: topic.sourceRef,
    },
  });
  return id;
}

const questionRow = async (id: string) =>
  (await database.db.select().from(questions).where(eq(questions.id, id)))[0];

// Everything an activation may touch, to compare before and after.
const everything = async () => ({
  versions: await database.db
    .select()
    .from(curriculumVersions)
    .orderBy(asc(curriculumVersions.id)),
  topics: await database.db.select().from(topics).orderBy(asc(topics.id)),
  questions: await database.db.select().from(questions).orderBy(asc(questions.id)),
  materials: await database.db.select().from(materials).orderBy(asc(materials.id)),
  sections: await database.db
    .select()
    .from(materialSections)
    .orderBy(asc(materialSections.id)),
});

const history = async () => ({
  versions: await database.db
    .select()
    .from(questionVersions)
    .orderBy(asc(questionVersions.id)),
  sources: await database.db
    .select()
    .from(questionSources)
    .orderBy(asc(questionSources.id)),
});

interface Fixture {
  circle: string;
  angles: string;
  trashed: string;
  material: string;
}

async function seedSavedData(): Promise<Fixture> {
  await activate(OLD);
  const circle = await banked(USER_A, "lingkaran");
  const angles = await banked(USER_B, "garis-dan-sudut");
  const trashed = await banked(USER_B, "sistem-persamaan-linear-dua-variabel");
  const lingkaran = await topicOf(8, "lingkaran");
  const statistika = await topicOf(8, "statistika");
  await database.db
    .update(questions)
    .set({ deletedAt: NOW, purgeAfter: NOW })
    .where(eq(questions.id, trashed));
  await database.db
    .update(questions)
    .set({ learningObjectiveId: lingkaran.objectives[0].id })
    .where(eq(questions.id, circle));

  const material = await seedMaterial(database, { ownerId: USER_A, grade: 8 });
  const chapters = [lingkaran.id, statistika.id, null].map((topicId, index) => ({
    title: `Bab ${String(index + 1)}`,
    pageStart: index + 1,
    pageEnd: index + 1,
    topicId,
  }));
  await database.db.insert(materialSections).values(
    chapters.map((chapter) => ({
      ...chapter,
      ownerId: USER_A,
      materialId: material,
    })),
  );
  await database.db
    .update(materials)
    .set({
      proposedMetadata: {
        title: "Buku",
        grade: 8,
        chapters,
        proposedAt: PROPOSED_AT,
      },
    })
    .where(eq(materials.id, material));
  return { circle, angles, trashed, material };
}

async function approvedAssessment(ownerId: string, questionId: string) {
  return database.db.transaction(async (raw) => {
    const tx = raw as unknown as AnyDb;
    const created = await createAssessment(tx, { ownerId, input: ASSESSMENT_INPUT });
    if (!created.ok) throw new Error(created.error);
    const added = await addItems(tx, {
      ownerId,
      assessmentId: created.data.id,
      sectionId: created.data.sectionId,
      questionIds: [questionId],
    });
    if (!added.ok) throw new Error("add failed");
    const approved = await approve(tx, {
      ownerId,
      assessmentId: created.data.id,
      now: NOW,
    });
    if (!approved.ok) throw new Error(JSON.stringify(approved.error));
    return created.data.id;
  });
}

async function exported(ownerId: string, assessmentId: string) {
  const gate = await verifyApproval(db(), { ownerId, assessmentId });
  if (!gate.ok) throw new Error(gate.error);
  const printed = await loadVersions(db(), { ownerId, snapshot: gate.data.snapshot });
  if (!printed.ok) throw new Error(printed.error);
  return { hash: gate.data.hash, document: buildDocumentModel(printed.data, null) };
}

beforeAll(async () => {
  database = await createTestDatabase();
  mocks.holder.db = database.db;
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  await database.client.close();
});

let data: Fixture;

beforeEach(async () => {
  await database.db.delete(materials);
  await clearAll(database);
  data = await seedSavedData();
}, DB_TEST_TIMEOUT);

describe("activating the corrected catalogue with saved data", () => {
  it("moves questions of every teacher, trashed ones too, and changes nothing else", async () => {
    const before = {
      circle: await questionRow(data.circle),
      angles: await questionRow(data.angles),
      trashed: await questionRow(data.trashed),
      history: await history(),
    };

    await activate();

    const expected = [
      [data.circle, before.circle, 9, "lingkaran", "tp-09-pgk-03"],
      [data.angles, before.angles, 7, "garis-dan-sudut", "tp-07-geo-01"],
      [
        data.trashed,
        before.trashed,
        9,
        "sistem-persamaan-linear-dua-variabel",
        "tp-09-alj-01",
      ],
    ] as const;
    for (const [id, old, grade, key, code] of expected) {
      const row = await questionRow(id);
      expect(row).toEqual({
        ...old,
        topicId: (await topicOf(grade, key)).id,
        grade,
        learningObjectiveId: null,
        searchText: row.searchText,
      });
      expect(row.searchText).toContain(code);
      expect(row.searchText).not.toContain("tp-08");
    }
    expect(await history()).toEqual(before.history);
  });

  it(
    "changes only the objective codes of the search text, for every type, over many batches",
    async () => {
      const topic = await topicOf(8, "lingkaran");
      const curriculum = {
        versionId: topic.version.id,
        topicId: topic.id,
        sourceRef: topic.sourceRef,
      };
      await seedBankedQuestions(database, {
        ownerId: USER_A,
        count: 2,
        curriculum,
        stimulus: { bodyMd: "Sebuah taman berbentuk lingkaran." },
      });
      const drafts = [
        ["essay", essayQuestionSchema.parse(essayQuestionJson(1))],
        ["matching", matchingQuestionSchema.parse(matchingQuestionJson(1))],
      ] as const;
      for (const [type, question] of drafts) {
        const { requestId } = await seedGenerationRequest(database.db, {
          ownerId: USER_B,
          ...curriculum,
        });
        await database.db.transaction(async (tx) =>
          persistDrafts(tx as unknown as AnyDb, {
            ownerId: USER_B,
            requestId,
            topicId: topic.id,
            sourceRef: topic.sourceRef,
            grade: 8,
            difficulty: "sedang",
            run: {
              provider: "groq",
              model: "openai/gpt-oss-120b",
              promptVersion: "generate@1",
              curriculumVersionId: topic.version.id,
              usage: { inputTokens: 1, outputTokens: 1 },
              latencyMs: 1,
            },
            type,
            questions: [question],
            now: NOW,
          }),
        );
      }
      const rows = async () =>
        database.db.select().from(questions).orderBy(asc(questions.id));
      const before = (await rows()).filter((row) => row.topicId === topic.id);
      expect(before).toHaveLength(5);
      const codes = (list: { code: string }[]) =>
        list.map((o) => o.code.toLowerCase()).join(" ");

      const { db: logged, statements } = loggedDb();
      await writeSeed(logged, NEW, { activate: true, batchSize: 2 });

      const next = await topicOf(9, "lingkaran");
      const after = new Map((await rows()).map((row) => [row.id, row]));
      for (const row of before) {
        expect(row.searchText.endsWith(codes(topic.objectives))).toBe(true);
        expect(after.get(row.id)?.searchText).toBe(
          row.searchText.replace(codes(topic.objectives), codes(next.objectives)),
        );
      }
      // Eight questions move (with the three of the fixture), two at a time.
      expect(
        statements.filter((text) => text.trim().startsWith('update "questions"')),
      ).toHaveLength(4);
    },
    DB_TEST_TIMEOUT,
  );

  // The race itself (an edit that commits between the lock and the read) needs two connections,
  // which PGlite has not: only the order of the statements is checked.
  it("locks the question ids first and reads their versions in a later statement", async () => {
    const { db: logged, statements } = loggedDb();

    await writeSeed(logged, NEW, { activate: true });

    const lock = statements.findIndex(
      (text) => text.includes('from "questions"') && text.endsWith("for update"),
    );
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(statements[lock]).not.toContain("question_versions");
    expect(
      statements.slice(lock + 1).some((text) => text.includes('"question_versions"')),
    ).toBe(true);
  });

  it("waits 10 seconds for a lock, then says nothing changed and to try again", async () => {
    await database.db.execute(
      sql.raw(`create function busy() returns trigger language plpgsql as $$ begin
        if current_setting('lock_timeout') = '10s' then
          raise exception using errcode = '55P03', message = 'canceling statement';
        end if;
        raise exception 'no lock timeout set'; end $$`),
    );
    await database.db.execute(
      sql.raw(`create trigger busy before update on material_sections
        for each row execute function busy()`),
    );
    const before = await everything();

    try {
      await expect(activate()).rejects.toThrow(/Tidak ada yang diubah[\s\S]*coba lagi/i);
      expect(await everything()).toEqual(before);
    } finally {
      await database.db.execute(sql.raw("drop function busy() cascade"));
    }
  });

  it("reports how much moved, per old topic and its successor", async () => {
    const result = await activate();

    const move = (from: string, grade: Grade, to: string, counts: object) => ({
      from: { versionCode: OLD.version.code, grade: 8, stableKey: from },
      to: { grade, stableKey: to },
      questions: 0,
      chapters: 0,
      proposals: 0,
      ...counts,
    });
    expect(result.moved).toHaveLength(4);
    expect(result.moved).toEqual(
      expect.arrayContaining([
        move("lingkaran", 9, "lingkaran", { questions: 1, chapters: 1, proposals: 1 }),
        move("garis-dan-sudut", 7, "garis-dan-sudut", { questions: 1 }),
        move(
          "sistem-persamaan-linear-dua-variabel",
          9,
          "sistem-persamaan-linear-dua-variabel",
          { questions: 1 },
        ),
        move("statistika", 8, "statistika", { chapters: 1, proposals: 1 }),
      ]),
    );
    expect(result.unchanged).toBe(false);
  });

  it("finds a moved question by its new grade and topic, listed once", async () => {
    await activate();
    const topic = await topicOf(9, "lingkaran");

    for (const query of [{ grade: "9" }, { topicId: topic.id }]) {
      const list = await getBankList(db(), {
        ownerId: USER_A,
        query: bankQuerySchema.parse(query),
      });
      expect(list.items.map((item) => item.questionId)).toEqual([data.circle]);
      expect(list.items[0]).toMatchObject({
        topicTitle: topic.title,
        objectiveCode: "TP-09-PGK-03",
      });
      expect(list.facets.topics).toEqual([{ id: topic.id, title: topic.title }]);
      expect(list.facets.grades).toEqual([9]);
    }

    const trace = await getQuestionTrace(db(), {
      ownerId: USER_A,
      questionId: data.circle,
    });
    expect(trace?.curriculum).toMatchObject({
      versionCode: NEW.version.code,
      topicTitle: topic.title,
    });
    // The old source row still names the decree and the element, which did not change.
    expect(teacherSourceAnchor(trace?.curriculum?.sourceAnchor)).toBe(
      "CP Matematika Fase D (BSKAP 046/H/KR/2025), elemen Pengukuran",
    );
  });

  it(
    "keeps an approved assessment approved, with the same export",
    async () => {
      const assessmentId = await approvedAssessment(USER_A, data.circle);
      const before = await exported(USER_A, assessmentId);

      await activate();

      expect(await exported(USER_A, assessmentId)).toEqual(before);
      expect(
        await getApprovalState(db(), { ownerId: USER_A, assessmentId }),
      ).toMatchObject({ approved: true, stale: false });
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "regenerates a moved question for its new grade",
    async () => {
      await activate();
      vi.stubEnv("E2E_FAKE_AI", "1");
      vi.stubEnv("NODE_ENV", "development");
      resetE2eAi();
      setScenario("valid");
      const prompts: string[] = [];
      const createGateway = (budget: TokenBudget) => {
        const gateway = createRuntimeGateway(budget);
        const generate = gateway.generate.bind(gateway);
        vi.spyOn(gateway, "generate").mockImplementation((request) => {
          prompts.push(request.prompt);
          return generate(request);
        });
        return gateway;
      };

      const queued = await requestRegeneration(db(), {
        ownerId: USER_A,
        questionId: data.circle,
        hint: null,
        now: new Date(),
      });
      if (!queued.ok) throw new Error(`refused: ${queued.error.reason}`);
      const done = await createRegenerateQuestionHandler({
        db: db(),
        createGateway,
      })(await buildContext(database.db, queued.data.jobId, { now: new Date() }));

      vi.unstubAllEnvs();
      resetE2eAi();
      expect(done).toMatchObject({ kind: "done", progress: { step: "saved" } });
      expect(prompts[0]).toContain("untuk kelas 9 SMP");
      const after = await questionRow(data.circle);
      expect(after.grade).toBe(9);
      expect(after.searchText).toContain("tp-09-pgk-03");
    },
    DB_TEST_TIMEOUT,
  );

  it("keeps the new codes when a job still running for the old topic saves a version", async () => {
    const old = await topicOf(8, "lingkaran");
    await activate();
    const row = await questionRow(data.circle);

    await persistRegeneratedVersion(db(), {
      ownerId: USER_A,
      requestId: null,
      questionId: data.circle,
      topicId: old.id,
      sourceRef: old.sourceRef,
      run: {
        provider: "groq",
        model: "openai/gpt-oss-120b",
        promptVersion: "generate-mc.id@1",
        curriculumVersionId: old.version.id,
        usage: { inputTokens: 1, outputTokens: 1 },
        latencyMs: 1,
      },
      question: multipleChoiceQuestionSchema.parse(questionJson(7)),
      difficulty: "sedang",
      now: NOW,
    });

    const after = await questionRow(data.circle);
    expect(after.currentVersionId).not.toBe(row.currentVersionId);
    expect(after.searchText).toContain("tp-09-pgk-03");
    expect(after.searchText).not.toContain("tp-08");
  });

  it("moves chapters and proposals, and the structure saves again", async () => {
    await activate();
    const circle = (await topicOf(9, "lingkaran")).id;
    const statistics = (await topicOf(8, "statistika")).id;

    const sections = await database.db
      .select()
      .from(materialSections)
      .orderBy(asc(materialSections.pageStart));
    expect(sections.map((s) => s.topicId)).toEqual([circle, statistics, null]);
    const [material] = await database.db.select().from(materials);
    expect(material.proposedMetadata).toEqual({
      title: "Buku",
      grade: 8,
      proposedAt: PROPOSED_AT,
      chapters: [circle, statistics, null].map((topicId, index) => ({
        title: `Bab ${String(index + 1)}`,
        pageStart: index + 1,
        pageEnd: index + 1,
        topicId,
      })),
    });
    const saved = await confirmStructure(database.db, {
      ownerId: USER_A,
      input: {
        materialId: data.material,
        title: "Buku",
        grade: 8,
        academicYear: null,
        chapters: sections.map((s) => ({
          title: s.title,
          pageStart: s.pageStart,
          pageEnd: s.pageEnd ?? s.pageStart,
          topicId: s.topicId,
        })),
      },
      now: NOW,
    });
    expect(saved).toMatchObject({ ok: true });
  });

  it("finds a moved chapter's topic only in the grade that now has it", async () => {
    await activate();
    await seedPages(database, {
      ownerId: USER_A,
      materialId: data.material,
      texts: [
        "Lingkaran. Hitung keliling dan luas lingkaran berjari-jari 7 cm, lalu panjang busur " +
          "dan luas juring dengan sudut pusat 90 derajat. Gambarlah diagram lingkaran.",
        "Latihan di kelas.",
        "Latihan akhir.",
      ],
    });
    const found = async (grade: Grade, page: number) =>
      (
        await findMaterialTopic(db(), {
          ownerId: USER_A,
          selection: { materialId: data.material, scope: "pages", pages: [page] },
          grade,
        })
      )?.stableKey ?? null;

    expect(await found(9, 1)).toBe("lingkaran");
    expect(await found(8, 1)).toBeNull();
    expect(await found(8, 2)).toBe("statistika");
    expect(
      await matchMaterialTopic(db(), {
        ownerId: USER_A,
        selection: { materialId: data.material, scope: "pages", pages: [1] },
        grade: 8,
      }),
    ).toEqual({ topic: null, elsewhere: { grade: 9, title: "Lingkaran" } });
  });

  it("counts the unfinished requests of the old list, on a dry run too", async () => {
    const old = await topicOf(8, "lingkaran");
    const request = () =>
      seedGenerationRequest(database.db, {
        ownerId: USER_A,
        versionId: old.version.id,
        topicId: old.id,
      });
    const unfinished = [await request(), await request()];
    const finished = await request();
    await database.db
      .update(jobs)
      .set({ status: "succeeded" })
      .where(eq(jobs.id, finished.jobId));

    expect((await activate(NEW, true)).waiting).toBe(2);
    expect((await activate()).waiting).toBe(2);
    await database.db
      .update(jobs)
      .set({ status: "failed" })
      .where(eq(jobs.id, unfinished[0].jobId));
    expect((await activate()).waiting).toBe(1);
  });

  it("changes nothing when run a second time", async () => {
    await activate();
    const before = await everything();

    const second = await activate();

    expect(second).toMatchObject({ unchanged: true, moved: [] });
    expect(await everything()).toEqual(before);
  });

  it("moves what was saved under an old topic after the switch, on the next run", async () => {
    const old = await topicOf(8, "lingkaran");
    await activate();
    const [late] = await seedBankedQuestions(database, {
      ownerId: USER_B,
      count: 1,
      curriculum: {
        versionId: old.version.id,
        topicId: old.id,
        sourceRef: old.sourceRef,
      },
    });

    const second = await activate();

    expect(second.moved).toMatchObject([{ questions: 1, chapters: 0, proposals: 0 }]);
    expect(await questionRow(late)).toMatchObject({
      grade: 9,
      topicId: (await topicOf(9, "lingkaran")).id,
    });
  });

  it("counts without writing on a dry run", async () => {
    const before = await everything();

    const result = await activate(NEW, true);

    expect(result.moved).toHaveLength(4);
    expect(await everything()).toEqual(before);
  });

  it("moves nothing when the file is loaded without activating it", async () => {
    const before = await everything();

    const result = await writeSeed(database.db, NEW, { activate: false });

    expect(result.moved).toBeNull();
    expect((await everything()).questions).toEqual(before.questions);
  });

  it("leaves everything as it was when the move fails half way", async () => {
    await database.db.execute(
      sql.raw(`create function fail_move() returns trigger language plpgsql as
        $$ begin raise exception 'forced failure'; end $$`),
    );
    await database.db.execute(
      sql.raw(`create trigger fail_move before update on material_sections
        for each row execute function fail_move()`),
    );
    const before = await everything();

    try {
      await expect(activate()).rejects.toThrow();
      expect(await everything()).toEqual(before);
    } finally {
      await database.db.execute(sql.raw("drop function fail_move() cascade"));
    }
  });

  it("refuses, naming it, a topic with saved data that has no successor", async () => {
    const orphaning: CurriculumSeed = {
      ...NEW,
      topics: NEW.topics.map((topic) =>
        topic.grade === 9 && topic.stableKey === "lingkaran"
          ? { ...topic, replaces: undefined }
          : topic,
      ),
    };
    const before = await everything();

    await expect(activate(orphaning)).rejects.toThrow(
      /Lingkaran[\s\S]*kelas 8[\s\S]*1 soal, 1 bab materi, 1 usulan struktur/,
    );
    expect(await everything()).toEqual(before);
  });

  it("accepts a topic without a successor that holds no saved data", async () => {
    const without: CurriculumSeed = {
      ...NEW,
      topics: NEW.topics.map((topic) =>
        topic.stableKey === "peluang" ? { ...topic, replaces: undefined } : topic,
      ),
    };

    await expect(activate(without)).resolves.toMatchObject({ activated: true });
  });
});
