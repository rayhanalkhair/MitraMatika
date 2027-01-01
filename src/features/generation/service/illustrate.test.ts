import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asc, eq } from "drizzle-orm";
import {
  generationRequests,
  generationRuns,
  jobs,
  questions,
  questionSources,
  questionVersions,
  usageEvents,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { drawIllustration } from "@/lib/ai/illustration";
import { pngFixture } from "@/lib/ai/picture-fixtures";
import { readPicture } from "@/lib/illustration";
import type { JobContext } from "@/lib/jobs/handler";
import { listingStore } from "@/features/trash/db-test-support";
import { multipleChoiceQuestionSchema } from "@/features/question-types";
import {
  createIllustrateHandler,
  enqueueRequestPictures,
  questionsAwaitingPicture,
  removePicture,
  requestPicture,
} from "./illustrate";
import { APP_DAILY_PICTURES, TEACHER_DAILY_PICTURES } from "./illustration-quota";
import { persistDrafts, type AnyDb } from "./persist";
import { questionJson, seedCurriculum, seedGenerationRequest } from "./test-support";
import { insertVerificationRun } from "./verify-persist";

const NOW = new Date("2026-12-13T10:00:00Z");
const STORY = "Sebuah kebun bunga berada di belakang rumah. Berapakah $2 + 2$?";

let database: TestDatabase;
let curriculum: Awaited<ReturnType<typeof seedCurriculum>>;
const db = () => database.db as unknown as AnyDb;

beforeAll(async () => {
  database = await createTestDatabase();
  curriculum = await seedCurriculum(database.db);
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  await database.db.delete(questions);
  await database.db.delete(generationRuns);
  await database.db.delete(generationRequests);
  await database.db.delete(jobs);
  await database.db.delete(usageEvents);
});

const picture = {
  bytes: pngFixture(32, 24),
  contentType: "image/png" as const,
  width: 32,
  height: 24,
};

async function seed(stems: string[] = [STORY], ownerId = USER_A) {
  const { requestId } = await seedGenerationRequest(database.db, {
    ownerId,
    quantity: stems.length,
    ...curriculum,
  });
  const saved = await database.db.transaction(async (tx) =>
    persistDrafts(tx as unknown as AnyDb, {
      ownerId,
      requestId,
      topicId: curriculum.topicId,
      sourceRef: curriculum.sourceRef,
      grade: 8,
      difficulty: "sedang",
      run: {
        provider: "groq",
        model: "m",
        promptVersion: "p@1",
        curriculumVersionId: curriculum.versionId,
        usage: { inputTokens: 1, outputTokens: 1 },
        latencyMs: 1,
      },
      questions: stems.map((stem_md, i) =>
        multipleChoiceQuestionSchema.parse({ ...questionJson(i + 1), stem_md }),
      ),
      now: NOW,
    }),
  );
  // The request's own job is over, as when the teacher reviews.
  await database.db.update(jobs).set({ status: "succeeded" });
  return { requestId, ids: saved.questionIds };
}

const questionOf = async (id: string) =>
  (await database.db.select().from(questions).where(eq(questions.id, id)))[0];
const versionsOf = (id: string) =>
  database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.questionId, id))
    .orderBy(asc(questionVersions.versionNo));
const pictureJobs = () =>
  database.db.select().from(jobs).where(eq(jobs.type, "illustrate_question"));

function setup(
  draw = vi.fn(() => Promise.resolve({ ok: true as const, data: picture })),
) {
  const store = listingStore();
  const handler = createIllustrateHandler({
    db: db(),
    getStore: () => store,
    draw,
    available: () => true,
    now: () => NOW,
  });
  const progress: unknown[] = [];
  const run = async (jobId: string) => {
    const [job] = await database.db.select().from(jobs).where(eq(jobs.id, jobId));
    const result = await handler({
      job: { ...job, lockToken: "t" },
      ownerId: job.ownerId,
      progress: null,
      correlationId: job.correlationId,
      deadline: Date.now() + 60_000,
    } satisfies JobContext);
    await database.db.update(jobs).set({ status: "succeeded" }).where(eq(jobs.id, jobId));
    if (result.kind === "done") progress.push(result.progress);
    return result.kind === "done" ? result.progress?.step : result.kind;
  };
  return { store, draw, run, progress };
}

const ask = async (questionId: string, ownerId = USER_A) =>
  requestPicture(db(), { ownerId, questionId, now: NOW, available: () => true });

async function jobFor(questionId: string): Promise<string> {
  const asked = await ask(questionId);
  if (!asked.ok) throw new Error(JSON.stringify(asked.error));
  return asked.data.jobId;
}

describe("requestPicture", () => {
  it("queues one job per question, and hands back the pending one", async () => {
    const [id] = (await seed()).ids;
    const first = await jobFor(id);
    expect(await jobFor(id)).toBe(first);
    expect(await pictureJobs()).toHaveLength(1);
    expect((await pictureJobs())[0]).toMatchObject({
      payload: { questionId: id, origin: "teacher" },
      status: "queued",
      maxAttempts: 2,
    });
    expect(await questionsAwaitingPicture(db(), USER_A)).toEqual(new Map([[id, first]]));
  });

  it("refuses when off, foreign, trashed, running, storyless or from a material", async () => {
    const [id, plain] = (await seed([STORY, "Hitunglah $1 + 1$."])).ids;
    expect(
      await requestPicture(db(), {
        ownerId: USER_A,
        questionId: id,
        now: NOW,
        available: () => false,
      }),
    ).toEqual({ ok: false, error: "unavailable" });
    expect(await ask(id, USER_B)).toEqual({ ok: false, error: "notFound" });
    expect(await ask(plain)).toEqual({ ok: false, error: "noScene" });

    await database.db.update(jobs).set({ status: "running" });
    expect(await ask(id)).toEqual({ ok: false, error: "notReady" });
    await database.db.update(jobs).set({ status: "succeeded" });

    const [current] = await versionsOf(id);
    await database.db.insert(questionSources).values({
      ownerId: USER_A,
      questionVersionId: current.id,
      kind: "material",
      anchorLabel: "hal. 2",
    });
    expect(await ask(id)).toEqual({ ok: false, error: "material" });

    await database.db
      .update(questions)
      .set({ deletedAt: NOW, purgeAfter: NOW })
      .where(eq(questions.id, id));
    expect(await ask(id)).toEqual({ ok: false, error: "trashed" });
    expect(await pictureJobs()).toEqual([]);
  });

  // Invalid citations leave a material question with no material source row at all.
  it("refuses a question of a material request even with no material citation", async () => {
    const { requestId, ids } = await seed();
    await database.db.update(generationRequests).set({ mode: "material" });
    expect(await ask(ids[0])).toEqual({ ok: false, error: "material" });
    expect(
      await enqueueRequestPictures(db(), {
        ownerId: USER_A,
        requestId,
        now: NOW,
        available: () => true,
      }),
    ).toBe(0);
    // A job queued before is stopped too.
    const [current] = await versionsOf(ids[0]);
    const [job] = await database.db
      .insert(jobs)
      .values({
        ownerId: USER_A,
        type: "illustrate_question",
        payload: { questionId: ids[0], versionId: current.id, origin: "teacher" },
        status: "queued",
      })
      .returning({ id: jobs.id });
    const { draw, run } = setup();
    expect(await run(job.id)).toBe("skipped");
    expect(draw).not.toHaveBeenCalled();
  });

  it("refuses a question that names no request, or cites material in any version", async () => {
    const [first, second] = (await seed([STORY, STORY])).ids;
    await database.db
      .update(questions)
      .set({ generationRequestId: null })
      .where(eq(questions.id, first));
    expect(await ask(first)).toEqual({ ok: false, error: "material" });

    const [old] = await versionsOf(second);
    await database.db.insert(questionSources).values({
      ownerId: USER_A,
      questionVersionId: old.id,
      kind: "material",
      anchorLabel: "hal. 2",
    });
    const [next] = await database.db
      .insert(questionVersions)
      .values({ ...old, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: next.id })
      .where(eq(questions.id, second));
    expect(await ask(second)).toEqual({ ok: false, error: "material" });
  });

  it("counts pictures already queued against the daily cap", async () => {
    const [id] = (await seed()).ids;
    await database.db.insert(usageEvents).values(
      Array.from({ length: TEACHER_DAILY_PICTURES }, () => ({
        ownerId: USER_A,
        event: "illustration_reserved",
        createdAt: NOW,
      })),
    );
    expect(await ask(id)).toEqual({
      ok: false,
      error: { limit: TEACHER_DAILY_PICTURES },
    });
  });
});

describe("the illustrate job", () => {
  it(
    "stores the picture and writes it on a new version with the same checks and sources",
    async () => {
      const [id] = (await seed()).ids;
      const [first] = await versionsOf(id);
      await insertVerificationRun(db(), {
        ownerId: USER_A,
        versionId: first.id,
        verifierVersion: "v1",
        status: "terverifikasi",
        checks: [],
        crossCheck: { verdict: "agree" },
        now: NOW,
      });
      const before = await questionOf(id);
      const { store, draw, run } = setup();
      const jobId = await jobFor(id);
      expect(await run(jobId)).toBe("saved");

      expect(draw).toHaveBeenCalledOnce();
      expect(draw.mock.calls[0]).toEqual([
        expect.stringContaining("Show these things: garden, house."),
      ]);
      const [, second] = await versionsOf(id);
      expect(second).toMatchObject({
        versionNo: 2,
        author: "teacher",
        changeKind: "illustrated",
        stemMd: first.stemMd,
        options: first.options,
        verificationStatus: first.verificationStatus,
      });
      const stored = readPicture(second.illustration);
      expect(stored).toMatchObject({
        key: `illustrations/${USER_A}/${id}/${jobId}.png`,
        contentType: "image/png",
        width: 32,
        height: 24,
        bytes: picture.bytes.byteLength,
      });
      expect(stored?.alt).toBe("Gambar ilustrasi: kebun, rumah");
      expect(store.keys()).toEqual([stored?.key]);
      const after = await questionOf(id);
      expect(after).toMatchObject({
        currentVersionId: second.id,
        rowVersion: before.rowVersion + 1,
        searchText: before.searchText,
      });
      const runs = await database.db
        .select()
        .from(verificationRuns)
        .where(eq(verificationRuns.questionVersionId, second.id));
      expect(runs).toHaveLength(1);
      expect(runs[0].status).toBe("terverifikasi");
      const sources = await database.db
        .select()
        .from(questionSources)
        .where(eq(questionSources.questionVersionId, second.id));
      expect(sources).toHaveLength(1);
      expect(await database.db.select().from(usageEvents)).toHaveLength(1);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "stores a large picture at its display size",
    async () => {
      const [id] = (await seed()).ids;
      const large = {
        bytes: pngFixture(1024, 1024),
        contentType: "image/png" as const,
        width: 1024,
        height: 1024,
      };
      const { store, run } = setup(
        vi.fn(() => Promise.resolve({ ok: true as const, data: large })),
      );
      const jobId = await jobFor(id);
      expect(await run(jobId)).toBe("saved");
      const [, second] = await versionsOf(id);
      const stored = readPicture(second.illustration);
      expect(stored).toMatchObject({
        key: `illustrations/${USER_A}/${id}/${jobId}.jpg`,
        contentType: "image/jpeg",
        width: 512,
        height: 512,
      });
      expect(stored?.bytes).toBeLessThan(large.bytes.byteLength);
      expect(store.keys()).toEqual([stored?.key]);
    },
    DB_TEST_TIMEOUT,
  );

  it.each([
    ["unavailable", "unavailable"],
    ["failed", "failed"],
    ["invalid", "failed"],
  ] as const)(
    "ends quietly on %s, keeping the question as it was",
    async (error, step) => {
      const [id] = (await seed()).ids;
      const { store, run } = setup(
        vi.fn(() => Promise.resolve({ ok: false as const, error })) as never,
      );
      expect(await run(await jobFor(id))).toBe(step);
      expect(store.keys()).toEqual([]);
      expect(await versionsOf(id)).toHaveLength(1);
    },
  );

  it("removes the stored object when the version cannot be saved", async () => {
    const [id] = (await seed()).ids;
    const jobId = await jobFor(id);
    const { store, run } = setup();
    await database.db.execute(
      "alter table question_versions add constraint test_block check (version_no < 2) not valid",
    );
    try {
      await expect(run(jobId)).rejects.toThrow();
    } finally {
      await database.db.execute(
        "alter table question_versions drop constraint test_block",
      );
    }
    expect(store.keys()).toEqual([]);
  });

  it("does not call the provider past the daily cap", async () => {
    const [id] = (await seed()).ids;
    const jobId = await jobFor(id);
    await database.db.insert(usageEvents).values(
      Array.from({ length: TEACHER_DAILY_PICTURES }, () => ({
        ownerId: USER_A,
        event: "illustration_reserved",
        createdAt: NOW,
      })),
    );
    const { draw, run, progress } = setup();
    expect(await run(jobId)).toBe("limit");
    expect(progress.at(-1)).toMatchObject({ limit: TEACHER_DAILY_PICTURES });
    expect(draw).not.toHaveBeenCalled();
  });

  it("does not call the provider when the storage cap is full", async () => {
    const [id] = (await seed()).ids;
    const jobId = await jobFor(id);
    const [current] = await versionsOf(id);
    await database.db.insert(questionVersions).values({
      ...current,
      id: undefined,
      versionNo: 0,
      illustration: { key: "k", bytes: 300 * 1024 * 1024 },
    });
    const { draw, run } = setup();
    expect(await run(jobId)).toBe("storage");
    expect(draw).not.toHaveBeenCalled();
  });

  it("skips a question that was edited while it waited", async () => {
    const [id] = (await seed()).ids;
    const jobId = await jobFor(id);
    const [current] = await versionsOf(id);
    const [next] = await database.db
      .insert(questionVersions)
      .values({ ...current, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: next.id })
      .where(eq(questions.id, id));
    const { draw, run } = setup();
    expect(await run(jobId)).toBe("skipped");
    expect(draw).not.toHaveBeenCalled();
  });

  it("removes the stored object when the question changed during the call", async () => {
    const [id] = (await seed()).ids;
    const jobId = await jobFor(id);
    const { store, run } = setup(
      vi.fn(async () => {
        await database.db
          .update(questions)
          .set({ deletedAt: NOW, purgeAfter: NOW })
          .where(eq(questions.id, id));
        return { ok: true as const, data: picture };
      }),
    );
    expect(await run(jobId)).toBe("skipped");
    expect(store.keys()).toEqual([]);
    expect(await versionsOf(id)).toHaveLength(1);
  });

  it("returns an approved question to review, and keeps a banked one in the bank", async () => {
    const [draft, banked] = (await seed([STORY, STORY])).ids;
    for (const id of [draft, banked]) {
      const [current] = await versionsOf(id);
      await database.db
        .update(questions)
        .set({
          status: "approved",
          approvedVersionId: current.id,
          approvedAt: NOW,
          bankedAt: id === banked ? NOW : null,
        })
        .where(eq(questions.id, id));
    }
    const { run } = setup();
    await run(await jobFor(draft));
    await run(await jobFor(banked));
    expect(await questionOf(draft)).toMatchObject({
      status: "draft",
      approvedVersionId: null,
    });
    const after = await questionOf(banked);
    expect(after.status).toBe("approved");
    expect(after.approvedVersionId).toBe(after.currentVersionId);
    expect(after.bankedAt).not.toBeNull();
  });

  it("carries the teacher's note on a banked key to the versions with and without it", async () => {
    const [id] = (await seed()).ids;
    const [first] = await versionsOf(id);
    const override = { note: "Sudah saya periksa.", versionId: first.id, at: "t" };
    await database.db
      .update(questions)
      .set({
        status: "approved",
        approvedVersionId: first.id,
        approvedAt: NOW,
        bankedAt: NOW,
        approvalOverride: override,
      })
      .where(eq(questions.id, id));
    const { run } = setup();
    await run(await jobFor(id));
    const pictured = await questionOf(id);
    // The earlier version stays covered: an assessment may still hold it.
    expect(pictured.approvalOverride).toEqual({
      ...override,
      versionId: pictured.currentVersionId,
      earlier: [first.id],
    });
    await removePicture(db(), {
      ownerId: USER_A,
      questionId: id,
      expectedRowVersion: pictured.rowVersion,
      now: NOW,
    });
    expect((await questionOf(id)).approvalOverride).toEqual({
      ...override,
      versionId: (await questionOf(id)).currentVersionId,
      earlier: [first.id, pictured.currentVersionId],
    });
  });
});

describe("removePicture", () => {
  it("writes a version without the picture and keeps the object for the history", async () => {
    const [id] = (await seed()).ids;
    const { store, run } = setup();
    await run(await jobFor(id));
    const before = await questionOf(id);
    const remove = (expectedRowVersion: number) =>
      removePicture(db(), {
        ownerId: USER_A,
        questionId: id,
        expectedRowVersion,
        now: NOW,
      });
    expect(await remove(before.rowVersion - 1)).toEqual({ ok: false, error: "stale" });
    expect((await remove(before.rowVersion)).ok).toBe(true);
    const versions = await versionsOf(id);
    expect(versions.map((v) => v.illustration !== null)).toEqual([false, true, false]);
    expect(store.keys()).toHaveLength(1);
    expect(await remove(before.rowVersion + 1)).toEqual({
      ok: false,
      error: "noPicture",
    });
  });
});

describe("a picture version", () => {
  it("keeps the answer rule of the version it copies", async () => {
    const [id] = (await seed()).ids;
    const rules = { exactness: { kind: "exact" }, unit: "required" };
    const [first] = await versionsOf(id);
    const [ruled] = await database.db
      .insert(questionVersions)
      .values({ ...first, id: undefined, versionNo: 2, answerRules: rules })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: ruled.id })
      .where(eq(questions.id, id));
    const { run } = setup();

    await run(await jobFor(id));

    expect((await versionsOf(id)).at(-1)).toMatchObject({
      changeKind: "illustrated",
      answerRules: rules,
    });
  });
});

describe("enqueueRequestPictures", () => {
  it("queues the drafts with a story, within what is left today", async () => {
    const { requestId, ids } = await seed([STORY, "Hitunglah $1 + 1$.", STORY, STORY]);
    await database.db.insert(usageEvents).values(
      Array.from({ length: TEACHER_DAILY_PICTURES - 2 }, () => ({
        ownerId: USER_A,
        event: "illustration_reserved",
        createdAt: NOW,
      })),
    );
    const enqueue = () =>
      enqueueRequestPictures(db(), {
        ownerId: USER_A,
        requestId,
        now: NOW,
        available: () => true,
      });
    expect(await enqueue()).toBe(2);
    const queued = await pictureJobs();
    expect(queued.map((job) => job.priority)).toEqual([-1, -1]);
    for (const job of queued) {
      const payload = job.payload as { questionId: string; origin: string };
      expect(payload.origin).toBe("request");
      expect(payload.questionId).not.toBe(ids[1]);
      expect(ids).toContain(payload.questionId);
    }
    // A second run of the same step queues nothing more.
    expect(await enqueue()).toBe(0);
  });

  it("queues nothing when the feature is off", async () => {
    const { requestId } = await seed();
    expect(
      await enqueueRequestPictures(db(), {
        ownerId: USER_A,
        requestId,
        now: NOW,
        available: () => false,
      }),
    ).toBe(0);
  });

  it("leaves an approved question of the request alone", async () => {
    const { requestId, ids } = await seed();
    const jobId = await (async () => {
      await enqueueRequestPictures(db(), {
        ownerId: USER_A,
        requestId,
        now: NOW,
        available: () => true,
      });
      return (await pictureJobs())[0].id;
    })();
    const [current] = await versionsOf(ids[0]);
    await database.db
      .update(questions)
      .set({ status: "approved", approvedVersionId: current.id, approvedAt: NOW })
      .where(eq(questions.id, ids[0]));
    const { draw, run } = setup();
    expect(await run(jobId)).toBe("skipped");
    expect(draw).not.toHaveBeenCalled();
  });
});

describe("what leaves for the picture service", () => {
  const STEM =
    "Pak Budi Santoso dari SMP Melati menanam 125 bunga di kebun miliknya, 3,5 m dari rumah Siti. Berapakah sisanya?";

  it.each([
    ["the model's words", ["kebun", "Budi", "125 bunga", "Melati"], "garden"],
    ["no words from the model", null, "garden, house"],
  ])("is the template and listed words only, with %s", async (_name, chosen, words) => {
    const [id] = (await seed([STEM])).ids;
    const [current] = await versionsOf(id);
    const [next] = await database.db
      .insert(questionVersions)
      .values({ ...current, id: undefined, versionNo: 2, sceneWords: chosen })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: next.id })
      .where(eq(questions.id, id));

    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("{}", { status: 500 })),
    );
    const { run } = setup(((prompt: string) =>
      drawIllustration(prompt, {
        accountId: "0123456789abcdef0123456789abcdef",
        token: "t",
        fetch: fetchImpl,
      })) as never);
    expect(await run(await jobFor(id))).toBe("failed");

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual({
      prompt: `Simple flat illustration for a school worksheet, soft colours, plain background. Show these things: ${words}. Absolutely no text, no letters, no numbers, no labels, no diagrams.`,
      steps: 4,
    });
    const sent = JSON.stringify([url, init?.headers, init?.body]);
    for (const part of [
      "Budi",
      "Santoso",
      "Melati",
      "Siti",
      "125",
      "3,5",
      "Berapakah",
      "kebun",
      "rumah",
      "bunga",
    ]) {
      expect(sent).not.toContain(part);
    }
  });
});

describe("skipped pictures are noted on the request", () => {
  const skipsOf = async (requestId: string) =>
    (
      await database.db
        .select({ skips: generationRequests.pictureSkips })
        .from(generationRequests)
        .where(eq(generationRequests.id, requestId))
    )[0].skips;
  const spend = (ownerId: string, count: number) =>
    database.db.insert(usageEvents).values(
      Array.from({ length: count }, () => ({
        ownerId,
        event: "illustration_reserved",
        createdAt: NOW,
      })),
    );
  const enqueue = (requestId: string, available = true) =>
    enqueueRequestPictures(db(), {
      ownerId: USER_A,
      requestId,
      now: NOW,
      available: () => available,
    });

  it("notes the teacher's limit when not every picture fits", async () => {
    const { requestId } = await seed([STORY, STORY]);
    await spend(USER_A, TEACHER_DAILY_PICTURES - 1);
    expect(await enqueue(requestId)).toBe(1);
    expect(await skipsOf(requestId)).toEqual({ limit: TEACHER_DAILY_PICTURES });
  });

  it("notes the app's limit when that is the one reached", async () => {
    const { requestId } = await seed();
    await spend(USER_B, APP_DAILY_PICTURES);
    expect(await enqueue(requestId)).toBe(0);
    expect(await skipsOf(requestId)).toEqual({ appFull: true });
  });

  it("says only that the app's cap is full, with no number, to a card or a job", async () => {
    const { requestId, ids } = await seed();
    const jobId = await queued(requestId);
    await spend(USER_B, APP_DAILY_PICTURES);
    const { progress, run } = setup();
    expect(await run(jobId)).toBe("appLimit");
    expect(progress.at(-1)).not.toHaveProperty("limit");
    expect(await skipsOf(requestId)).toEqual({ appFull: true });
    await database.db.update(jobs).set({ status: "succeeded" });
    expect(await ask(ids[0])).toEqual({ ok: false, error: "appLimit" });
  });

  it("notes that pictures are unavailable without a token", async () => {
    const { requestId } = await seed();
    expect(await enqueue(requestId, false)).toBe(0);
    expect(await skipsOf(requestId)).toEqual({ unavailable: true });
  });

  it("notes nothing when every picture fits", async () => {
    const fits = await seed();
    await enqueue(fits.requestId);
    expect(await skipsOf(fits.requestId)).toBeNull();
  });

  const approveAll = async () => {
    for (const { id } of await database.db.select().from(questions)) {
      const [current] = await versionsOf(id);
      await database.db
        .update(questions)
        .set({ status: "approved", approvedVersionId: current.id, approvedAt: NOW })
        .where(eq(questions.id, id));
    }
  };

  it.each([true, false])(
    "notes a story with nothing to draw (pictures available: %s)",
    async (available) => {
      const { requestId } = await seed(["Hitunglah $1 + 1$."]);
      expect(await enqueue(requestId, available)).toBe(0);
      expect(await skipsOf(requestId)).toEqual({ noScene: true });
    },
  );

  it("notes a question approved before its picture was queued", async () => {
    const { requestId } = await seed();
    await approveAll();
    expect(await enqueue(requestId)).toBe(0);
    expect(await skipsOf(requestId)).toEqual({ decided: true });
  });

  it("notes a question approved before its picture was drawn", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    await approveAll();
    const { draw, run } = setup();
    expect(await run(jobId)).toBe("skipped");
    expect(draw).not.toHaveBeenCalled();
    expect(await skipsOf(requestId)).toEqual({ decided: true });
  });

  it("notes a question approved while its picture was being drawn", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    const { run } = setup(
      vi.fn(async () => {
        await approveAll();
        return { ok: true as const, data: picture };
      }),
    );
    expect(await run(jobId)).toBe("skipped");
    expect(await skipsOf(requestId)).toEqual({ decided: true });
  });

  const queued = async (requestId: string) => {
    await enqueue(requestId);
    return (await pictureJobs())[0].id;
  };

  it.each(["unavailable", "failed", "invalid"] as const)(
    "notes a job the provider answered with %s",
    async (error) => {
      const { requestId } = await seed();
      const jobId = await queued(requestId);
      const { run } = setup(
        vi.fn(() => Promise.resolve({ ok: false as const, error })) as never,
      );
      await run(jobId);
      expect(await skipsOf(requestId)).toEqual({ unavailable: true });
    },
  );

  // postgres.js JSON-encodes a string bound straight to jsonb, which stores the note as a string
  // inside an array that nothing can read. PGlite does not, so the binding itself is checked.
  it("binds the note as text before making it jsonb", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    const statements = vi.spyOn(database.client, "query");
    await setup(
      vi.fn(() =>
        Promise.resolve({ ok: false as const, error: "failed" as const }),
      ) as never,
    ).run(jobId);
    const update = statements.mock.calls
      .map(([statement]) => statement)
      .find((statement) => statement.startsWith('update "generation_requests"'));
    statements.mockRestore();
    expect(update).toMatch(/\|\| \$\d+::text::jsonb/);
  });

  it("notes a job that found the cap full, keeping an earlier note", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    await database.db
      .update(generationRequests)
      .set({ pictureSkips: { unavailable: true } })
      .where(eq(generationRequests.id, requestId));
    await spend(USER_A, TEACHER_DAILY_PICTURES);
    await setup().run(jobId);
    expect(await skipsOf(requestId)).toEqual({
      unavailable: true,
      limit: TEACHER_DAILY_PICTURES,
    });
  });

  it("replaces a note that was stored as something other than an object", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    await database.db
      .update(generationRequests)
      .set({ pictureSkips: ['{"unavailable":true}'] as never })
      .where(eq(generationRequests.id, requestId));
    await spend(USER_A, TEACHER_DAILY_PICTURES);
    await setup().run(jobId);
    expect(await skipsOf(requestId)).toEqual({ limit: TEACHER_DAILY_PICTURES });
  });

  it("notes a picture that could not be stored, on the last attempt only", async () => {
    const { requestId } = await seed();
    const jobId = await queued(requestId);
    const { store, run } = setup();
    store.put = () => Promise.reject(new Error("down"));
    await expect(run(jobId)).rejects.toThrow("down");
    expect(await skipsOf(requestId)).toBeNull();
    await database.db.update(jobs).set({ attempts: 1 }).where(eq(jobs.id, jobId));
    await expect(run(jobId)).rejects.toThrow("down");
    expect(await skipsOf(requestId)).toEqual({ unavailable: true });
  });

  it("notes nothing for a picture the teacher asked for, or a rejected question", async () => {
    const { requestId, ids } = await seed();
    const failing = () =>
      setup(
        vi.fn(() =>
          Promise.resolve({ ok: false as const, error: "failed" as const }),
        ) as never,
      );
    await failing().run(await jobFor(ids[0]));
    expect(await skipsOf(requestId)).toBeNull();

    const jobId = await queued(requestId);
    await database.db.update(questions).set({ status: "archived" });
    await failing().run(jobId);
    expect(await skipsOf(requestId)).toBeNull();
  });
});

describe("a replacement queued before the question was saved", () => {
  it("is dropped, uncharged, once the question is in the bank", async () => {
    const [id] = (await seed()).ids;
    const first = setup();
    await first.run(await jobFor(id));
    const asked = await requestPicture(db(), {
      ownerId: USER_A,
      questionId: id,
      now: NOW,
      replace: true,
      available: () => true,
    });
    if (!asked.ok) throw new Error(JSON.stringify(asked.error));
    const { currentVersionId } = await questionOf(id);
    await database.db
      .update(questions)
      .set({
        status: "approved",
        approvedVersionId: currentVersionId,
        approvedAt: NOW,
        bankedAt: NOW,
      })
      .where(eq(questions.id, id));
    const charged = (await database.db.select().from(usageEvents)).length;

    const { draw, run } = setup();
    expect(await run(asked.data.jobId)).toBe("skipped");
    expect(draw).not.toHaveBeenCalled();
    expect(await database.db.select().from(usageEvents)).toHaveLength(charged);
    expect((await questionOf(id)).currentVersionId).toBe(currentVersionId);
  });
});
