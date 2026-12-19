"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePrepahubData } from "@/hooks/use-prepahub-data";
import { chapterForTask } from "@/lib/seance";
import type { WorkItem } from "@/lib/storage";
import { dayKey } from "@/lib/study";
import { cn } from "@/lib/cn";

/**
 * SÉANCE DU JOUR — ce qui est prévu aujourd'hui (échéance aujourd'hui ou
 * dépassée, pas terminé), dans l'ordre, chaque tâche avec son raccourci :
 * Anki, le chapitre d'Exos qui lui correspond (repéré par les mots du titre
 * et de la note), et un bouton « Fait ».
 *
 * `embedded` : posée dans l'accueil (components/dashboard-overview.tsx), la
 * séance prend toute la largeur de la colonne et un titre de section (h2),
 * l'écran ayant déjà son h1.
 */
export function SeanceDuJour({ embedded = false, className }: { embedded?: boolean; className?: string }) {
  const { workItems, saveWorkItems, ready } = usePrepahubData();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const today = mounted ? dayKey(new Date()) : "";

  const items = useMemo(
    () =>
      workItems
        .filter((item) => item.status !== "terminé" && item.status !== "abandonné" && item.dueDate === today)
        .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99")),
    [workItems, today]
  );
  const late = useMemo(() => workItems.filter((item) => item.status !== "terminé" && item.status !== "abandonné" && item.dueDate !== null && item.dueDate < today).length, [workItems, today]);
  const done = useMemo(() => workItems.filter((item) => item.status === "terminé" && item.dueDate === today).length, [workItems, today]);

  if (!mounted || !ready) return <p className={cn("text-sm text-muted", className)}>Chargement…</p>;

  const finish = (item: WorkItem) => saveWorkItems(workItems.map((entry) => (entry.id === item.id ? { ...entry, status: "terminé" as const } : entry)));
  const Heading = embedded ? "h2" : "h1";
  const minutes = items.reduce((n, item) => n + item.estimatedMinutes, 0);

  return (
    <section aria-labelledby="seance-du-jour-titre" className={cn(embedded ? "space-y-4" : "mx-auto max-w-2xl space-y-4", className)}>
      <div>
        <Heading id="seance-du-jour-titre" className={embedded ? "text-xl font-semibold tracking-tight" : "text-2xl font-semibold tracking-tight"}>
          Séance du jour
        </Heading>
        <p className="text-sm text-muted">
          {items.length ? `${items.length} tâche${items.length > 1 ? "s" : ""} · ≈ ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}` : "Rien de prévu aujourd'hui."}
          {done ? ` · ${done} déjà faite${done > 1 ? "s" : ""}` : ""}
          {late ? ` · ${late} en retard des jours précédents (dans Échéances)` : ""}
        </p>
      </div>
      <ol className="space-y-3">
        {items.map((item, index) => {
          const chapter = chapterForTask(item);
          const anki = /anki/i.test(item.title);
          const href = chapter ? `/exos/${chapter.id}` : anki ? "/anki" : `/echeances?t=${item.id}`;
          
          return (
            <li key={item.id} className="surface overflow-hidden">
              <Link href={href} className="flex items-start gap-3 p-4 active:opacity-70">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-sm font-semibold text-accent">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{item.title}</span>
                  <span className="block text-xs text-muted">≈ {item.estimatedMinutes} min{item.dueTime ? ` · ${item.dueTime}` : ""}</span>
                  {item.note && <span className="mt-1 line-clamp-2 block text-sm text-muted">{item.note}</span>}
                </span>
                <span aria-hidden="true" className="self-center text-xl text-muted">›</span>
              </Link>
              <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
                {anki && (
                  <Link href="/anki" className="rounded-full press border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent">
                    Anki
                  </Link>
                )}
                {chapter && (
                  <Link href={`/exos/${chapter.id}`} className="rounded-full press border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent">
                    Exos · {chapter.title}
                  </Link>
                )}
                <button type="button" onClick={() => finish(item)} className="ml-auto rounded-full press bg-accent-solid px-4 py-1.5 text-sm font-semibold text-accent-solid-foreground">
                  Fait ✓
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
