import { err, ok, type Result } from "@/lib/result";
import type { Counts, TopicMove, WriteSeedResult } from "./seed-writer";

export const DEFAULT_SEED_FILE = "data/curriculum/fase-d-v2.json";

export type SeedArgs = Result<{
  file: string;
  activate: boolean;
  dryRun: boolean;
  // A dry run that also goes through the activation, to count the saved data it would move.
  withActivation: boolean;
}>;

const USAGE =
  "Pemakaian: pnpm db:seed:curriculum [--file <jalur>] [--activate] [--dry-run [--with-activation]]";

export function parseSeedArgs(argv: readonly string[]): SeedArgs {
  let file = DEFAULT_SEED_FILE;
  let activate = false;
  let dryRun = false;
  let withActivation = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--activate") {
      activate = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--with-activation") {
      withActivation = true;
    } else if (arg === "--file") {
      const value = argv.at(i + 1);
      if (value === undefined || value.startsWith("--")) {
        return err(`--file membutuhkan jalur berkas. ${USAGE}`);
      }
      file = value;
      i += 1;
    } else if (arg.startsWith("--")) {
      return err(`Opsi tidak dikenal: ${arg}. ${USAGE}`);
    } else {
      return err(`Argumen tidak dikenal: ${arg}. ${USAGE}`);
    }
  }

  if (activate && dryRun) {
    return err(`--activate tidak dapat dipakai bersama --dry-run. ${USAGE}`);
  }
  if (withActivation && !dryRun) {
    return err(`--with-activation hanya dipakai bersama --dry-run. ${USAGE}`);
  }
  return ok({ file, activate, dryRun, withActivation });
}

// Host and database name only: never the username or password.
export function describeTarget(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    const database = url.pathname.replace(/^\//, "") || "(tanpa nama)";
    return `${url.hostname}/${database}`;
  } catch {
    return "(URL database tidak dapat dibaca)";
  }
}

function describeCounts(counts: Counts): string {
  return `${String(counts.versions)} versi, ${String(counts.elements)} elemen, ${String(counts.topics)} topik, ${String(counts.objectives)} tujuan pembelajaran`;
}

const total = (c: Counts) => c.versions + c.elements + c.topics + c.objectives;

// Counts only: no question text, owner or email.
function describeMoves(moves: TopicMove[], dryRun: boolean): string[] {
  if (moves.length === 0) return ["Tidak ada data tersimpan yang perlu dipindahkan."];
  return [
    `Data tersimpan yang ${dryRun ? "akan " : ""}dipindahkan:`,
    ...moves.map(
      ({ from, to, questions, chapters, proposals }) =>
        `- ${from.versionCode} kelas ${String(from.grade)} ${from.stableKey} -> ` +
        `kelas ${String(to.grade)} ${to.stableKey}: ${String(questions)} soal, ` +
        `${String(chapters)} bab materi, ${String(proposals)} usulan struktur`,
    ),
  ];
}

export function formatResult(
  result: WriteSeedResult,
  options: { dryRun: boolean },
): string[] {
  const lines: string[] = [];
  if (options.dryRun) {
    lines.push("UJI COBA (--dry-run): tidak ada yang ditulis ke database.");
  }
  lines.push(`Versi kurikulum: ${result.versionCode} (status: ${result.versionStatus})`);
  if (result.unchanged) {
    lines.push("Tidak ada perubahan: isi database sudah sama dengan berkas seed.");
  } else {
    if (total(result.created) > 0)
      lines.push(`Ditambahkan: ${describeCounts(result.created)}`);
    if (total(result.updated) > 0)
      lines.push(`Diperbarui: ${describeCounts(result.updated)}`);
    if (total(result.deleted) > 0)
      lines.push(`Dihapus: ${describeCounts(result.deleted)}`);
  }
  const { dryRun } = options;
  if (result.activated) {
    lines.push(
      dryRun
        ? "Versi ini akan menjadi AKTIF."
        : "Versi ini sekarang AKTIF dan dipakai aplikasi.",
    );
  }
  if (result.archivedVersions.length > 0) {
    lines.push(
      `Versi yang ${dryRun ? "akan " : ""}diarsipkan: ${result.archivedVersions.join(", ")}`,
    );
  }
  if (result.moved) lines.push(...describeMoves(result.moved, dryRun));
  if (!result.activated && result.versionStatus === "draft") {
    lines.push(
      "Versi masih draf: jalankan lagi dengan --activate setelah validasi (P0-12).",
    );
  }
  return lines;
}
