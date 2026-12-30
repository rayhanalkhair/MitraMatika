import { safeErrorSummary } from "@/lib/db/error-summary";
import { err, ok, type Result } from "@/lib/result";
import { SeedConflictError } from "./seed-error";
import type { Counts, TopicMove, WriteSeedResult } from "./seed-writer";

export const DEFAULT_SEED_FILE = "data/curriculum/fase-d-v2.json";

export type SeedArgs = Result<{
  file: string;
  activate: boolean;
  dryRun: boolean;
  // A dry run that also goes through the activation, to count the saved data it would move.
  withActivation: boolean;
  // The host and database the person expects to write to; --activate requires it.
  confirmTarget: string | null;
}>;

const USAGE =
  "Pemakaian: pnpm db:seed:curriculum [--file <jalur>] [--activate --confirm-target <host/database>] [--dry-run [--with-activation]]";

export function parseSeedArgs(argv: readonly string[]): SeedArgs {
  let file = DEFAULT_SEED_FILE;
  let activate = false;
  let dryRun = false;
  let withActivation = false;
  let confirmTarget: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--activate") {
      activate = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--with-activation") {
      withActivation = true;
    } else if (arg === "--file" || arg === "--confirm-target") {
      const value = argv.at(i + 1);
      if (value === undefined || value.startsWith("--")) {
        return err(`${arg} membutuhkan nilai. ${USAGE}`);
      }
      if (arg === "--file") file = value;
      else confirmTarget = value;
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
  return ok({ file, activate, dryRun, withActivation, confirmTarget });
}

const UNREADABLE = "(URL database tidak dapat dibaca)";

// Host and database name only: never the username or password.
export function describeTarget(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    // An "@" left in the path means an unencoded password was read as the host and path.
    if (url.pathname.includes("@")) return UNREADABLE;
    const database = url.pathname.replace(/^\//, "") || "(tanpa nama)";
    return `${url.hostname}/${database}`;
  } catch {
    return UNREADABLE;
  }
}

/**
 * Null when the run may go on. An activation changes what every teacher sees and moves saved data,
 * so it must name its target; otherwise the lines to print, with the command to use.
 */
export function refuseUnconfirmed(
  args: { file: string; activate: boolean; confirmTarget: string | null },
  databaseUrl: string,
): string[] | null {
  if (!args.activate) return null;
  const target = describeTarget(databaseUrl);
  if (target === UNREADABLE) {
    return ["Aktivasi ditolak: DATABASE_URL tidak dapat dibaca. Periksa nilainya."];
  }
  if (args.confirmTarget === target) return null;
  const file = args.file === DEFAULT_SEED_FILE ? "" : ` --file ${args.file}`;
  return [
    `Aktivasi belum dijalankan, tidak ada yang diubah. Basis data tujuan: ${target}`,
    `Jika benar, jalankan: pnpm db:seed:curriculum${file} --activate --confirm-target ${target}`,
  ];
}

// A driver or query error message can hold the statement's parameters (question text), so only its
// name and code are printed.
export function describeFailure(error: unknown): string {
  if (error instanceof SeedConflictError) return error.message;
  const { name, code } = safeErrorSummary(error);
  return `Memuat seed kurikulum gagal: ${name} (kode ${code ?? "tidak ada"}).`;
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
  if (result.waiting > 0) {
    lines.push(
      `${String(result.waiting)} permintaan soal belum selesai dengan daftar topik lama. ` +
        "Setelah semuanya selesai, jalankan --activate sekali lagi.",
    );
  }
  if (!result.activated && result.versionStatus === "draft") {
    lines.push(
      "Versi masih draf: jalankan lagi dengan --activate setelah validasi (P0-12).",
    );
  }
  return lines;
}
