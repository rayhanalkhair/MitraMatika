import { resolve } from "node:path";
import { createDbClient } from "../src/lib/db/client";
import { requireDatabaseUrl } from "../src/lib/env";
import { loadSeedFromFile } from "../src/features/curriculum/service/load-seed";
import {
  describeFailure,
  describeTarget,
  formatResult,
  parseSeedArgs,
  refuseUnconfirmed,
} from "../src/features/curriculum/service/seed-cli";
import { writeSeed } from "../src/features/curriculum/service/seed-writer";

async function main(): Promise<void> {
  // npm swallows these flags and exposes them as npm_config_*; pnpm passes them through.
  if (
    process.env.npm_config_dry_run ||
    process.env.npm_config_activate ||
    process.env.npm_config_with_activation ||
    process.env.npm_config_confirm_target
  ) {
    console.error(
      "Opsi tertelan oleh npm. Jalankan dengan pnpm, misalnya: pnpm db:seed:curriculum --dry-run",
    );
    process.exitCode = 1;
    return;
  }

  const parsedArgs = parseSeedArgs(process.argv.slice(2));
  if (!parsedArgs.ok) {
    console.error(parsedArgs.error);
    process.exitCode = 1;
    return;
  }
  const args = parsedArgs.data;

  // Validates the file (zod schema and cross-references) before any database connection.
  const seed = loadSeedFromFile(resolve(process.cwd(), args.file));

  const url = requireDatabaseUrl();
  console.log(`Basis data tujuan: ${describeTarget(url)}`);
  console.log(`Berkas seed: ${args.file}`);

  const refusal = refuseUnconfirmed(args, url);
  if (refusal) {
    for (const line of refusal) console.error(line);
    process.exitCode = 1;
    return;
  }

  // From here on an error may come from the driver or a query: see describeFailure.
  try {
    const db = createDbClient(url, { max: 1 });
    try {
      const result = await writeSeed(db, seed, {
        activate: args.activate || args.withActivation,
        dryRun: args.dryRun,
      });
      for (const line of formatResult(result, { dryRun: args.dryRun })) console.log(line);
    } finally {
      // drizzle-orm sets `$client` at runtime, but createDbClient's declared return type omits it.
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
    }
  } catch (error) {
    console.error(describeFailure(error));
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  // Only what runs before the database: the seed file and the environment.
  console.error(
    "Memuat seed kurikulum gagal:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
