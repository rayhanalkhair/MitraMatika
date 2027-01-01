// The fold of the answer rule: closed it says what the key will say, open it holds the control.
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  toAnswerRules,
  toAnswerRulesValue,
  type AnswerRulesValue,
} from "@/components/forms/answer-rules-form";
import { AnswerRulesFields } from "@/components/forms/AnswerRulesFields";
import { Collapse } from "@/components/ui/collapse";
import { keyRuleSentence, type AnswerRules } from "@/lib/answer-rules";

export function AnswerRuleFold({
  start,
  value,
  unit,
  texts,
  amountError,
  attempt,
  onChange,
}: {
  start: { from: "stored" | "default"; rules: AnswerRules | null };
  /** Undefined until the teacher changes something. */
  value: AnswerRulesValue | undefined;
  unit: string | undefined;
  /** The stem and the stimulus. */
  texts: readonly (string | undefined)[];
  amountError: string | undefined;
  /** Goes up at every try to save. */
  attempt: number;
  onChange: (value: AnswerRulesValue) => void;
}) {
  const t = useTranslations("answerRules");
  const id = useId();
  const [open, setOpen] = useState(false);
  // A refused save opens the fold in the same render, so the amount can take the focus.
  const [seen, setSeen] = useState(attempt);
  if (seen !== attempt) {
    setSeen(attempt);
    if (amountError) setOpen(true);
  }

  const rules = value ? toAnswerRules(value) : start.rules;
  const sentence = rules === "invalidAmount" ? null : keyRuleSentence(rules, unit);
  const untouchedDefault = !value && start.from === "default";
  const missing =
    rules === "invalidAmount"
      ? "amountMissing"
      : value?.kind === "none"
        ? "kinds.none"
        : "notSet";

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen((was) => !was);
        }}
        className="flex min-h-11 items-center justify-between gap-3 text-left"
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-heading text-sm font-semibold">{t("title")}</span>
          <span className="text-sm break-words text-muted-foreground">
            {untouchedDefault && sentence && `${t("default")} `}
            <span lang={sentence ? "id" : undefined}>{sentence ?? t(missing)}</span>
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`motion-arrow size-4 shrink-0 text-primary ${open ? "rotate-180" : ""}`}
        />
      </button>
      <Collapse id={id} open={open} unmount>
        <div className="flex min-w-0 flex-col gap-4 pt-3">
          {untouchedDefault && (
            <p className="text-sm text-muted-foreground">
              {t(start.rules ? "fromDefault" : "defaultUnknown")}
            </p>
          )}
          <AnswerRulesFields
            value={value ?? toAnswerRulesValue(start.rules)}
            onChange={onChange}
            amountError={amountError}
            unit={unit}
            texts={texts}
            allowNone
            unchosen={untouchedDefault && !start.rules}
          />
        </div>
      </Collapse>
    </div>
  );
}
