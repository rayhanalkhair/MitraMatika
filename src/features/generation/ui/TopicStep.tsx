"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";
import { MaterialTopicContext } from "./material-topic-context";
import { SourcePicker } from "./SourcePicker";
import { StepCard } from "./StepCard";
import { TopicErrorContext } from "./topic-error-context";
import type { MaterialTopicState } from "./use-material-topic";

/** Step 1: the grade, where the questions come from and the topic. */
export function TopicStep({
  gradeSlot,
  materials,
  materialsTruncated,
  materialError,
  topicError,
  material,
  materialTopicTitle,
  children,
}: {
  gradeSlot: ReactNode;
  materials: GenerationMaterial[] | undefined;
  materialsTruncated: boolean;
  materialError: string | undefined;
  topicError: string | undefined;
  material: MaterialTopicState;
  // The topic a material request is set to, if any.
  materialTopicTitle: string | undefined;
  children: ReactNode;
}) {
  const t = useTranslations("generate");
  const cascade = useRef<HTMLDivElement>(null);
  const showCascade = !material.fromMaterial || material.cascadeOpen;
  // A material request without a complete selection has no topic to complain about yet.
  const error =
    !material.fromMaterial || (material.complete && !material.pending)
      ? topicError
      : undefined;

  const status = useRef<HTMLParagraphElement>(null);
  const canRetry = material.failed && materialTopicTitle === undefined;

  // "Ubah" hands the focus to the search box of the cascade it opens.
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (changes === 0) return;
    cascade.current?.querySelector<HTMLElement>("input[type='search']")?.focus();
  }, [changes]);

  return (
    <>
      <StepCard title={t("steps.grade")}>{gradeSlot}</StepCard>

      {materials && (
        <StepCard title={t("steps.source")}>
          <SourcePicker
            materials={materials}
            truncated={materialsTruncated}
            errorId={materialError ? "error-material" : undefined}
          />
          {materialError && (
            <p id="error-material" role="alert" className="text-sm text-destructive">
              {materialError}
            </p>
          )}
        </StepCard>
      )}

      <StepCard
        title={showCascade ? t("steps.topic") : t("stepper.topic")}
        named={showCascade}
        hideTitle={!showCascade}
      >
        {material.fromMaterial && (
          <div
            data-invalid={error && !showCascade ? "true" : undefined}
            className="flex flex-col gap-2"
          >
            <p
              ref={status}
              role="status"
              tabIndex={-1}
              className="flex items-center gap-2 rounded-md font-medium break-words focus-visible:ring-2 focus-visible:ring-ring"
            >
              {!material.complete ? (
                <span className="text-sm text-muted-foreground">
                  {t("materialTopic.waiting")}
                </span>
              ) : material.pending ? (
                <>
                  <Loader2
                    aria-hidden="true"
                    className="size-4 motion-safe:animate-spin"
                  />
                  {t("materialTopic.searching")}
                </>
              ) : materialTopicTitle !== undefined ? (
                t("materialTopic.found", { title: materialTopicTitle })
              ) : material.elsewhere ? (
                t("materialTopic.elsewhere", {
                  grade: String(material.elsewhere.grade),
                  title: material.elsewhere.title,
                })
              ) : (
                t(material.failed ? "materialTopic.failed" : "materialTopic.none", {
                  grade: material.grade,
                })
              )}
            </p>
            {canRetry && (
              <button
                type="button"
                onClick={() => {
                  // The button goes away: the line that says what happens takes the focus.
                  status.current?.focus();
                  material.retry();
                }}
                className="min-h-11 self-start rounded-lg border border-input bg-card px-4 text-sm font-semibold transition-colors duration-150 hover:bg-secondary"
              >
                {t("materialTopic.retry")}
              </button>
            )}
            {material.found && !material.cascadeOpen && (
              <button
                type="button"
                aria-label={t("materialTopic.changeLabel")}
                onClick={() => {
                  material.open();
                  setChanges((count) => count + 1);
                }}
                className="min-h-11 self-start rounded-lg border border-input bg-card px-4 text-sm font-semibold transition-colors duration-150 hover:bg-secondary"
              >
                {t("materialTopic.change")}
              </button>
            )}
          </div>
        )}
        {error && (
          <p
            id="error-topic"
            role="alert"
            className="text-sm font-medium text-destructive"
          >
            {error}
          </p>
        )}
        {/* Hidden, not removed: the picker posts the topic and keeps the curriculum choice. */}
        <div ref={cascade} hidden={!showCascade}>
          <MaterialTopicContext.Provider value={material.fromMaterial ? material : null}>
            <TopicErrorContext.Provider
              value={error && showCascade ? "error-topic" : undefined}
            >
              {children}
            </TopicErrorContext.Provider>
          </MaterialTopicContext.Provider>
        </div>
      </StepCard>
    </>
  );
}
