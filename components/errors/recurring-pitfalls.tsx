"use client";

import { useMemo } from "react";
import { chapterHotspots, recurringPitfalls, type Recurrence } from "@/lib/error-patterns";
import type { ErrorEntry } from "@/lib/storage";
import type { Subject } from "@/lib/supabase/types";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const SHOWN = 3;

/**
 * LES PIÈGES QUI REVIENNENT (lib/error-patterns.ts) — en tête du rail, avant
 * les statistiques. Sobre : trois pièges au plus, une ligne chacun ; on déplie
 * pour voir la question à se poser (pas de solution) et les erreurs en cause.
 * Absent tant que rien ne revient.
 */
export function RecurringPitfalls({ errors, subject, now = new Date() }: { errors: ErrorEntry[]; subject: Subject | null; now?: Date }) {
  const scoped = useMemo(() => (subject ? errors.filter((entry) => entry.subject === subject) : errors), [errors, subject]);
  const pitfalls = useMemo(() => recurringPitfalls(scoped, now).slice(0, SHOWN), [scoped, now]);
  const hotspots = useMemo(() => chapterHotspots(scoped, now).slice(0, 2), [scoped, now]);

  // Rien qui revient : le panneau ne prend pas de place.
  if (pitfalls.length === 0 && hotspots.length === 0) return null;

  return (
    <div className="surface p-6">
      <h2 className="text-[0.9375rem] font-bold text-ink">Pièges qui reviennent</h2>
      <ul className="mt-3 space-y-3">
        {pitfalls.map((recurrence) => (
          <RecurrenceItem key={recurrence.id} recurrence={recurrence} />
        ))}
      </ul>
      {hotspots.length > 0 && (
        <p className="mt-3 text-xs t-meta">
          {hotspots.length > 1 ? "Chapitres qui fuient" : "Chapitre qui fuit"} ce mois-ci : {hotspots.map((h) => `${h.label} (${h.recent})`).join(", ")}
        </p>
      )}
    </div>
  );
}

function RecurrenceItem({ recurrence }: { recurrence: Recurrence }) {
  return (
    <li>
      <details>
        <summary className="flex cursor-pointer items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-ink">{recurrence.label}</span>
          <span className="shrink-0 text-xs tabular t-meta">{recurrence.entries.length} fois</span>
        </summary>
        {recurrence.question && <p className="mt-1 text-sm italic text-ink">{recurrence.question}</p>}
        <ul className="mt-1 space-y-1">
          {recurrence.entries.slice(0, 4).map((entry) => (
            <li key={entry.id} className="text-xs leading-snug t-meta">
              {dateFormat.format(new Date(`${entry.date}T12:00:00`))} · {entry.description}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
