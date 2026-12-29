"use client";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { FormError } from "@/components/forms/FormError";
import type { GenerationFormState } from "@/features/generation/schema/form-state";

const noticeClass =
  "rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground";

/** What the server said about the whole request, shown beside the submit. */
export function RequestNotices({ state }: { state: GenerationFormState }) {
  const t = useTranslations("generate");
  const format = useFormatter();
  return (
    <>
      <FormError message={state.error ? t(`formErrors.${state.error}`) : undefined} />
      {state.activeRequestId && (
        <p role="status" className={noticeClass}>
          {t("activeRequest")}{" "}
          <Link
            href={`/generate/${state.activeRequestId}`}
            className="font-semibold underline underline-offset-4"
          >
            {t("openActiveRequest")}
          </Link>
        </p>
      )}
      {state.dailyLimit && (
        <p role="alert" className={noticeClass}>
          {t("dailyLimit", {
            ...state.dailyLimit,
            time: format.dateTime(new Date(state.dailyLimit.resetsAt), {
              dateStyle: "long",
              timeStyle: "short",
            }),
          })}
        </p>
      )}
    </>
  );
}
