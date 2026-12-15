"use client";

import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import {
  FIGURE_MODES,
  GENERATION_STYLES,
  LEVEL_PRESETS,
  levelMixOf,
  PICTURE_MODES,
} from "@/features/generation/schema/quality";
import type { GenerationFormValues } from "@/features/generation/schema/request-input";
import { levelSlots } from "@/features/generation/service/level-slots";
import { choiceClass } from "./choice-class";

/**
 * "Tingkat berpikir" (D-052): the default mix or one level, with the split of the chosen number of
 * questions read out as it changes, and "Opsi lain" with the style. Reads the form context.
 */
export function LevelPicker({ pictures = false }: { pictures?: boolean }) {
  const t = useTranslations("generate");
  const { register, control, formState } = useFormContext<GenerationFormValues>();
  const initial = formState.defaultValues;
  const count = Number(useWatch({ control, name: "count" }));
  const chosen = useWatch({ control, name: "level" });
  const preset = LEVEL_PRESETS.find((value) => value === chosen) ?? "mix";
  const slots = levelSlots(levelMixOf(preset), count);
  // A material's text needs the room figures would take: no figures from a material (D-054).
  const fromMaterial = useWatch({ control, name: "source" }) === "material";
  const of = (level: string) => slots.filter((slot) => slot === level).length;

  return (
    <>
      <fieldset aria-describedby="level-hint" className="flex flex-col gap-2">
        <legend className="sr-only">{t("levelLegend")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LEVEL_PRESETS.map((value) => (
            <div key={value}>
              <input
                type="radio"
                {...register("level")}
                id={`level-${value}`}
                value={value}
                defaultChecked={initial?.level === value}
                className="peer sr-only"
              />
              <label htmlFor={`level-${value}`} className={choiceClass}>
                {t(`levels.${value}`)}
              </label>
            </div>
          ))}
        </div>
        <p aria-live="polite" className="text-sm font-medium text-secondary-foreground">
          {t("levelPlan", { lots: of("lots"), mots: of("mots"), hots: of("hots") })}
        </p>
        <p id="level-hint" className="text-sm text-muted-foreground">
          {t("levelHint")}
        </p>
      </fieldset>

      <details className="group">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium text-primary">
          {t("moreOptions")}
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-open:rotate-180"
          />
        </summary>
        <fieldset aria-describedby="style-hint" className="mt-2 flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-foreground">
            {t("styleLegend")}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {GENERATION_STYLES.map((value) => (
              <div key={value}>
                <input
                  type="radio"
                  {...register("style")}
                  id={`style-${value}`}
                  value={value}
                  defaultChecked={initial?.style === value}
                  className="peer sr-only"
                />
                <label htmlFor={`style-${value}`} className={choiceClass}>
                  {t(`styles.${value}`)}
                </label>
              </div>
            ))}
          </div>
          <p id="style-hint" className="text-sm text-muted-foreground">
            {t("styleHint")}
          </p>
        </fieldset>
        <fieldset aria-describedby="figures-hint" className="mt-4 flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-foreground">
            {t("figuresLegend")}
          </legend>
          {fromMaterial && (
            <div className="grid grid-cols-2 gap-2">
              {FIGURE_MODES.map((value) => (
                <div key={value}>
                  <input
                    type="radio"
                    id={`figures-material-${value}`}
                    checked={value === "off"}
                    disabled
                    readOnly
                    className="peer sr-only"
                  />
                  <label
                    htmlFor={`figures-material-${value}`}
                    className={`${choiceClass} peer-disabled:cursor-not-allowed peer-disabled:opacity-60`}
                  >
                    {t(`figureModes.${value}`)}
                  </label>
                </div>
              ))}
            </div>
          )}
          {/* Hidden, not removed: the teacher's own choice is kept for a topic request. */}
          <div hidden={fromMaterial} className="grid grid-cols-2 gap-2">
            {FIGURE_MODES.map((value) => (
              <div key={value}>
                <input
                  type="radio"
                  {...register("figures")}
                  id={`figures-${value}`}
                  value={value}
                  defaultChecked={initial?.figures === value}
                  className="peer sr-only"
                />
                <label htmlFor={`figures-${value}`} className={choiceClass}>
                  {t(`figureModes.${value}`)}
                </label>
              </div>
            ))}
          </div>
          <p id="figures-hint" className="text-sm text-muted-foreground">
            {t(fromMaterial ? "figuresMaterialHint" : "figuresHint")}
          </p>
        </fieldset>
        {pictures && (
          <fieldset aria-describedby="pictures-hint" className="mt-4 flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold text-foreground">
              {t("picturesLegend")}
            </legend>
            {/* Material text never leaves for the picture service: none from a material. */}
            {!fromMaterial && (
              <div className="grid grid-cols-2 gap-2">
                {PICTURE_MODES.map((value) => (
                  <div key={value}>
                    <input
                      type="radio"
                      {...register("pictures")}
                      id={`pictures-${value}`}
                      value={value}
                      defaultChecked={(initial?.pictures ?? "off") === value}
                      className="peer sr-only"
                    />
                    <label htmlFor={`pictures-${value}`} className={choiceClass}>
                      {t(`pictureModes.${value}`)}
                    </label>
                  </div>
                ))}
              </div>
            )}
            <p id="pictures-hint" className="text-sm text-muted-foreground">
              {t(fromMaterial ? "picturesMaterialHint" : "picturesHint")}
            </p>
          </fieldset>
        )}
      </details>
    </>
  );
}
