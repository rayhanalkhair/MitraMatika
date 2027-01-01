"use server";

import { revalidatePath } from "next/cache";
import { authorizeAction } from "@/features/auth";
import { answerRulesSchema } from "@/lib/answer-rules";
import { saveAnswerDefaults } from "../service/answer-defaults";

export type SaveAnswerDefaultsResult =
  { ok: true } | { ok: false; error: "unauthenticated" | "invalid" | "generic" };

export async function saveAnswerDefaultsAction(
  input: unknown,
): Promise<SaveAnswerDefaultsResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, error: "unauthenticated" };

  const rules = answerRulesSchema.safeParse(input);
  if (!rules.success) return { ok: false, error: "invalid" };

  const saved = await saveAnswerDefaults({
    userId: authorization.data.userId,
    rules: rules.data,
  });
  if (!saved.ok) return { ok: false, error: "generic" };
  revalidatePath("/settings");
  return { ok: true };
}
