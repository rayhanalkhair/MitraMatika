import type { QuestionStatus } from "@/features/verification";
import { typeDef, type BuiltQuestionType } from "./registry";

/**
 * The status of a type with a part no machine check covers (uraian's key points, the reason of a
 * two-tier question): it is never shown as passed, and the check details say which part is open.
 * A contradiction stays one. Any other type keeps its status.
 */
export function withUncheckedPart(
  type: BuiltQuestionType,
  status: QuestionStatus,
): {
  status: QuestionStatus;
  checks: { type: "unchecked_part"; status: "unsupported"; detail: string }[];
} {
  const detail = typeDef(type).uncheckedPart;
  if (detail === undefined) return { status, checks: [] };
  return {
    status: status === "ketidaksesuaian" ? status : "belum_dapat_diverifikasi",
    checks: [{ type: "unchecked_part", status: "unsupported", detail }],
  };
}
