import { isFakeAiEnabled } from "@/lib/ai/e2e/control";
import { createRuntimeGateway } from "@/lib/ai/runtime";
import { getDb } from "@/lib/db/runtime";
import type { JobRegistry } from "@/lib/jobs/registry";
import { createOwnCheckHandler, OWN_CHECK_JOB } from "./own-check";
import { scriptedOwnCheckGateway } from "./own-check-scripted";

// Built per run, so the database and API keys are read when work starts, not on import.
export function registerReviewHandlers(registry: JobRegistry): void {
  registry.register(OWN_CHECK_JOB, (ctx) =>
    createOwnCheckHandler({
      db: getDb(),
      // The scripted AI of the tests and the local demo cannot solve an arbitrary question.
      gatewayFor: (budget, version) =>
        isFakeAiEnabled()
          ? scriptedOwnCheckGateway(version)
          : createRuntimeGateway(budget),
    })(ctx),
  );
}
