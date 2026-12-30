"use client";

import { useEffect, useState } from "react";
import { useWatch, type Control } from "react-hook-form";
import { findMaterialTopicAction } from "@/features/generation/actions/find-material-topic";
import {
  materialSelectionOf,
  type GenerationFormValues,
} from "@/features/generation/schema/request-input";
import type { MaterialTopic } from "@/features/generation/service/material-topic";

// The page list is typed: wait for a pause before asking.
const PAUSE_MS = 400;

/**
 * The topic of the chosen material in the chosen grade, looked up once the selection is complete.
 * A topic the teacher picks instead stays until the grade or the selection changes.
 */
export function useMaterialTopic<TOut>(
  control: Control<GenerationFormValues, unknown, TOut>,
) {
  const [grade, source, materialId, materialScope, sectionIds, pages] = useWatch({
    control,
    name: ["grade", "source", "materialId", "materialScope", "sectionIds", "pages"],
  });
  const fromMaterial = source === "material";
  const selection = fromMaterial
    ? materialSelectionOf({ materialId, materialScope, sectionIds, pages })
    : null;
  const key = selection?.ok ? JSON.stringify([grade, selection.value]) : null;

  // `topic` is null when none was found: the teacher chooses then.
  const [answer, setAnswer] = useState<{
    key: string;
    topic: MaterialTopic | null;
  } | null>(null);
  // The selection whose lookup failed. Not an answer: it is asked again once chosen again.
  const [failed, setFailed] = useState<string | null>(null);
  // Present once the teacher opened the cascade; `picked` once they chose in it.
  const [own, setOwn] = useState<{ key: string; picked?: string | null } | null>(null);
  if (key !== null && own !== null && own.key !== key) setOwn(null);
  if (failed !== null && failed !== key) setFailed(null);

  const answered = key !== null && answer?.key === key ? answer : null;
  const mine = key !== null && own?.key === key ? own : null;
  const lookupFailed = key !== null && failed === key;

  useEffect(() => {
    if (key === null || answer?.key === key || failed === key) return;
    let current = true;
    const ask = async () => {
      const [asked, chosen] = JSON.parse(key) as [string, unknown];
      const result = await findMaterialTopicAction(chosen, Number(asked));
      if (result.ok) return result.topic;
      if (result.reason === "none" || result.reason === "invalid") return null;
      throw new Error(result.reason);
    };
    const timer = setTimeout(() => {
      void ask().then(
        (topic) => {
          if (current) setAnswer({ key, topic });
        },
        () => {
          if (current) setFailed(key);
        },
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, answer?.key, failed]);

  return {
    fromMaterial,
    grade,
    // Names the grade and the selection; null while the selection is incomplete.
    key,
    complete: key !== null,
    pending: key !== null && answered === null && !lookupFailed && mine === null,
    failed: lookupFailed,
    found: answered?.topic ?? null,
    topicKey:
      mine?.picked !== undefined ? mine.picked : (answered?.topic?.stableKey ?? null),
    cascadeOpen:
      mine !== null || lookupFailed || (answered !== null && answered.topic === null),
    retry: () => {
      setFailed(null);
      setOwn(null);
    },
    open: () => {
      if (key !== null) setOwn({ key });
    },
    choose: (picked: string | null) => {
      if (key !== null) setOwn({ key, picked });
    },
  };
}

export type MaterialTopicState = ReturnType<typeof useMaterialTopic>;
