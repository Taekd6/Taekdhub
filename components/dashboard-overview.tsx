"use client";

import { useEffect, useMemo, useState } from "react";
import { HomeTopBar } from "@/components/home/hero";
import { SkyHero } from "@/components/home/sky-hero";
import { EveningWidget, ExamWidget } from "@/components/home/widgets";
import { SeanceDuJour } from "@/components/seance/seance-du-jour";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { addDays, eveningList, mondayOf, nextExam } from "@/lib/week-agenda";
import { Skeleton } from "@/components/ui/state";
import { usePrepahubData } from "@/hooks/use-prepahub-data";

/**
 * ÉCRAN D'ACCUEIL — MINIMALISTE (mission 19, 2026-10-27, demande de l'élève :
 * « les données restent dans le back end, pas dans ce que je vois »).
 *
 * Rôles : Rappels d'Apple est l'outil de l'élève (il range, il coche) ;
 * TaekdHub est celui de Claude (il y entre le travail, il vérifie ce qui est
 * coché). L'accueil montre la SÉANCE DU JOUR (components/seance/seance-du-jour.tsx,
 * ex-écran /aujourdhui, désormais redirigé ici), puis deux widgets : CE SOIR
 * et PROCHAINE ÉPREUVE (components/home/widgets.tsx).
 *
 * Retirés de l'accueil (composants conservés, sans appelant ici) :
 * « En ce moment » (NowWidget) et « Ma semaine » (WeekWidget, doublon de
 * l'onglet Semaine),
 * « Aujourd'hui » (lib/today-view.ts), « À faire » (doublon de Rappels),
 * « Mes chapitres » (dans la navigation), le rappel de sauvegarde (Réglages).
 * Toutes les données restent lues, écrites et synchronisées comme avant.
 */
/** L'heure, rafraîchie chaque minute : « en ce moment », « ce soir ». */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function DashboardOverview() {
  const { workItems, saveWorkItems, preferences, ready } = usePrepahubData();
  const now = useMinute();
  const dayStamp = now.toDateString();
  // Lundi de la semaine, et deux semaines d'agenda (le prochain DS peut être la semaine suivante).
  const monday = useMemo(() => mondayOf(new Date(dayStamp)), [dayStamp]);
  const horizon = useMemo(() => addDays(monday, 14), [monday]);
  const calendar = useCalendarEvents(preferences.calendarFeeds, monday, horizon);

  const evening = useMemo(() => eveningList(workItems, now), [workItems, now]);
  const exam = useMemo(() => nextExam(calendar.events, workItems, now), [calendar.events, workItems, now]);
  const examLabel = exam ? `${exam.title} · ${exam.days === 0 ? "aujourd'hui" : exam.days === 1 ? "demain" : `J-${exam.days}`}` : null;

  const contestDays = preferences.contestDate ? Math.max(0, Math.ceil((new Date(preferences.contestDate).getTime() - now.getTime()) / 86400000)) : null;

  if (!ready) {
    return (
      <div className="mx-auto max-w-[68rem] space-y-6">
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="h-16 w-64" />
        <Skeleton className="h-48 w-full rounded-[1.625rem]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[68rem]">
      <HomeTopBar name={preferences.displayName ?? ""} avatar={preferences.avatarDataUrl} contestDays={contestDays} className="mb-6 lg:hidden" />
      <SkyHero name={preferences.displayName || undefined} examLabel={examLabel} done={evening.filter((entry) => entry.done).length} total={evening.length} className="mb-5 lg:mb-6" />

      {/* ── SÉANCE DU JOUR : les tâches prévues aujourd'hui, chacune avec son raccourci ── */}
      <SeanceDuJour embedded className="mb-5 lg:mb-6" />

      {/* ── WIDGETS : ce soir, la prochaine épreuve ── */}
      <div className="grid grid-cols-1 gap-3 sm:gap-5 md:grid-cols-12">
        <EveningWidget workItems={workItems} saveWorkItems={saveWorkItems} now={now} className="md:col-span-7" />
        <ExamWidget events={calendar.events} workItems={workItems} now={now} className="md:col-span-5" />
      </div>
    </div>
  );
}
