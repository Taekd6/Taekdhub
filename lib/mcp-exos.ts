import { normalizeAttempts, type ExerciseAttempt } from "@/lib/attempts";
import { notesFor, setChapterExos, type ChapterNotes } from "@/lib/chapter-notes";
import {
  addDays,
  addExos,
  attemptForGrade,
  catalogueChapters,
  caseStates,
  chapterStats,
  dueCases,
  entryCases,
  EXO_SOURCE_LABEL,
  EXO_STATUS_LABEL,
  findExo,
  intervalFor,
  weakChapters,
  type ExoEntry,
  type ExoStatus,
  type NewExo,
} from "@/lib/exos";
import type { ProgrammeChapter } from "@/lib/programme-data";
import { normalizeWorkItem, type WorkItem } from "@/lib/storage";
import { createWorkItem } from "@/lib/work-items";
import type { NewChapterError } from "@/lib/mcp-chapter-notes";

/**
 * CE QUE LE CONNECTEUR FAIT DES EXOS — la partie pure des outils `get_exos`,
 * `add_exos` et `log_exos` (app/api/mcp/[key]/route.ts). Le catalogue va dans
 * `chapterNotes` (champ `exos`), les cases cochées dans `attempts`.
 */

const pct = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)} %`);

/** Vue d'ensemble : chapitres, cases dues, points faibles. */
export function describeExosOverview(notes: ChapterNotes[], attempts: ExerciseAttempt[], today: string): string {
  const catalogue = catalogueChapters(notes);
  const states = caseStates(attempts);
  if (!catalogue.length) return "EXOS : aucun catalogue rangé pour l'instant. Ajoute des références avec add_exos (chapitre par chapitre).";
  const lines = [`EXOS au ${today}`];
  const due = dueCases(catalogue, states, today);
  lines.push(`\nÀ REVOIR AUJOURD'HUI (${due.length}) :`);
  for (const item of due.slice(0, 30)) lines.push(`- ${item.chapter.title} · ${item.entry.titre}${item.question ? ` · Q${item.question}` : ""} — dernier : ${EXO_STATUS_LABEL[item.state.status]} le ${item.state.lastDay}${item.state.note ? ` — piège : ${item.state.note}` : ""}`);
  lines.push("\nCHAPITRES :");
  for (const item of catalogue) {
    const stats = chapterStats(item, states, today);
    lines.push(`- ${item.chapter.title} (${item.chapter.id}) : ${stats.done}/${stats.cases} cases faites, maîtrise ${pct(stats.mastery)}, ${stats.seul} seul, ${stats.indices} indices, ${stats.rate} ratées, ${stats.due} à revoir`);
  }
  const weak = weakChapters(catalogue, states, today);
  if (weak.length) {
    lines.push("\nPOINTS FAIBLES :");
    for (const item of weak) lines.push(`- ${item.stats.chapter.title} (${pct(item.stats.mastery)}) : ${item.tip}${item.lastNote ? ` Dernier piège : ${item.lastNote}` : ""}`);
  }
  return lines.join("\n");
}

/** Entrées jamais tentées montrées par source, sans `recherche` : un chapitre peut compter plus de 1 000 oraux BEOS. */
export const UNTRIED_PER_SOURCE = 25;

const foldWords = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Un chapitre : l'état de ses cases. Tout ce qui a déjà été tenté est listé ;
 * le reste au plus `UNTRIED_PER_SOURCE` par source (les plus récents, MP/MPI
 * d'abord), sauf avec `recherche` (tous les mots : concours, année, filière,
 * mot-clé) qui filtre le chapitre entier.
 */
export function describeChapterExos(chapter: ProgrammeChapter, notes: ChapterNotes[], attempts: ExerciseAttempt[], today: string, recherche?: string): string {
  const all = notesFor(notes, chapter.id)?.exos ?? [];
  if (!all.length) return `EXOS · ${chapter.title} : catalogue vide. Ajoute des références avec add_exos.`;
  const states = caseStates(attempts);
  const stats = chapterStats({ chapter, entries: all }, states, today);
  const lines = [`EXOS · ${chapter.title} (${chapter.id}) — ${all.length} entrées, ${stats.done}/${stats.cases} cases faites, maîtrise ${pct(stats.mastery)}, ${stats.due} à revoir`];
  const words = recherche ? foldWords(recherche).split(/\s+/).filter(Boolean) : [];
  const matches = (entry: ExoEntry) => {
    const hay = foldWords(`${entry.titre} ${entry.detail ?? ""} ${entry.concours ?? ""} ${entry.annee ?? ""} ${EXO_SOURCE_LABEL[entry.source]} ${entry.id}`);
    return words.every((word) => hay.includes(word));
  };
  const tried = (entry: ExoEntry) => entryCases(chapter.id, entry).some(({ key }) => states.has(key));
  const mine = (entry: ExoEntry) => (/\bMPI?\b/.test(entry.titre) ? 0 : 1);
  const order = (a: ExoEntry, b: ExoEntry) => mine(a) - mine(b) || (b.annee ?? 0) - (a.annee ?? 0);
  const pool = words.length ? all.filter(matches) : all;
  const shown: ExoEntry[] = pool.filter(tried);
  const hidden = new Map<string, number>();
  for (const source of ["annale", "beos", "manuel", "autre"] as const) {
    const untried = pool.filter((entry) => entry.source === source && !tried(entry));
    const keep = words.length ? untried.slice(0, 80) : [...untried].sort(order).slice(0, UNTRIED_PER_SOURCE);
    shown.push(...keep);
    if (untried.length > keep.length) hidden.set(EXO_SOURCE_LABEL[source], untried.length - keep.length);
  }
  if (words.length) lines.push(`Recherche « ${recherche} » : ${pool.length} entrée(s).`);
  for (const entry of shown) {
    const cases = entryCases(chapter.id, entry).map(({ key, question }) => {
      const state = states.get(key);
      const label = question ? `Q${question}` : "exo";
      if (!state) return `${label}: pas fait`;
      return `${label}: ${EXO_STATUS_LABEL[state.status]}${state.next <= today ? " (à revoir)" : ` (revient le ${state.next})`}`;
    });
    lines.push(`- [${EXO_SOURCE_LABEL[entry.source]}] ${entry.titre} (id ${entry.id})${entry.detail ? ` — ${entry.detail}` : ""}${entry.url ? ` — ${entry.url}` : ""}${entry.page ? ` — ${entry.page}` : ""}\n    ${cases.join(" · ")}`);
  }
  if (hidden.size) lines.push(`Non affichés (jamais faits) : ${[...hidden].map(([label, n]) => `${n} ${label}`).join(", ")}. Pour les voir : get_exos avec \`recherche\` (concours, année, filière ou mot-clé : « centrale 2024 », « mp nilpotent »).`);
  return lines.join("\n");
}

export type AddExosOutcome = { ok: true; items: ChapterNotes[]; value: { added: number; updated: number; total: number } } | { ok: false; error: string };

export function addChapterExos(current: ChapterNotes[], chapter: ProgrammeChapter, inputs: NewExo[], now: Date): AddExosOutcome {
  const known = notesFor(current, chapter.id)?.exos ?? [];
  const result = addExos(known, inputs, now);
  if (!result.ok) return result;
  return { ok: true, items: setChapterExos(current, chapter.id, result.items, now), value: { added: result.added, updated: result.updated, total: result.items.length } };
}

export interface LogExoInput {
  exo: string;
  questions?: string[];
  statut: ExoStatus;
  piege?: string;
}

/** Une case ratée, pour les suites que l'écran Exos donne aussi (carnet d'erreurs, tâche « Refaire »). */
export interface MissedCase {
  entry: ExoEntry;
  question: string | null;
  piege: string | null;
}

export type LogExosOutcome = { ok: true; items: ExerciseAttempt[]; value: { logged: string[]; missed: MissedCase[] } } | { ok: false; error: string };

/** Coche des cases : une tentative par case. L'entrée se donne par identifiant ou par titre. */
export function logChapterExos(currentAttempts: unknown, notes: ChapterNotes[], chapter: ProgrammeChapter, inputs: LogExoInput[], now: Date, today: string): LogExosOutcome {
  const entries = notesFor(notes, chapter.id)?.exos ?? [];
  const attempts = normalizeAttempts(currentAttempts);
  const created: ExerciseAttempt[] = [];
  const logged: string[] = [];
  const missed: MissedCase[] = [];
  for (const input of inputs) {
    const entry = findExo(entries, input.exo);
    if (!entry) return { ok: false, error: `Entrée « ${input.exo} » introuvable dans le catalogue de ${chapter.title} : lis get_exos pour son identifiant, ou ajoute-la avec add_exos.` };
    const questions = input.questions?.length ? input.questions : entry.questions.length ? null : [null];
    if (!questions) return { ok: false, error: `« ${entry.titre} » a des questions (${entry.questions.join(", ")}) : dis lesquelles cocher.` };
    for (const question of questions) {
      if (question !== null && !entry.questions.includes(question)) return { ok: false, error: `Question « ${question} » absente de « ${entry.titre} » (${entry.questions.join(", ") || "aucune"}).` };
      created.push(attemptForGrade({ chapter, entry, question, status: input.statut, note: input.piege }, now, today));
      logged.push(`${entry.titre}${question ? ` · Q${question}` : ""} → ${EXO_STATUS_LABEL[input.statut]}${input.piege?.trim() ? ` (${input.piege.trim()})` : ""}`);
      if (input.statut === "rate") missed.push({ entry, question, piege: input.piege?.trim() || null });
    }
  }
  return { ok: true, items: [...attempts, ...created], value: { logged, missed } };
}

/**
 * Les suites d'un « Raté » coché depuis la conversation — les MÊMES que sur
 * l'écran Exos (hooks/use-exos.ts#grade), pour que l'échec ne se perde pas
 * quel que soit l'endroit où il est noté :
 *   - le piège, s'il est dit, part dans le carnet d'erreurs du chapitre ;
 *   - une tâche « Refaire : … » est datée au jour du retour (3 jours), une
 *     seule par entrée même si plusieurs questions sont ratées.
 */
export function missedFollowUps(chapter: ProgrammeChapter, missed: MissedCase[], today: string): { errors: NewChapterError[]; tasks: { title: string; dueDate: string; note: string }[] } {
  const errors: NewChapterError[] = [];
  const byEntry = new Map<string, { entry: ExoEntry; questions: string[]; pieges: string[] }>();
  for (const { entry, question, piege } of missed) {
    if (piege) errors.push({ description: `${question ? `${entry.titre} · Q${question}` : entry.titre} : ${piege}`.slice(0, 200), type: "méthode", source: "exercice", date: today });
    const group = byEntry.get(entry.id) ?? { entry, questions: [], pieges: [] };
    if (question) group.questions.push(`Q${question}`);
    if (piege) group.pieges.push(piege);
    byEntry.set(entry.id, group);
  }
  const dueDate = addDays(today, intervalFor("rate", 0));
  const tasks = [...byEntry.values()].map(({ entry, questions, pieges }) => ({
    title: `Refaire : ${entry.titre}${questions.length ? ` · ${questions.join(", ")}` : ""}`.slice(0, 120),
    dueDate,
    note: [chapter.title, entry.url ?? null, entry.page ? `Manuel ${entry.page}` : null, ...pieges.map((piege) => `Piège : ${piege}`)].filter(Boolean).join("\n"),
  }));
  return { errors, tasks };
}

/** Ajoute les tâches « Refaire » à la liste des travaux, sans doublon (même titre, même jour, encore à faire). */
export function addRedoTasks(current: unknown, chapter: ProgrammeChapter, tasks: { title: string; dueDate: string; note: string }[], now: Date): { ok: true; items: WorkItem[]; value: number } {
  const items = (Array.isArray(current) ? current : []).map(normalizeWorkItem);
  const taken = new Set(items.filter((item) => item.status !== "abandonné").map((item) => `${item.title}|${item.dueDate}`));
  let added = 0;
  for (const task of tasks) {
    if (taken.has(`${task.title}|${task.dueDate}`)) continue;
    const item = createWorkItem({ title: task.title, kind: "exercices", subject: chapter.subject, estimatedMinutes: 20, dueDate: task.dueDate }, now);
    items.push({ ...item, note: task.note });
    taken.add(`${task.title}|${task.dueDate}`);
    added += 1;
  }
  return { ok: true, items, value: added };
}
