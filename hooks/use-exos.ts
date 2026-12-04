"use client";

import { useCallback, useMemo } from "react";
import { usePrepahubData } from "@/hooks/use-prepahub-data";
import { useBeosCatalogue } from "@/hooks/use-beos-catalogue";
import { withBundledCatalogue, type BundledCatalogue } from "@/lib/beos-catalogue";
import type { ChapterNotes } from "@/lib/chapter-notes";
import { notesFor, setChapterExos } from "@/lib/chapter-notes";
import { createErrorEntry } from "@/lib/error-log";
import {
  addExos,
  attemptForGrade,
  caseKey,
  caseStates,
  catalogueChapters,
  exoFromUrl,
  lastAttemptOf,
  undoLastAttempt,
  withoutFollowUps,
  withQuestion,
  type CatalogueChapter,
  type ExoEntry,
  type ExoStatus,
  type NewExo,
} from "@/lib/exos";
import type { ProgrammeChapter } from "@/lib/programme-data";
import { abandonWorkItem } from "@/lib/work-items";
import { addRedoCards, isRedoCardOf, redoCard } from "@/lib/redo-cards";

/**
 * Fusion + découpage par chapitre, mémorisés pour TOUT l'onglet : plusieurs
 * composants appellent `useExos()` en même temps (vue d'ensemble, feuilles,
 * chapitre), et chacun refaisait le calcul sur ≈ 18 000 entrées.
 */
let mergedMemo: { own: ChapterNotes[]; bundled: BundledCatalogue | null; notes: ChapterNotes[]; catalogue: CatalogueChapter[] } | null = null;
function mergedCatalogue(own: ChapterNotes[], bundled: BundledCatalogue | null): { notes: ChapterNotes[]; catalogue: CatalogueChapter[] } {
  if (mergedMemo && mergedMemo.own === own && mergedMemo.bundled === bundled) return mergedMemo;
  const notes = withBundledCatalogue(own, bundled);
  mergedMemo = { own, bundled, notes, catalogue: catalogueChapters(notes) };
  return mergedMemo;
}

/** Le jour local (AAAA-MM-JJ). */
export function localToday(): string {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * LES EXOS DE L'ÉLÈVE — catalogue (chapterNotes.exos), cases (attempts) et
 * gestes de l'écran Exos. Tout passe par les collections synchronisées
 * existantes : le connecteur de Claude voit exactement la même chose.
 *
 * Cocher « Raté » fait aussi deux choses, pour que l'échec ne se perde pas :
 *   - le piège noté va dans le carnet d'erreurs du chapitre (onglet Erreurs,
 *     PDF, et les cartes Anki que Claude en tire) ;
 *   - une fiche « quelle idée t'a manqué ? » part dans « À revoir »
 *     (lib/redo-cards.ts) — plus de tâche « Refaire » (2026-12-04).
 */
export function useExos() {
  const data = usePrepahubData();
  const { chapterNotes, attempts, errors, workItems, reviewItems, saveAttempts, saveChapterNotes, saveErrors, saveWorkItems, saveReviewItems, ready } = data;
  const today = localToday();
  // Catalogue AFFICHÉ = celui de l'élève + les oraux BEOS livrés (lib/beos-catalogue.ts).
  // Les écritures ci-dessous partent toujours de `chapterNotes` seul : rien de livré n'est recopié dans ses données.
  const bundled = useBeosCatalogue();
  const { notes, catalogue } = mergedCatalogue(chapterNotes, bundled);
  const states = useMemo(() => caseStates(attempts), [attempts]);

  const grade = useCallback(
    (chapter: ProgrammeChapter, entry: ExoEntry, question: string | null, status: ExoStatus, note?: string) => {
      const now = new Date();
      const day = localToday();
      const attempt = attemptForGrade({ chapter, entry, question, status, note }, now, day);
      saveAttempts([...attempts, attempt]);
      if (status === "rate") {
        const label = question ? `${entry.titre} · Q${question}` : entry.titre;
        if (note?.trim()) {
          const error = createErrorEntry({ subject: chapter.subject, source: "exercice", type: "méthode", description: `${label} : ${note.trim()}`.slice(0, 200) }, now);
          if (error) saveErrors([{ ...error, programmeChapterId: chapter.id }, ...errors]);
        }
        // Plus de tâche « Refaire » (trop lourd à tenir) : une fiche « quelle idée t'a manqué ? » (lib/redo-cards.ts).
        const card = redoCard({ subject: chapter.subject, label, chapterTitle: chapter.title, pieges: note?.trim() ? [note.trim()] : [], url: entry.url ?? null, page: entry.page ?? null, createdAt: attempt.createdAt });
        saveReviewItems(addRedoCards(reviewItems, [card]).items);
      }
      return attempt;
    },
    [attempts, errors, reviewItems, saveAttempts, saveErrors, saveReviewItems]
  );

  const undo = useCallback(
    (chapterId: string, entryId: string, question: string | null) => {
      const key = caseKey(chapterId, entryId, question);
      const last = lastAttemptOf(attempts, key);
      if (!last) return;
      saveAttempts(undoLastAttempt(attempts, key));
      // Un raté annulé emporte la tâche « Refaire » et l'erreur qu'il avait créées (si intactes).
      const kept = withoutFollowUps(last, workItems, errors);
      if (kept.abandon.length) saveWorkItems(kept.abandon.reduce((items, id) => abandonWorkItem(items, id), workItems));
      if (kept.errors.length !== errors.length) saveErrors(kept.errors);
      if (last.result === "échec" && reviewItems.some((item) => isRedoCardOf(item, last.createdAt))) saveReviewItems(reviewItems.filter((item) => !isRedoCardOf(item, last.createdAt)));
    },
    [attempts, workItems, errors, reviewItems, saveAttempts, saveWorkItems, saveErrors, saveReviewItems]
  );

  /** Ajoute des entrées au catalogue d'un chapitre (lien collé ou saisie). Renvoie l'entrée touchée. */
  const addEntries = useCallback(
    (chapter: ProgrammeChapter, inputs: NewExo[]): { ok: true; added: number } | { ok: false; error: string } => {
      const known = notesFor(chapterNotes, chapter.id)?.exos ?? [];
      const result = addExos(known, inputs, new Date());
      if (!result.ok) return result;
      saveChapterNotes(setChapterExos(chapterNotes, chapter.id, result.items, new Date()));
      return { ok: true, added: result.added + result.updated };
    },
    [chapterNotes, saveChapterNotes]
  );

  /** Colle un ou plusieurs liens dans un chapitre ; une question Wikiprepa s'ajoute au sujet s'il existe déjà. */
  const addLinks = useCallback(
    (chapter: ProgrammeChapter, urls: string[]): number => {
      let list = [...(notesFor(chapterNotes, chapter.id)?.exos ?? [])];
      let count = 0;
      for (const url of urls) {
        const parsed = exoFromUrl(url);
        if (!parsed) continue;
        const bare = (url: string) => url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
        const index = list.findIndex((entry) => entry.url && parsed.exo.url && bare(entry.url) === bare(parsed.exo.url) && (!parsed.question || entry.questions.includes(parsed.question)));
        const sameSubject = index >= 0 ? index : list.findIndex((entry) => entry.url && parsed.exo.url && bare(entry.url) === bare(parsed.exo.url));
        if (sameSubject >= 0) {
          list[sameSubject] = withQuestion(list[sameSubject], parsed.question);
        } else {
          const result = addExos(list, [parsed.exo], new Date());
          if (!result.ok) continue;
          list = result.items;
        }
        count += 1;
      }
      if (count) saveChapterNotes(setChapterExos(chapterNotes, chapter.id, list, new Date()));
      return count;
    },
    [chapterNotes, saveChapterNotes]
  );

  const removeEntry = useCallback(
    (chapter: ProgrammeChapter, entryId: string) => {
      const list = (notesFor(chapterNotes, chapter.id)?.exos ?? []).filter((entry) => entry.id !== entryId);
      saveChapterNotes(setChapterExos(chapterNotes, chapter.id, list, new Date()));
    },
    [chapterNotes, saveChapterNotes]
  );

  return { ready, today, notes, catalogue, states, attempts, grade, undo, addEntries, addLinks, removeEntry };
}
