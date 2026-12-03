"use client";

import { useMemo } from "react";
import { chapterHotspots, recurringPitfalls, type Recurrence } from "@/lib/error-patterns";
import type { ErrorEntry } from "@/lib/storage";
import type { Subject } from "@/lib/supabase/types";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const SHOWN = 4;

/**
 * LES PIÈGES QUI REVIENNENT (lib/error-patterns.ts) — en tête du rail, avant
 * les statistiques : c'est ce qui se travaille en premier. Chaque piège pose
 * une question, pas une solution ; les erreurs en cause sont dépliables.
 */
export function RecurringPitfalls({ errors, subject, now = new Date() }: { errors: ErrorEntry[]; subject: Subject | null; now?: Date }) {
  const scoped = useMemo(() => (subject ? errors.filter((entry) => entry.subject === subject) : errors), [errors, subject]);
  const pitfalls = useMemo(() => recurringPitfalls(scoped, now).slice(0, SHOWN), [scoped, now]);
  const hotspots = useMemo(() => chapterHotspots(scoped, now).slice(0, 3), [scoped, now]);

  if (pitfalls.length === 0 && hotspots.length === 0) {
    return (
      <div>
        <h2 className="text-[0.9375rem] font-bold text-ink">Pièges qui reviennent</h2>
        <p className="mt-1 text-sm t-meta">
          Rien ne revient deux fois pour l&apos;instant. Dès qu&apos;un même piège réapparaît, il s&apos;affiche ici avec la question à te poser.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[0.9375rem] font-bold text-ink">Pièges qui reviennent</h2>
        <p className="mt-1 text-sm t-meta">Deux fois, ce n&apos;est plus une étourderie. Écris ta règle en une ligne, puis relis-la avant chaque DS.</p>
      </div>
      {pitfalls.length > 0 && (
        <ul className="space-y-3">
          {pitfalls.map((recurrence) => (
            <RecurrenceItem key={recurrence.id} recurrence={recurrence} showSubjects={!subject} />
          ))}
        </ul>
      )}
      {hotspots.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink">Chapitres qui fuient (30 jours)</h3>
          <ul className="mt-2 space-y-3">
            {hotspots.map((recurrence) => (
              <RecurrenceItem key={recurrence.id} recurrence={recurrence} showSubjects={false} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RecurrenceItem({ recurrence, showSubjects }: { recurrence: Recurrence; showSubjects: boolean }) {
  const total = recurrence.entries.length;
  const last = recurrence.last ? dateFormat.format(new Date(`${recurrence.last}T12:00:00`)) : "";
  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-ink">{recurrence.label}</span>
        <span className="shrink-0 text-xs tabular t-meta">
          {total} fois{recurrence.recent > 0 && recurrence.recent < total ? ` · ${recurrence.recent} ce mois-ci` : ""}
        </span>
      </div>
      <p className="mt-0.5 text-xs t-meta">
        Dernière le {last}
        {showSubjects ? ` · ${recurrence.subjects.join(", ")}` : ""}
      </p>
      {recurrence.question && <p className="mt-2 text-sm italic text-ink">{recurrence.question}</p>}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs t-meta">Voir les erreurs</summary>
        <ul className="mt-1 space-y-1">
          {recurrence.entries.slice(0, 6).map((entry) => (
            <li key={entry.id} className="text-xs leading-snug">
              <span className="t-meta">{dateFormat.format(new Date(`${entry.date}T12:00:00`))} · </span>
              {entry.description}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
