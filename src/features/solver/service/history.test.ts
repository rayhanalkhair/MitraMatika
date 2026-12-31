import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { createJobQueue } from "@/lib/jobs/queue";
import { HISTORY_PAGE_SIZE, historyQuerySchema } from "../schema/history-query";
import { SOLVE_PROBLEM_JOB } from "../schema/solver";
import { seedSession, seedSolution } from "../test-support";
import type { SolverDb } from "./quota";
import { getSessionHistory } from "./sessions";

let database: TestDatabase;
const db = () => database.db as unknown as SolverDb;
const NOW = new Date("2026-11-20T03:00:00.000Z");

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  await database.db.execute(sql`truncate jobs, solver_sessions restart identity cascade`);
});

const history = (params: Record<string, string> = {}, ownerId = USER_A) =>
  getSessionHistory(db(), { ownerId, query: historyQuerySchema.parse(params) });

const texts = async (params: Record<string, string> = {}) =>
  (await history(params)).items.map((item) => item.excerptMd);

const seed = (
  input: Omit<Parameters<typeof seedSession>[1], "ownerId"> & { ownerId?: string },
) => seedSession(db(), { ownerId: USER_A, ...input });

describe("historyQuerySchema", () => {
  it("drops what it cannot read and starts at page 1", () => {
    expect(
      historyQuerySchema.parse({
        status: "nope",
        kind: "video",
        from: "2026-02-31",
        q: "   ",
        page: "-2",
      }),
    ).toEqual({ page: 1 });
  });
});

describe("getSessionHistory", () => {
  it("pages the owner's sessions newest first, without trashed or unfinished ones", async () => {
    expect(HISTORY_PAGE_SIZE).toBe(10);
    for (let i = 0; i < HISTORY_PAGE_SIZE + 2; i += 1) {
      await seed({
        text: `Soal ${String(i)}`,
        createdAt: new Date(NOW.getTime() + i * 60_000),
      });
    }
    await seed({ text: "Dibuang", deletedAt: NOW });
    await seed({ inputKind: "photo", status: "pending" });
    await seed({ ownerId: USER_B, text: "Milik B" });

    const first = await history();
    expect(first).toMatchObject({
      total: HISTORY_PAGE_SIZE + 2,
      page: 1,
      pageCount: 2,
    });
    expect(first.items).toHaveLength(HISTORY_PAGE_SIZE);
    expect(first.items[0].excerptMd).toBe(`Soal ${String(HISTORY_PAGE_SIZE + 1)}`);
    expect(await texts({ page: "2" })).toEqual(["Soal 1", "Soal 0"]);
    // A page past the end shows the last one.
    expect(await history({ page: "99" })).toMatchObject({ page: 2 });
    expect((await history({}, USER_B)).total).toBe(1);
  });

  it("searches the typed text and the stored formulas, with wildcards taken literally", async () => {
    await seed({ text: "x^2 = 4", confirmedMd: "$x^2 = 4$" });
    await seed({ text: "Diskon 50% harga" });
    await seed({
      inputKind: "photo",
      status: "needs_confirmation",
      extractedMd: "Keliling persegi",
    });
    await seed({ ownerId: USER_B, text: "Keliling milik B" });

    expect(await texts({ q: "x^2 = 4" })).toEqual(["$x^2 = 4$"]);
    expect(await texts({ q: "keliling" })).toEqual(["Keliling persegi"]);
    expect(await texts({ q: "%" })).toEqual(["Diskon 50% harga"]);
    expect(await history({ q: "tidak ada" })).toMatchObject({
      total: 0,
      page: 1,
      pageCount: 1,
      items: [],
    });
  });

  it("filters by status as shown, so a run that died counts as not solved", async () => {
    const alive = await seed({ text: "Hidup", status: "ready" });
    await createJobQueue(database.db).enqueue({
      ownerId: USER_A,
      type: SOLVE_PROBLEM_JOB,
      payload: { sessionId: alive, after: 0, counted: true },
    });
    await seed({ text: "Mati", status: "ready" });
    await seed({ text: "Gagal", status: "failed" });
    await seed({ text: "Selesai", status: "solved" });
    await seed({
      inputKind: "photo",
      status: "needs_confirmation",
      extractedMd: "Cek",
    });
    await seed({ inputKind: "file", status: "extracting", extractedMd: "Macet" });

    expect(await texts({ status: "solving" })).toEqual(["Hidup"]);
    expect((await texts({ status: "failed" })).sort()).toEqual([
      "Gagal",
      "Macet",
      "Mati",
    ]);
    expect(await texts({ status: "solved" })).toEqual(["Selesai"]);
    expect(await texts({ status: "confirm" })).toEqual(["Cek"]);
    expect(await texts({ status: "reading" })).toEqual([]);
  });

  it("filters by kind and by the Jakarta days the problem was sent", async () => {
    await seed({ text: "Kemarin", createdAt: new Date("2026-11-19T16:59:00.000Z") });
    await seed({ text: "Hari ini", createdAt: new Date("2026-11-19T17:00:00.000Z") });
    await seed({
      inputKind: "file",
      status: "solved",
      confirmedMd: "Gambar",
      createdAt: NOW,
    });

    expect(await texts({ kind: "photo" })).toEqual(["Gambar"]);
    expect(await texts({ kind: "text" })).toEqual(["Hari ini", "Kemarin"]);
    expect(await texts({ from: "2026-11-20" })).toEqual(["Gambar", "Hari ini"]);
    expect(await texts({ to: "2026-11-19" })).toEqual(["Kemarin"]);
  });

  it("carries the newest solution's verification", async () => {
    const id = await seed({ text: "Ada", status: "solved" });
    await seedSolution(db(), { ownerId: USER_A, sessionId: id, method: "Langsung" });
    expect((await history()).items[0]).toMatchObject({
      id,
      inputKind: "text",
      status: "solved",
      verificationStatus: "belum_dapat_diverifikasi",
    });
  });
});
