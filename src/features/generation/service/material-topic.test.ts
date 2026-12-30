import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createCurriculumRepository,
  writeSeed,
  type CurriculumSeed,
} from "@/features/curriculum";
import { seedMaterial, seedPages } from "@/features/materials/fixtures/library";
import { materialPages, materials, materialSections } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { MaterialSelection } from "../schema/material-selection";
import { findMaterialTopic } from "./material-topic";
import type { AnyDb } from "./persist";
import { makeSeed } from "./test-support";

let database: TestDatabase;
let db: AnyDb;
const topicIds: Record<string, string> = {};

const topic = (stableKey: string, title: string, sortOrder: number, grade = 8) => ({
  stableKey,
  grade: grade as 7 | 8,
  elementCode: "aljabar",
  title,
  scopeNotes: title,
  sourceRef: `ref-${stableKey}`,
  sortOrder,
  objectives: [{ code: `TP-${stableKey}`, text: title, sourceRef: "r" }],
});

const seed: CurriculumSeed = {
  ...makeSeed("v1"),
  topics: [
    topic("spldv", "SPLDV", 1),
    topic("pythagoras", "Teorema Pythagoras", 2),
    topic("peluang", "Peluang", 3),
    topic("aritmetika", "Aritmetika Sosial", 4, 7),
  ],
};

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  await writeSeed(database.db, seed, { activate: true });
  const curriculum = createCurriculumRepository(database.db);
  for (const { stableKey, grade } of seed.topics) {
    const found = await curriculum.getTopic({ grade, stableKey });
    topicIds[stableKey] = found!.id;
  }
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  await database.client.close();
});

beforeEach(async () => {
  await database.db.delete(materialSections);
  await database.db.delete(materialPages);
  await database.db.delete(materials);
});

const PLAIN = "Latihan untuk dikerjakan di rumah.";

async function material(texts: string[], ownerId = USER_A) {
  const materialId = await seedMaterial(database, { ownerId, pageCount: texts.length });
  await seedPages(database, { ownerId, materialId, texts });
  return materialId;
}

async function chapter(
  materialId: string,
  pageStart: number,
  pageEnd: number,
  key: string | null,
  parentId: string | null = null,
) {
  const [row] = await database.db
    .insert(materialSections)
    .values({
      ownerId: USER_A,
      materialId,
      title: "Bab",
      pageStart,
      pageEnd,
      parentId,
      kind: parentId ? "section" : "chapter",
      topicId: key ? topicIds[key] : null,
    })
    .returning({ id: materialSections.id });
  return row.id;
}

const find = (selection: MaterialSelection, ownerId = USER_A, grade: 7 | 8 | 9 = 8) =>
  findMaterialTopic(db, { ownerId, selection, grade });
const all = (materialId: string, grade: 7 | 8 | 9 = 8) =>
  find({ materialId, scope: "all" }, USER_A, grade);

describe("findMaterialTopic", () => {
  // Matching the text takes time on every page, so a long selection is read in even steps.
  it("matches an even sample of a long selection, up to its end", async () => {
    // Of 200 pages every second one is read: the odd places count for nothing.
    const texts = Array.from({ length: 200 }, (_, i): string =>
      i % 2 ? "Peluang." : PLAIN,
    );
    texts[198] = "Teorema Pythagoras.";
    expect((await all(await material(texts)))?.stableKey).toBe("pythagoras");
  });

  it("does not guess from the text when the linked chapters belong to another grade", async () => {
    const id = await material(["Teorema Pythagoras pada segitiga siku-siku."]);
    await chapter(id, 1, 1, "aritmetika");
    expect(await all(id)).toBeNull();
    expect((await all(id, 7))?.stableKey).toBe("aritmetika");
  });

  it("takes the topic most allowed pages are linked to", async () => {
    const id = await material([PLAIN, PLAIN, PLAIN]);
    await chapter(id, 1, 1, "spldv");
    await chapter(id, 2, 3, "pythagoras");
    expect(await all(id)).toEqual({
      stableKey: "pythagoras",
      title: "Teorema Pythagoras",
      element: "Aljabar",
    });
  });

  it("breaks a tie with the earliest page", async () => {
    const id = await material([PLAIN, PLAIN]);
    await chapter(id, 2, 2, "spldv");
    await chapter(id, 1, 1, "peluang");
    expect((await all(id))?.stableKey).toBe("peluang");
  });

  it("counts only the pages the selection allows", async () => {
    const id = await material([PLAIN, PLAIN, PLAIN]);
    await chapter(id, 1, 2, "spldv");
    await chapter(id, 3, 3, "peluang");
    const found = await find({ materialId: id, scope: "pages", pages: [3] });
    expect(found?.stableKey).toBe("peluang");
  });

  it("gives a subsection without a topic its chapter's", async () => {
    const id = await material([PLAIN, PLAIN]);
    const parent = await chapter(id, 1, 2, "peluang");
    await chapter(id, 1, 2, null, parent);
    expect((await all(id))?.stableKey).toBe("peluang");
  });

  it("ignores a linked topic outside the chosen grade", async () => {
    const id = await material([PLAIN, PLAIN, "Peluang sebuah kejadian."]);
    await chapter(id, 1, 2, "aritmetika");
    await chapter(id, 3, 3, "peluang");
    expect((await all(id))?.stableKey).toBe("peluang");
  });

  it("looks among the topics of the chosen grade, linked or matched", async () => {
    const linked = await material([PLAIN, PLAIN, PLAIN]);
    await chapter(linked, 1, 2, "peluang");
    await chapter(linked, 3, 3, "aritmetika");
    expect((await all(linked, 7))?.stableKey).toBe("aritmetika");
    const text = await material(["Teorema Pythagoras dan aritmetika sosial."]);
    expect((await all(text, 7))?.stableKey).toBe("aritmetika");
    expect(await all(text, 9)).toBeNull();
  });

  it("without a link, takes the topic the pages' text matches best", async () => {
    const id = await material([
      "Teorema Pythagoras pada segitiga. Teorema Pythagoras menghitung sisi.",
      "Contoh teorema Pythagoras.",
    ]);
    expect((await all(id))?.stableKey).toBe("pythagoras");
  });

  it("gives none when no topic passes the relevance floor", async () => {
    const id = await material([PLAIN]);
    expect(await all(id)).toBeNull();
  });

  it("answers another teacher's material like an unknown one", async () => {
    const theirs = await material(["Teorema Pythagoras."], USER_B);
    expect(await find({ materialId: theirs, scope: "all" }, USER_A)).toBeNull();
    expect(await all("99999999-9999-4999-8999-999999999999")).toBeNull();
    const own = await find({ materialId: theirs, scope: "all" }, USER_B);
    expect(own?.stableKey).toBe("pythagoras");
  });

  it("gives none for pages that do not exist", async () => {
    const id = await material(["Teorema Pythagoras."]);
    expect(await find({ materialId: id, scope: "pages", pages: [9] })).toBeNull();
  });
});
