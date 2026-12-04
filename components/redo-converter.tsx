"use client";

import { useEffect } from "react";
import { usePrepahubData } from "@/hooks/use-prepahub-data";
import { convertRedoTasks } from "@/lib/redo-cards";

/**
 * Convertit, dès qu'elles apparaissent (données locales puis synchronisées),
 * les anciennes tâches « Refaire : … » en fiches de révision
 * (lib/redo-cards.ts). Idempotent : sans tâche à convertir, n'écrit rien.
 * Rien à l'écran.
 */
export function RedoConverter() {
  const { workItems, reviewItems, saveWorkItems, saveReviewItems, ready } = usePrepahubData();
  useEffect(() => {
    if (!ready) return;
    const result = convertRedoTasks(workItems, reviewItems);
    if (!result.converted) return;
    saveReviewItems(result.reviewItems);
    saveWorkItems(result.workItems);
  }, [ready, workItems, reviewItems, saveWorkItems, saveReviewItems]);
  return null;
}
