// What the app got, beside the teacher's key, in one sentence.
import type { CrossCheckResult, CurrentVersion } from "@/features/generation";
import {
  isReviewableComplexChoiceBody,
  isReviewableMatchingBody,
  isReviewableTwoTierBody,
  readStoredBody,
} from "@/features/question-types";

// A decimal is written the Indonesian way.
const written = (machine: string) => machine.replace(/(\d)\.(\d)/g, "$1,$2");
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function disagreementSentence(
  version: CurrentVersion,
  details: CrossCheckResult["details"],
): string {
  const got = (value: string, key: string) =>
    `Aplikasi mendapat ${value}, kunci Anda ${key.replace(/\.$/, "")}.`;
  const option = (label: string | null | undefined) =>
    version.options.find((o) => o.label === label)?.text_md;
  const body = readStoredBody(version.type, {
    stemMd: version.stemMd,
    options: version.options,
    answer: version.answer,
    explanationMd: "",
    steps: [],
    parts: version.parts,
  });

  if (body?.type === "matching" && isReviewableMatchingBody(body)) {
    const pairs = (letters: string[]) =>
      letters.map((letter, i) => `${String(i + 1)}-${letter}`).join(", ");
    return `Aplikasi menjodohkan ${pairs(details.machine.split(","))}; kunci Anda ${pairs(
      body.premises.map((p) => p.response),
    )}.`;
  }
  if (body?.type === "complex_choice" && isReviewableComplexChoiceBody(body)) {
    const words = details.machine.split(",").map(capital);
    const [yes, no] =
      body.variant === "agree" ? ["Sesuai", "Tidak sesuai"] : ["Benar", "Salah"];
    const key = body.statements.map((s) => (s.correct ? yes : no));
    return `Aplikasi menjawab ${words.join(", ")}; kunci Anda ${key.join(", ")}.`;
  }

  const keyLabel = version.answer.correctLabel;
  if (keyLabel === undefined) {
    return got(written(details.machine), version.answer.display_md);
  }
  const reason =
    body?.type === "two_tier" && isReviewableTwoTierBody(body)
      ? body.reason.correctLabel
      : undefined;
  if (details.correctLabel === keyLabel && reason !== undefined) {
    return `Aplikasi memilih alasan ${details.reasonLabel ?? "-"}, kunci alasan Anda ${reason}.`;
  }
  const picked =
    details.correctLabel === keyLabel ? undefined : option(details.correctLabel);
  return got(
    picked?.replace(/\.$/, "") ?? written(details.machine),
    option(keyLabel) ?? version.answer.display_md,
  );
}
