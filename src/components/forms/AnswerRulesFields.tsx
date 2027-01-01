"use client";

import { useTranslations } from "next-intl";
import { useId, type Ref } from "react";
import { Collapse } from "@/components/ui/collapse";
import { keyRuleSentence, paperRoundingSentence, type Places } from "@/lib/answer-rules";
import { toAnswerRules, type AnswerRulesValue } from "./answer-rules-form";
import { Field } from "./Field";
import { inputClass } from "./field-styles";

const KINDS = ["exact", "round", "tolerance", "none"] as const;
const PLACES = [0, 1, 2, 3] as const;
const UNITS = ["required", "optional"] as const;

const legendClass = "mb-2 font-heading text-sm font-semibold";
const rowClass =
  "flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-lg border border-input px-3 py-2 transition-colors duration-150 hover:bg-secondary has-checked:border-primary has-checked:bg-accent";
const chipClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm transition-colors duration-150 has-checked:border-primary has-checked:bg-accent";

function Chips<T extends string | number>({
  name,
  options,
  selected,
  label,
  onSelect,
}: {
  name: string;
  options: readonly T[];
  selected: T;
  label: (option: T) => string;
  onSelect: (option: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <label key={option} className={chipClass}>
          <input
            type="radio"
            name={name}
            checked={selected === option}
            onChange={() => {
              onSelect(option);
            }}
            className="size-4 shrink-0 accent-primary"
          />
          {label(option)}
        </label>
      ))}
    </div>
  );
}

/**
 * How exact an answer must be and whether its unit counts, with an example of what will be
 * printed. `allowNone` adds the choice of having no rule; `unit` is the answer's own, if any;
 * `unchosen` marks no choice, for when the rule that will apply is not known.
 */
export function AnswerRulesFields({
  value,
  onChange,
  amountError,
  amountRef,
  unit,
  allowNone = false,
  unchosen = false,
  texts = [],
}: {
  value: AnswerRulesValue;
  onChange: (value: AnswerRulesValue) => void;
  amountError?: string;
  amountRef?: Ref<HTMLInputElement>;
  unit: string | null | undefined;
  allowNone?: boolean;
  unchosen?: boolean;
  /** The question's own words: what they ask for is not printed twice. */
  texts?: readonly (string | undefined)[];
}) {
  const t = useTranslations("answerRules");
  const id = useId();
  const change = (part: Partial<AnswerRulesValue>) => {
    onChange({ ...value, ...part });
  };

  const rules = toAnswerRules(value);
  const printed = rules === "invalidAmount" ? null : rules;
  const examples = [
    { label: t("inKey"), sentence: keyRuleSentence(printed, unit) },
    { label: t("onPaper"), sentence: paperRoundingSentence(printed, ...texts) },
  ].filter((example) => example.sentence !== null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className={legendClass}>{t("exactness")}</legend>
        {KINDS.filter((kind) => allowNone || kind !== "none").map((kind) => (
          <div key={kind} className="flex min-w-0 flex-col gap-3">
            <label className={rowClass}>
              <input
                type="radio"
                name={`${id}-kind`}
                checked={!unchosen && value.kind === kind}
                onChange={() => {
                  change({ kind });
                }}
                aria-labelledby={`${id}-${kind}`}
                aria-describedby={`${id}-${kind}-hint`}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span className="flex min-w-0 flex-col">
                <span id={`${id}-${kind}`} className="text-sm font-medium">
                  {t(`kinds.${kind}`)}
                </span>
                <span id={`${id}-${kind}-hint`} className="text-sm text-muted-foreground">
                  {t(`hints.${kind}`)}
                </span>
              </span>
            </label>
            {kind === "round" && (
              <Collapse open={value.kind === kind} className="[--collapse-gap:0.75rem]">
                <fieldset className="min-w-0 pb-1 pl-7">
                  <legend className="sr-only">{t("placesLegend")}</legend>
                  <Chips
                    name={`${id}-places`}
                    options={PLACES}
                    selected={value.places}
                    label={(places) => t(`places.${String(places) as `${Places}`}`)}
                    onSelect={(places) => {
                      change({ places });
                    }}
                  />
                </fieldset>
              </Collapse>
            )}
            {kind === "tolerance" && (
              <Collapse open={value.kind === kind} className="[--collapse-gap:0.75rem]">
                <div className="pb-1 pl-7">
                  <Field
                    id={`${id}-amount`}
                    label={t("amount")}
                    hint={t("amountHint")}
                    error={amountError}
                  >
                    {(a11y) => (
                      <input
                        ref={amountRef}
                        id={`${id}-amount`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={value.amount}
                        onChange={(event) => {
                          change({ amount: event.target.value });
                        }}
                        {...a11y}
                        className={`${inputClass} sm:max-w-48`}
                      />
                    )}
                  </Field>
                </div>
              </Collapse>
            )}
          </div>
        ))}
      </fieldset>
      {unit?.trim() && value.kind !== "none" && (
        <fieldset className="min-w-0">
          <legend className={legendClass}>{t("unit")}</legend>
          <Chips
            name={`${id}-unit`}
            options={UNITS}
            selected={value.unit}
            label={(choice) => t(`units.${choice}`)}
            onSelect={(choice) => {
              change({ unit: choice });
            }}
          />
        </fieldset>
      )}
      {examples.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          {examples.map(({ label, sentence }) => (
            <p key={label}>
              <span className="text-muted-foreground">{label}</span>{" "}
              <span lang="id" className="font-medium">
                {sentence}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
