import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEED_FILE,
  describeTarget,
  formatResult,
  parseSeedArgs,
} from "./seed-cli";
import type { WriteSeedResult } from "./seed-writer";

describe("parseSeedArgs", () => {
  it("uses the three-grade file and no flags by default", () => {
    expect(DEFAULT_SEED_FILE).toBe("data/curriculum/fase-d-v2.json");
    expect(parseSeedArgs([])).toEqual({
      ok: true,
      data: {
        file: DEFAULT_SEED_FILE,
        activate: false,
        dryRun: false,
        withActivation: false,
      },
    });
  });

  it("reads a dry run that includes the activation", () => {
    expect(parseSeedArgs(["--dry-run", "--with-activation"])).toMatchObject({
      ok: true,
      data: { dryRun: true, withActivation: true, activate: false },
    });
  });

  it("reads each flag", () => {
    expect(parseSeedArgs(["--activate"])).toMatchObject({
      ok: true,
      data: { activate: true },
    });
    expect(parseSeedArgs(["--dry-run"])).toMatchObject({
      ok: true,
      data: { dryRun: true },
    });
    expect(parseSeedArgs(["--file", "data/x.json"])).toMatchObject({
      ok: true,
      data: { file: "data/x.json" },
    });
  });

  it("accepts flags in any order", () => {
    expect(parseSeedArgs(["--file", "a.json", "--dry-run"])).toMatchObject({
      ok: true,
      data: { file: "a.json", dryRun: true },
    });
  });

  it.each([
    [["--file"], /--file/],
    [["--file", "--activate"], /--file/],
    [["--bogus"], /--bogus/],
    [["positional"], /positional/],
    [["--activate", "--dry-run"], /--dry-run/],
    [["--with-activation"], /--with-activation.*--dry-run/],
  ])("rejects %j with a usage message", (argv, pattern) => {
    const result = parseSeedArgs(argv);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(pattern);
  });
});

describe("describeTarget", () => {
  it("shows host and database only, never credentials", () => {
    const text = describeTarget(
      "postgresql://postgres.abc:s3cret@ep-x-pooler.ap-southeast-1.aws.neon.tech:5432/postgres",
    );
    expect(text).toContain("ep-x-pooler.ap-southeast-1.aws.neon.tech");
    expect(text).toContain("postgres");
    expect(text).not.toContain("s3cret");
    expect(text).not.toContain("postgres.abc");
  });

  it("does not leak anything for an unparsable URL", () => {
    const text = describeTarget("not a url with s3cret");
    expect(text).not.toContain("s3cret");
  });
});

const result = (over: Partial<WriteSeedResult> = {}): WriteSeedResult => ({
  versionCode: "kurikulum-merdeka-fase-d-2025",
  versionStatus: "draft",
  created: { versions: 1, elements: 5, topics: 8, objectives: 16 },
  updated: { versions: 0, elements: 0, topics: 0, objectives: 0 },
  deleted: { versions: 0, elements: 0, topics: 0, objectives: 0 },
  activated: false,
  archivedVersions: [],
  moved: null,
  unchanged: false,
  ...over,
});

describe("formatResult", () => {
  it("lists the version, status and what was created", () => {
    const text = formatResult(result(), { dryRun: false }).join("\n");
    expect(text).toContain("kurikulum-merdeka-fase-d-2025");
    expect(text).toMatch(/draft/i);
    expect(text).toMatch(/8/);
    expect(text).toMatch(/16/);
  });

  it("says nothing changed for an unchanged re-run", () => {
    const text = formatResult(
      result({
        unchanged: true,
        created: { versions: 0, elements: 0, topics: 0, objectives: 0 },
      }),
      { dryRun: false },
    ).join("\n");
    expect(text).toMatch(/tidak ada perubahan/i);
  });

  it("flags a dry run prominently", () => {
    const text = formatResult(result(), { dryRun: true }).join("\n");
    expect(text).toMatch(/uji coba|dry-run/i);
    expect(text).toMatch(/tidak ada yang ditulis|tidak disimpan/i);
  });

  it("names activation and archived versions", () => {
    const text = formatResult(
      result({ versionStatus: "active", activated: true, archivedVersions: ["lama-v1"] }),
      { dryRun: false },
    ).join("\n");
    expect(text).toMatch(/aktif/i);
    expect(text).toContain("lama-v1");
  });
});

describe("formatResult with saved data to move", () => {
  const moved: WriteSeedResult["moved"] = [
    {
      from: { versionCode: "lama-v1", grade: 8, stableKey: "lingkaran" },
      to: { grade: 9, stableKey: "lingkaran" },
      questions: 4,
      chapters: 2,
      proposals: 1,
    },
  ];
  const activated = result({
    versionStatus: "active",
    activated: true,
    archivedVersions: ["lama-v1"],
    moved,
  });
  const line =
    "- lama-v1 kelas 8 lingkaran -> kelas 9 lingkaran: 4 soal, 2 bab materi, 1 usulan struktur";

  it("counts, per old topic and its successor, what an activation moved", () => {
    const lines = formatResult(activated, { dryRun: false });
    expect(lines).toContain("Data tersimpan yang dipindahkan:");
    expect(lines).toContain(line);
  });

  it("says what would happen on a dry run, never that it did", () => {
    const text = formatResult(activated, { dryRun: true }).join("\n");
    expect(text).toContain("Data tersimpan yang akan dipindahkan:");
    expect(text).toContain(line);
    expect(text).toContain("akan menjadi AKTIF");
    expect(text).toContain("akan diarsipkan: lama-v1");
    expect(text).not.toContain("sekarang AKTIF");
  });

  it("says so when an activation has nothing to move", () => {
    expect(
      formatResult(result({ versionStatus: "active", unchanged: true, moved: [] }), {
        dryRun: false,
      }),
    ).toContain("Tidak ada data tersimpan yang perlu dipindahkan.");
    expect(formatResult(result(), { dryRun: false }).join("\n")).not.toContain(
      "dipindahkan",
    );
  });
});
