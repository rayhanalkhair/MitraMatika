import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  holder: { db: {} },
}));

vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: mocks.authorizeAction,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => mocks.holder.db }));

import { seedMaterial, seedPages } from "@/features/materials/fixtures/library";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { logger } from "@/lib/logger";
import { seedCurriculum } from "../service/test-support";
import { findMaterialTopicAction } from "./find-material-topic";

let database: TestDatabase;
let materialId: string;

const signIn = (userId: string) =>
  mocks.authorizeAction.mockResolvedValue({
    ok: true,
    data: { status: "allowed", userId, email: "t@example.test", displayName: null },
  });

beforeAll(async () => {
  database = await createTestDatabase();
  mocks.holder.db = database.db;
  await seedCurriculum(database.db);
  materialId = await seedMaterial(database, { ownerId: USER_A, pageCount: 1 });
  await seedPages(database, {
    ownerId: USER_A,
    materialId,
    texts: ["SPLDV: sistem persamaan linear dua variabel."],
  });
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  await database.client.close();
});

beforeEach(() => {
  signIn(USER_A);
});

const selection = () => ({ materialId, scope: "all" });

describe("findMaterialTopicAction", () => {
  it("returns only the topic's key, title and elemen, read under the teacher's rules", async () => {
    expect(await findMaterialTopicAction(selection(), 8)).toEqual({
      ok: true,
      topic: { stableKey: "spldv", title: "SPLDV", element: "Aljabar" },
    });
  });

  it("answers another teacher's material like an unknown one", async () => {
    const unknown = await findMaterialTopicAction(
      {
        materialId: "99999999-9999-4999-8999-999999999999",
        scope: "all",
      },
      8,
    );
    signIn(USER_B);
    expect(await findMaterialTopicAction(selection(), 8)).toEqual(unknown);
    expect(unknown).toEqual({ ok: false, reason: "none" });
  });

  it("refuses a signed-out caller and a selection that is not one", async () => {
    expect(await findMaterialTopicAction({ materialId: "x", scope: "all" }, 8)).toEqual({
      ok: false,
      reason: "invalid",
    });
    mocks.authorizeAction.mockResolvedValue({ ok: false, error: "unauthenticated" });
    expect(await findMaterialTopicAction(selection(), 8)).toEqual({
      ok: false,
      reason: "signed_out",
    });
  });

  it("looks only in the grade it is given, and refuses one that is not a grade", async () => {
    expect(await findMaterialTopicAction(selection(), 7)).toEqual({
      ok: false,
      reason: "none",
    });
    for (const grade of [6, undefined]) {
      expect(await findMaterialTopicAction(selection(), grade)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("logs a failure without the page text", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mocks.holder.db = {
      transaction: () => Promise.reject(new Error("rahasia isi halaman")),
    };
    expect(await findMaterialTopicAction(selection(), 8)).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("rahasia");
    mocks.holder.db = database.db;
    log.mockRestore();
  });
});
