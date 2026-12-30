import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  holder: { db: {}, userId: "" },
  redirect: vi.fn((path: string): never => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: () =>
    Promise.resolve({
      ok: true,
      data: { status: "allowed", userId: mocks.holder.userId },
    }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => mocks.holder.db }));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: vi.fn() }));

import { bankQuerySchema, getBankList } from "@/features/bank";
import { writeSeed, type CurriculumSeed } from "@/features/curriculum";
import { resetE2eAi, setScenario } from "@/lib/ai/e2e/control";
import { createRuntimeGateway } from "@/lib/ai/runtime";
import { generationRequests, jobs, questions } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { TokenBudget } from "@/lib/ai";
import { createGenerateBatchHandler } from "../service/generate-batch";
import type { AnyDb } from "../service/persist";
import {
  createRegenerateQuestionHandler,
  requestRegeneration,
} from "../service/regenerate";
import { generationParamsSchema } from "../service/request-params";
import { buildContext, makeSeed } from "../service/test-support";
import {
  bankApprovedAction,
  createGenerationRequestAction,
  decideQuestionsAction,
} from "./create-request";

let database: TestDatabase;
const db = () => database.db as unknown as AnyDb;

const topic = (stableKey: string, grade: 7 | 8 | 9) => ({
  ...makeSeed("v1").topics[0],
  stableKey,
  grade,
  title: stableKey,
});

const seed: CurriculumSeed = {
  ...makeSeed("v1"),
  topics: [topic("bilangan", 7), topic("pythagoras", 8), topic("spldv", 9)],
};

beforeAll(async () => {
  database = await createTestDatabase();
  mocks.holder.db = database.db;
  mocks.holder.userId = USER_A;
  await writeSeed(database.db, seed, { activate: true });
  vi.stubEnv("E2E_FAKE_AI", "1");
  vi.stubEnv("NODE_ENV", "development");
  resetE2eAi();
  setScenario("valid");
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  vi.unstubAllEnvs();
  resetE2eAi();
  await database.client.close();
});

const form = (grade: string, topicKey: string) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    grade,
    topic: topicKey,
    count: "1",
    difficulty: "sedang",
  })) {
    data.append(name, value);
  }
  return data;
};

describe("a grade other than 8, from the request to the bank", () => {
  it.each([
    ["7", "spldv"],
    ["8", "bilangan"],
    ["9", "pythagoras"],
  ])(
    "refuses, for grade %s, the topic %s of another grade with the topic error",
    async (grade, topicKey) => {
      expect(await createGenerationRequestAction({}, form(grade, topicKey))).toEqual({
        fieldErrors: { topic: "topicUnknown" },
      });
      expect(await database.db.select().from(generationRequests)).toEqual([]);
    },
  );

  it(
    "writes, banks, filters and regenerates a Kelas 7 question as Kelas 7",
    async () => {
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

      await expect(
        createGenerationRequestAction({}, form("7", "bilangan")),
      ).rejects.toThrow("NEXT_REDIRECT");
      const [request] = await database.db.select().from(generationRequests);
      expect(generationParamsSchema.parse(request.params).grade).toBe(7);

      const generated = await createGenerateBatchHandler({
        db: database.db,
        createGateway,
      })(await buildContext(database.db, request.jobId!, { now: new Date() }));
      expect(generated.kind).toBe("done");
      await database.db.update(jobs).set({ status: "succeeded" });

      const [question] = await database.db.select().from(questions);
      expect(question.grade).toBe(7);
      const decided = await decideQuestionsAction({
        action: "approve",
        items: [
          {
            questionId: question.id,
            versionId: question.currentVersionId,
            rowVersion: question.rowVersion,
          },
        ],
      });
      expect(decided).toMatchObject({ results: [{ ok: true }] });
      expect(await bankApprovedAction({ requestId: request.id })).toEqual({
        ok: true,
        saved: 1,
      });

      const listed = async (grade: string) =>
        (
          await getBankList(db(), {
            ownerId: USER_A,
            query: bankQuerySchema.parse({ grade }),
          })
        ).total;
      expect(await listed("7")).toBe(1);
      expect(await listed("8")).toBe(0);

      prompts.length = 0;
      const queued = await requestRegeneration(db(), {
        ownerId: USER_A,
        questionId: question.id,
        hint: null,
        now: new Date(),
      });
      if (!queued.ok) throw new Error(`refused: ${queued.error.reason}`);
      const regenerated = await createRegenerateQuestionHandler({
        db: db(),
        createGateway,
      })(await buildContext(database.db, queued.data.jobId, { now: new Date() }));

      expect(regenerated).toMatchObject({ kind: "done", progress: { step: "saved" } });
      expect(prompts[0]).toContain("untuk kelas 7 SMP");
      const [after] = await database.db
        .select()
        .from(questions)
        .where(eq(questions.id, question.id));
      expect(after.currentVersionId).not.toBe(question.currentVersionId);
      expect(after.grade).toBe(7);
      expect(await listed("7")).toBe(1);
    },
    DB_TEST_TIMEOUT,
  );
});
