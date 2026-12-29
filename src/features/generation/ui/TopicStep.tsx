"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";
import { SourcePicker } from "./SourcePicker";
import { StepCard } from "./StepCard";
import { TopicErrorContext } from "./topic-error-context";

/** Step 1: the grade, where the questions come from and the topic. */
export function TopicStep({
  gradeSlot,
  materials,
  materialsTruncated,
  materialError,
  topicError,
  children,
}: {
  gradeSlot: ReactNode;
  materials: GenerationMaterial[] | undefined;
  materialsTruncated: boolean;
  materialError: string | undefined;
  topicError: string | undefined;
  children: ReactNode;
}) {
  const t = useTranslations("generate");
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

      <StepCard title={t("steps.topic")}>
        <TopicErrorContext.Provider value={topicError ? "error-topic" : undefined}>
          {children}
        </TopicErrorContext.Provider>
        {topicError && (
          <p id="error-topic" role="alert" className="text-sm text-destructive">
            {topicError}
          </p>
        )}
      </StepCard>
    </>
  );
}
