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
 * The topic of the chosen material, looked up once the selection is complete. A topic the teacher
 * picks instead stays until the selection changes.
 */
export function useMaterialTopic<TOut>(
  control: Control<GenerationFormValues, unknown, TOut>,
) {
  const [source, materialId, materialScope, sectionIds, pages] = useWatch({
    control,
    name: ["source", "materialId", "materialScope", "sectionIds", "pages"],
  });
  const fromMaterial = source === "material";
  const selection = fromMaterial
    ? materialSelectionOf({ materialId, materialScope, sectionIds, pages })
    : null;
  const key = selection?.ok ? JSON.stringify(selection.value) : null;

  // `topic` is null when none was found or the lookup failed: the teacher chooses then.
  const [answer, setAnswer] = useState<{
    key: string;
    topic: MaterialTopic | null;
  } | null>(null);
  // Present once the teacher opened the cascade; `picked` once they chose in it.
  const [own, setOwn] = useState<{ key: string; picked?: string | null } | null>(null);
  if (key !== null && own !== null && own.key !== key) setOwn(null);

  const answered = key !== null && answer?.key === key ? answer : null;
  const mine = key !== null && own?.key === key ? own : null;

  useEffect(() => {
    if (key === null || answer?.key === key) return;
    let current = true;
    const ask = async () => {
      const result = await findMaterialTopicAction(JSON.parse(key));
      return result.ok ? result.topic : null;
    };
    const timer = setTimeout(() => {
      void ask()
        .catch(() => null)
        .then((topic) => {
          if (current) setAnswer({ key, topic });
        });
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, answer?.key]);

  return {
    fromMaterial,
    // Names the selection; null while it is incomplete.
    key,
    complete: key !== null,
    pending: key !== null && answered === null && mine === null,
    found: answered?.topic ?? null,
    topicKey:
      mine?.picked !== undefined ? mine.picked : (answered?.topic?.stableKey ?? null),
    cascadeOpen: mine !== null || (answered !== null && answered.topic === null),
    open: () => {
      if (key !== null) setOwn({ key });
    },
    choose: (picked: string | null) => {
      if (key !== null) setOwn({ key, picked });
    },
  };
}

export type MaterialTopicState = ReturnType<typeof useMaterialTopic>;
