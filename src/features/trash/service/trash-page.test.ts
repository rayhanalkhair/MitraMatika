import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assessments,
  folders,
  materials,
  questions,
  schoolTemplates,
  solverSessions,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { seedCurriculum, type AnyDb } from "@/features/generation";
import { seedBankedQuestions } from "@/features/assessments/test-support";
import { seedFolder, seedMaterial } from "@/features/materials/fixtures/library";
import { seedSession } from "@/features/solver/test-support";
import { clearTrashTables } from "../db-test-support";
import { TRASH_PAGE_SIZE, trashQuerySchema } from "../schema/trash-query";
import { getTrashPage, type TrashEntry } from "./trash-page";

let database: TestDatabase;
const db = () => database.db as unknown as AnyDb;
const NOW = new Date("2026-11-20T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  await clearTrashTables(database);
  await database.db.delete(materials);
  await database.db.delete(folders);
  await database.db.delete(solverSessions);
});

const trashed = (deletedAt: Date) => ({
  deletedAt,
  purgeAfter: new Date(deletedAt.getTime() + 30 * DAY_MS),
});
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

const page = (params: Record<string, string> = {}, ownerId = USER_A) =>
  getTrashPage(db(), { ownerId, now: NOW, query: trashQuerySchema.parse(params) });

const nameOf = (entry: TrashEntry): string => {
  switch (entry.kind) {
    case "question":
      return entry.item.stemExcerptMd;
    case "assessment":
    case "material":
      return entry.item.title;
    case "template":
    case "folder":
      return entry.item.name;
    case "solver_session":
      return entry.item.excerptMd;
  }
};

/** One trashed row of every kind, `question` the newest and `solver_session` the oldest. */
async function seedEveryKind(ownerId = USER_A) {
  const curriculum = await seedCurriculum(database.db);
  const [questionId] = await seedBankedQuestions(database, {
    ownerId,
    count: 1,
    curriculum,
  });
  await database.db
    .update(questions)
    .set(trashed(ago(1)))
    .where(eq(questions.id, questionId));
  await database.db.insert(assessments).values({
    ownerId,
    title: "Ulangan Aljabar",
    kind: "latihan",
    grade: 8,
    ...trashed(ago(2)),
  });
  await database.db.insert(schoolTemplates).values({
    ownerId,
    name: "Kop sekolah",
    schoolName: "SMP Harapan",
    ...trashed(ago(3)),
  });
  await seedMaterial(database, { ownerId, title: "Buku Geometri", ...trashed(ago(4)) });
  await seedFolder(database, { ownerId, name: "Arsip 100%", ...trashed(ago(5)) });
  await seedSession(db(), {
    ownerId,
    text: "Hitung luas lingkaran.",
    deletedAt: ago(6),
  });
}

describe("getTrashPage", () => {
  it("lists every kind in one list, newest deleted first, with what each row needs", async () => {
    await seedEveryKind();
    const list = await page();
    expect(list.entries.map((entry) => entry.kind)).toEqual([
      "question",
      "assessment",
      "template",
      "material",
      "folder",
      "solver_session",
    ]);
    expect(list).toMatchObject({ total: 6, trashed: 6, page: 1, pageCount: 1 });
    expect(list.entries[0].item).toMatchObject({
      daysLeft: 29,
      versionCount: 1,
      pinnedBy: [],
    });
    expect(list.entries[2].item).toMatchObject({ usedBy: [], hasLogo: false });
  });

  it("shows only the owner's trash", async () => {
    await seedEveryKind(USER_B);
    expect(await page()).toMatchObject({ entries: [], total: 0, trashed: 0 });
  });

  it("can put the rows closest to being purged first", async () => {
    await seedEveryKind();
    const list = await page({ sort: "soonest" });
    expect(list.entries[0].kind).toBe("solver_session");
    expect(list.entries.at(-1)?.kind).toBe("question");
  });

  it("filters by kind and counts what is kept against the whole trash", async () => {
    await seedEveryKind();
    const list = await page({ kind: "material" });
    expect(list.entries.map(nameOf)).toEqual(["Buku Geometri"]);
    expect(list).toMatchObject({ total: 1, trashed: 6 });
  });

  it.each([
    ["aljabar", "assessment"],
    ["harapan", "template"],
    ["kop", "template"],
    ["geometri", "material"],
    ["100%", "folder"],
    ["lingkaran", "solver_session"],
  ])("finds %s by name", async (q, kind) => {
    await seedEveryKind();
    expect((await page({ q })).entries.map((entry) => entry.kind)).toEqual([kind]);
  });

  it("finds a question by its text", async () => {
    await seedEveryKind();
    const [question] = (await page({ kind: "question" })).entries;
    const word = nameOf(question).split(" ")[0];
    expect((await page({ q: word, kind: "question" })).total).toBe(1);
    expect((await page({ q: "tidak ada", kind: "question" })).total).toBe(0);
  });

  it("finds a solved problem by what was typed, not only by its formulas", async () => {
    await seedSession(db(), {
      ownerId: USER_A,
      text: "Sederhanakan 3/4.",
      confirmedMd: "Sederhanakan $\\frac{3}{4}$.",
      deletedAt: ago(1),
    });
    expect((await page({ q: "3/4" })).total).toBe(1);
    expect((await page({ q: "frac{3}" })).total).toBe(1);
  });

  it("filters by the day of deletion, in Jakarta time", async () => {
    // 23.30 on the 10th and 00.30 on the 11th in Jakarta.
    await seedFolder(database, {
      ownerId: USER_A,
      name: "Sepuluh",
      ...trashed(new Date("2026-11-10T16:30:00.000Z")),
    });
    await seedFolder(database, {
      ownerId: USER_A,
      name: "Sebelas",
      ...trashed(new Date("2026-11-10T17:30:00.000Z")),
    });
    expect((await page({ to: "2026-11-10" })).entries.map(nameOf)).toEqual(["Sepuluh"]);
    expect((await page({ from: "2026-11-11" })).entries.map(nameOf)).toEqual(["Sebelas"]);
  });

  it("cuts the list into pages and lands on the last page that exists", async () => {
    expect(TRASH_PAGE_SIZE).toBe(10);
    for (let n = 1; n <= TRASH_PAGE_SIZE + 1; n += 1) {
      await seedFolder(database, {
        ownerId: USER_A,
        name: `Folder ${String(n)}`,
        ...trashed(new Date(NOW.getTime() - n * 1000)),
      });
    }
    const first = await page();
    expect(first.entries).toHaveLength(TRASH_PAGE_SIZE);
    expect(first).toMatchObject({ total: TRASH_PAGE_SIZE + 1, pageCount: 2 });
    const second = await page({ page: "2" });
    expect(second.entries.map(nameOf)).toEqual([`Folder ${String(TRASH_PAGE_SIZE + 1)}`]);
    expect(await page({ page: "9" })).toMatchObject({ page: 2 });
  });
});

describe("trashQuerySchema", () => {
  it("drops what does not parse", () => {
    expect(
      trashQuerySchema.parse({
        kind: "exam",
        from: "2026-02-31",
        sort: "oldest",
        page: "-1",
        q: "   ",
      }),
    ).toEqual({ sort: "newest", page: 1 });
  });
});
