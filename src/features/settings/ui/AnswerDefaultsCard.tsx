"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller } from "react-hook-form";
import { z } from "zod";
import {
  toAnswerRules,
  toAnswerRulesValue,
  type AnswerRulesValue,
} from "@/components/forms/answer-rules-form";
import { AnswerRulesFields } from "@/components/forms/AnswerRulesFields";
import { submitClass } from "@/components/forms/field-styles";
import { FormError } from "@/components/forms/FormError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import type { AnswerRules } from "@/lib/answer-rules";
import { useActionForm } from "@/lib/forms/use-action-form";
import {
  saveAnswerDefaultsAction,
  type SaveAnswerDefaultsResult,
} from "../actions/save-answer-defaults";

const cardClass =
  "flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-card p-5 shadow-card";
const headingClass = "font-heading text-lg font-bold";

const formSchema = z.object({
  answer: z.custom<AnswerRulesValue>().transform((value, context) => {
    const rules = toAnswerRules(value);
    if (rules !== "invalidAmount") return rules;
    context.addIssue({ code: "custom", path: ["amount"], message: rules });
    return z.NEVER;
  }),
});

async function save(
  _previous: SaveAnswerDefaultsResult | null,
  rules: AnswerRules | null,
): Promise<SaveAnswerDefaultsResult> {
  try {
    return await saveAnswerDefaultsAction(rules);
  } catch {
    // A lost connection must not swap the form for the error page.
    return { ok: false, error: "generic" };
  }
}

/** Settings > Aturan jawaban: the answer rule new written questions start from. */
export function AnswerDefaultsCard({ rules }: { rules: AnswerRules }) {
  const t = useTranslations();
  const headingId = useId();
  const descriptionId = useId();
  const [changed, setChanged] = useState(false);
  const { form, formRef, state, pending, onSubmit } = useActionForm({
    schema: formSchema,
    defaultValues: { answer: toAnswerRulesValue(rules) },
    action: save,
    initialState: null,
    toPayload: (values) => values.answer,
    fieldErrorsOf: () => undefined,
    onSubmitted: () => {
      setChanged(false);
    },
  });
  const { errors } = form.formState;
  const failure = state?.ok === false && !pending ? state.error : undefined;

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      className={cardClass}
    >
      <h2 id={headingId} className={headingClass}>
        {t("settings.answers.heading")}
      </h2>
      <p id={descriptionId} className="text-sm text-muted-foreground">
        {t("settings.answers.description")}
      </p>
      <p className="text-sm text-muted-foreground">{t("settings.answers.note")}</p>
      <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Controller
          control={form.control}
          name="answer"
          render={({ field }) => (
            <AnswerRulesFields
              value={field.value}
              onChange={(value) => {
                setChanged(true);
                field.onChange(value);
              }}
              amountError={
                errors.answer?.amount ? t("answerRules.amountInvalid") : undefined
              }
              amountRef={field.ref}
              unit="cm"
            />
          )}
        />
        <FormError
          message={
            failure &&
            (failure === "unauthenticated"
              ? t("settings.account.formErrors.unauthenticated")
              : t("settings.answers.saveFailed"))
          }
        />
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {state?.ok && !pending && !changed ? t("settings.answers.saved") : ""}
        </p>
        <SubmitButton
          pending={pending}
          label={t("settings.answers.submit")}
          pendingLabel={t("auth.working")}
          className={`${submitClass} sm:w-auto sm:self-start`}
        />
      </form>
    </section>
  );
}

/** The card when the saved rule could not be read: no form that could overwrite it. */
export function AnswerDefaultsCardUnavailable() {
  const t = useTranslations("settings.answers");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cardClass}>
      <h2 id={headingId} className={headingClass}>
        {t("heading")}
      </h2>
      <p role="alert" className="text-sm text-destructive">
        {t("loadFailed")}
      </p>
    </section>
  );
}
