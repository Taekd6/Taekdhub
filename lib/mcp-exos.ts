import { normalizeAttempts, type ExerciseAttempt } from "@/lib/attempts";
import { notesFor, setChapterExos, type ChapterNotes } from "@/lib/chapter-notes";
import {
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
  weakChapters,
  type CaseState,
  type ExoEntry,
  type ExoSource,
  type ExoStatus,
  type NewExo,
} from "@/lib/exos";
import type { ProgrammeChapter } from "@/lib/programme-data";
import type { WikiPlan } from "@/lib/wikiprepa";
import { normalizeReviewItem, type ReviewItem } from "@/lib/storage";
import { addRedoCards, redoCard } from "@/lib/redo-cards";
import type { NewChapterError } from "@/lib/mcp-chapter-notes";

/**
 * CE QUE LE CONNECTEUR FAIT DES EXOS — la partie pure des outils `get_exos`,
 * `add_exos` et `log_exos` (app/api/mcp/[key]/route.ts). Le catalogue va dans
 * `chapterNotes` (champ `exos`), les cases cochées dans `attempts`.
 */

/* ── Lecture : filtres et pages ─────────────────────────────────── */

/** Taille de page par défaut et plafond, pour la liste d'un chapitre et la liste « à revoir ». */
export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 2000;

export type ExoStatutFilter = "pas_fait" | "a_revoir" | "rate" | "tout";

/** Paramètres de lecture de `get_exos` ; tous facultatifs, absents = comportement d'origine (sauf la page). */
export interface ExoQuery {
  recherche?: string;
  /** « MP », « MP/MPI », « PSI »… : au moins une filière en commun. */
  filiere?: string;
  annee_min?: number;
  source?: ExoSource;
  statut?: ExoStatutFilter;
  limite?: number;
  page?: number;
}

export interface PageSlice<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
  from: number;
  to: number;
  size: number;
}

/** Découpe en pages ; une page hors limites rend une liste vide (le texte le dit). */
export function paginate<T>(list: T[], limite?: number, page?: number): PageSlice<T> {
  const size = Math.min(PAGE_SIZE_MAX, Math.max(1, Math.floor(limite ?? PAGE_SIZE_DEFAULT)));
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.max(1, Math.floor(page ?? 1));
  const start = (current - 1) * size;
  const items = list.slice(start, start + size);
  return { items, page: current, pages, total: list.length, from: items.length ? start + 1 : 0, to: start + items.length, size };
}

/** « page p/n — page suivante : page=p+1 » quand il y a une suite ; signale une page hors limites. */
function pageFooter(slice: PageSlice<unknown>): string | null {
  if (slice.page > slice.pages) return `Page ${slice.page} hors limites : ${slice.pages} page(s) de ${slice.size}. Reprends à page=1.`;
  if (slice.page < slice.pages) return `page ${slice.page}/${slice.pages} — page suivante : page=${slice.page + 1} (mêmes autres paramètres)`;
  return null;
}

const pct = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)} %`);

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Mots d'une chaîne, sans accents ni ponctuation : « Centrale-Supélec · MP/MPI 2024 » → centrale, supelec, mp, mpi, 2024. */
const tokens = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);

const KNOWN_FILIERES = new Set(["MP", "MPI", "PC", "PSI", "PT", "TSI", "MP2I", "MPSI", "PCSI", "PTSI", "BCPST", "TPC", "ATS"]);

/** Filières lues dans le titre (le concours « Banque PT » retiré, il n'en est pas une). */
export function entryFilieres(entry: ExoEntry): Set<string> {
  let titre = entry.titre;
  if (entry.concours) titre = titre.split(entry.concours).join(" ");
  titre = titre.replace(/Banque\s+PT/gi, " ");
  return new Set(titre.toUpperCase().split(/[^A-Z0-9]+/).filter((word) => KNOWN_FILIERES.has(word)));
}

/** Année de l'entrée : son champ, sinon la première année lue dans le titre. */
export function entryYear(entry: ExoEntry): number | null {
  if (entry.annee) return entry.annee;
  const match = /\b(19[89]\d|20\d\d)\b/.exec(entry.titre);
  return match ? Number(match[1]) : null;
}

/** « MP », « mp/mpi », « MP, PSI » → filières reconnues (les inconnues gardées telles quelles). */
function parseFilieres(input: string): Set<string> {
  return new Set(input.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean));
}

/** Le texte où cherche `recherche` : tout ce qui est affiché sur la ligne de l'entrée (titre, détail, concours, année, source, identifiant). */
function searchTokens(entry: ExoEntry): string[] {
  return tokens(`${entry.titre} ${entry.detail ?? ""} ${entry.concours ?? ""} ${entry.annee ?? ""} ${EXO_SOURCE_LABEL[entry.source]} ${entry.id}`);
}

/**
 * Concours et année quand le titre ne les dit pas : sans eux, une entrée
 * trouvée par `recherche` (« centrale ») semblait n'avoir aucun rapport.
 */
function hiddenMeta(entry: ExoEntry): string | null {
  const shown = fold(`${entry.titre} ${entry.detail ?? ""}`);
  const parts: string[] = [];
  if (entry.concours && !tokens(entry.concours).every((word) => tokens(shown).includes(word))) parts.push(entry.concours);
  if (entry.annee && !shown.includes(String(entry.annee))) parts.push(String(entry.annee));
  return parts.length ? parts.join(" ") : null;
}

const SOURCE_ORDER: readonly ExoSource[] = ["annale", "beos", "manuel", "autre"];

function entryLine(chapterId: string, entry: ExoEntry, states: Map<string, CaseState>, today: string): string {
  const cases = entryCases(chapterId, entry).map(({ key, question }) => {
    const state = states.get(key);
    const label = question ? `Q${question}` : "exo";
    if (!state) return `${label}: pas fait`;
    return `${label}: ${EXO_STATUS_LABEL[state.status]}${state.next <= today ? " (à revoir)" : ` (revient le ${state.next})`}`;
  });
  const meta = hiddenMeta(entry);
  return `- [${EXO_SOURCE_LABEL[entry.source]}] ${entry.titre} (id ${entry.id})${meta ? ` — ${meta}` : ""}${entry.detail ? ` — ${entry.detail}` : ""}${entry.url ? ` — ${entry.url}` : ""}${entry.page ? ` — ${entry.page}` : ""}\n    ${cases.join(" · ")}`;
}

/* ── Vue d'ensemble ─────────────────────────────────────────────── */

/**
 * Vue d'ensemble : cases à revoir (en pages), chapitres AVEC activité
 * (au moins une case faite ; `tousChapitres` pour tout lister), points faibles.
 */
export function describeExosOverview(notes: ChapterNotes[], attempts: ExerciseAttempt[], today: string, options: { tousChapitres?: boolean; limite?: number; page?: number } = {}): string {
  const catalogue = catalogueChapters(notes);
  const states = caseStates(attempts);
  if (!catalogue.length) return "EXOS : aucun catalogue rangé pour l'instant. Ajoute des références avec add_exos (chapitre par chapitre).";
  const lines = [`EXOS au ${today}`];
  const due = dueCases(catalogue, states, today);
  const slice = paginate(due, options.limite, options.page);
  lines.push(`\nÀ REVOIR AUJOURD'HUI (${due.length})${due.length ? ` — ${slice.items.length} affichées sur ${due.length}${slice.pages > 1 ? `, page ${slice.page}/${slice.pages}` : ""}` : ""} :`);
  for (const item of slice.items) lines.push(`- ${item.chapter.title} · ${item.entry.titre}${item.question ? ` · Q${item.question}` : ""} (id ${item.entry.id}) — dernier : ${EXO_STATUS_LABEL[item.state.status]} le ${item.state.lastDay}${item.state.note ? ` — piège : ${item.state.note}` : ""}`);
  const footer = due.length ? pageFooter(slice) : null;
  if (footer) lines.push(footer);
  const withStats = catalogue.map((item) => ({ item, stats: chapterStats(item, states, today) }));
  const active = options.tousChapitres ? withStats : withStats.filter(({ stats }) => stats.done > 0);
  lines.push(options.tousChapitres ? "\nCHAPITRES :" : `\nCHAPITRES AVEC ACTIVITÉ (${active.length}) :`);
  for (const { item, stats } of active) {
    lines.push(`- ${item.chapter.title} (${item.chapter.id}) : ${stats.done}/${stats.cases} cases faites, maîtrise ${pct(stats.mastery)}, ${stats.seul} seul, ${stats.indices} indices, ${stats.rate} ratées, ${stats.due} à revoir`);
  }
  const idle = withStats.length - active.length;
  if (idle > 0) lines.push(`${idle} autres chapitres sans activité (catalogue seul) — tous_chapitres: true pour les lister.`);
  const weak = weakChapters(catalogue, states, today);
  if (weak.length) {
    lines.push("\nPOINTS FAIBLES :");
    for (const item of weak) lines.push(`- ${item.stats.chapter.title} (${pct(item.stats.mastery)}) : ${item.tip}${item.lastNote ? ` Dernier piège : ${item.lastNote}` : ""}`);
  }
  return lines.join("\n");
}

/* ── Un chapitre ────────────────────────────────────────────────── */

const STATUT_LABEL: Record<ExoStatutFilter, string> = { pas_fait: "jamais tentées", a_revoir: "à revoir aujourd'hui", rate: "dernier essai raté", tout: "toutes" };

/**
 * Un chapitre : ses entrées filtrées, en pages. Ordre : déjà tentées
 * d'abord, puis les jamais faites par source (annales, BEOS, manuels,
 * autres), MP/MPI d'abord puis les plus récentes.
 * `query` peut être une chaîne : c'est alors la `recherche` (ancienne signature).
 */
export function describeChapterExos(chapter: ProgrammeChapter, notes: ChapterNotes[], attempts: ExerciseAttempt[], today: string, query: string | ExoQuery = {}): string {
  const q: ExoQuery = typeof query === "string" ? { recherche: query } : query;
  const all = notesFor(notes, chapter.id)?.exos ?? [];
  if (!all.length) return `EXOS · ${chapter.title} : catalogue vide. Ajoute des références avec add_exos.`;
  const states = caseStates(attempts);
  const stats = chapterStats({ chapter, entries: all }, states, today);
  const lines = [`EXOS · ${chapter.title} (${chapter.id}) — ${all.length} entrées, ${stats.done}/${stats.cases} cases faites, maîtrise ${pct(stats.mastery)}, ${stats.due} à revoir`];
  const bySource = SOURCE_ORDER.map((source) => [source, all.filter((entry) => entry.source === source).length] as const).filter(([, n]) => n > 0);
  lines.push(`Par source : ${bySource.map(([source, n]) => `${EXO_SOURCE_LABEL[source]} ${n}`).join(" · ")}`);

  const words = q.recherche ? tokens(q.recherche) : [];
  const wanted = q.filiere ? parseFilieres(q.filiere) : null;
  const statut = q.statut ?? "tout";
  const caseStatesOf = (entry: ExoEntry) => entryCases(chapter.id, entry).map(({ key }) => states.get(key));
  const tried = (entry: ExoEntry) => caseStatesOf(entry).some(Boolean);
  const keep = (entry: ExoEntry) => {
    if (q.source && entry.source !== q.source) return false;
    if (words.length) {
      const hay = searchTokens(entry);
      if (!words.every((word) => hay.some((token) => token.startsWith(word)))) return false;
    }
    if (wanted) {
      const own = entryFilieres(entry);
      if (![...wanted].some((filiere) => own.has(filiere))) return false;
    }
    if (q.annee_min !== undefined) {
      const year = entryYear(entry);
      if (year === null || year < q.annee_min) return false;
    }
    if (statut === "pas_fait") return !tried(entry);
    if (statut === "a_revoir") return caseStatesOf(entry).some((state) => state && state.next <= today);
    if (statut === "rate") return caseStatesOf(entry).some((state) => state?.status === "rate");
    return true;
  };
  const mine = (entry: ExoEntry) => (/\bMPI?\b/.test(entry.titre) ? 0 : 1);
  const rank = (entry: ExoEntry) => SOURCE_ORDER.indexOf(entry.source);
  const pool = all.filter(keep);
  const ordered = [...pool.filter(tried), ...pool.filter((entry) => !tried(entry)).sort((a, b) => rank(a) - rank(b) || mine(a) - mine(b) || (entryYear(b) ?? 0) - (entryYear(a) ?? 0))];

  const filters = [
    q.filiere ? `filière ${q.filiere}` : null,
    q.annee_min !== undefined ? `année ≥ ${q.annee_min}` : null,
    q.source ? `source ${EXO_SOURCE_LABEL[q.source]}` : null,
    statut !== "tout" ? `statut : ${STATUT_LABEL[statut]}` : null,
  ].filter(Boolean);
  if (q.recherche) lines.push(`Recherche « ${q.recherche} »${filters.length ? `, ${filters.join(", ")}` : ""} : ${pool.length} entrée(s).`);
  else if (filters.length) lines.push(`Filtres : ${filters.join(", ")} : ${pool.length} entrée(s).`);

  const slice = paginate(ordered, q.limite, q.page);
  if (pool.length) lines.push(`Affichées : ${slice.from}–${slice.to} sur ${pool.length} (page ${Math.min(slice.page, slice.pages)}/${slice.pages}). Déjà tentées d'abord, puis jamais faites par source.`);
  for (const entry of slice.items) lines.push(entryLine(chapter.id, entry, states, today));
  const footer = pool.length ? pageFooter(slice) : null;
  if (footer) lines.push(footer);
  if (slice.items.some((entry) => entry.source === "annale" && /wikiprepa\.fr\/concours\/ecrit\//.test(entry.url ?? ""))) lines.push("Plan d'un sujet Wikiprepa (parties, questions, parties qui citent ce chapitre) : get_exos avec exo=<id>.");
  return lines.join("\n");
}

/* ── Une entrée : sa fiche ──────────────────────────────────────── */

/** Identifiant d'épreuve Wikiprepa d'une entrée (« centrale_maths-1_mp-mpi_2024 »), ou `null`. */
export function wikiprepaSlug(entry: ExoEntry): string | null {
  const match = /wikiprepa\.fr\/concours\/ecrit\/([a-z0-9_-]+)/i.exec(entry.url ?? entry.urlCorrige ?? "");
  return match ? match[1].toLowerCase() : null;
}

/** Les mots qui, écrits dans la description d'une partie, la rattachent au chapitre (titre et alias du programme). */
function chapterPatterns(chapter: ProgrammeChapter): RegExp[] {
  const phrases = [chapter.title, ...chapter.aliases].map((phrase) => tokens(phrase).filter((word) => word.length > 2 && !["des", "les", "une", "sur", "aux", "par"].includes(word)));
  return phrases
    .filter((words) => words.length > 0 && words.join("").length >= 4)
    .map((words) => new RegExp(`\\b${words.map((word) => `${word.replace(/[sx]$/, "")}[sx]?`).join("[^a-z0-9]+(?:[a-z]+[^a-z0-9]+){0,2}")}\\b`));
}

/**
 * La fiche d'une entrée : ses cases et, pour un sujet Wikiprepa, le plan
 * lu sur la page du sujet (`plan`, fourni par la route). Les parties dont
 * la description cite le chapitre sont marquées ; rien n'est deviné : sans
 * plan lisible, la fiche le dit.
 */
export function describeExoSheet(chapter: ProgrammeChapter, notes: ChapterNotes[], attempts: ExerciseAttempt[], today: string, query: string, plan?: WikiPlan | { error: string } | null): string {
  const entries = notesFor(notes, chapter.id)?.exos ?? [];
  const entry = findExo(entries, query);
  if (!entry) return `Erreur : entrée « ${query} » introuvable dans le catalogue de ${chapter.title} (get_exos avec ce chapitre pour les identifiants).`;
  const states = caseStates(attempts);
  const filieres = [...entryFilieres(entry)];
  const lines = [`FICHE · ${chapter.title} · [${EXO_SOURCE_LABEL[entry.source]}] ${entry.titre} (id ${entry.id})`];
  const meta = [entry.concours ? `concours ${entry.concours}` : null, entryYear(entry) ? `année ${entryYear(entry)}` : null, filieres.length ? `filière ${filieres.join("/")}` : null, entry.niveau ? `niveau ${"★".repeat(entry.niveau)}` : null].filter(Boolean);
  if (meta.length) lines.push(meta.join(" · "));
  if (entry.detail) lines.push(`Détail : ${entry.detail}`);
  if (entry.url) lines.push(`Lien : ${entry.url}`);
  if (entry.urlCorrige) lines.push(`Corrigé : ${entry.urlCorrige}`);
  if (entry.page) lines.push(`Page : ${entry.page}`);
  lines.push(entryLine(chapter.id, entry, states, today).split("\n")[1].trim());
  if (!wikiprepaSlug(entry)) return lines.join("\n");
  if (!plan) {
    lines.push("Plan Wikiprepa : non lu.");
    return lines.join("\n");
  }
  if ("error" in plan) {
    lines.push(`Plan Wikiprepa : illisible (${plan.error}). Ouvre la page du sujet.`);
    return lines.join("\n");
  }
  if (!plan.parties.length) {
    lines.push("Plan Wikiprepa : la page du sujet ne donne pas de plan par parties.");
    return lines.join("\n");
  }
  const patterns = chapterPatterns(chapter);
  lines.push(`\nPLAN (page Wikiprepa du sujet)${plan.resume ? ` : ${plan.resume}` : ""}`);
  let cited = 0;
  for (const part of plan.parties) {
    const hit = patterns.some((pattern) => pattern.test(fold(`${part.titre} ${part.description}`)));
    if (hit) cited += 1;
    const range = part.questions ? ` — Q${part.questions[0]} à Q${part.questions[1]}` : "";
    lines.push(`- ${hit ? "▶ " : ""}${part.titre}${part.niveau ? ` (${part.niveau})` : ""}${range} : ${part.description}`);
  }
  lines.push(cited ? `▶ = la description de la partie cite « ${chapter.title} » (ou un de ses mots-clés).` : `Aucune description de partie ne cite « ${chapter.title} » mot pour mot : juge d'après le plan.`);
  if (plan.parties.every((part) => !part.questions)) lines.push("Numéros de questions par partie : non donnés par la page (énoncé absent ou non découpé).");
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
 *   - une fiche « quelle idée t'a manqué ? » (lib/redo-cards.ts) part dans
 *     « À revoir », une seule par entrée même si plusieurs questions sont
 *     ratées. Plus de tâche « Refaire » : trop lourd à tenir (2026-12-04).
 */
export function missedFollowUps(chapter: ProgrammeChapter, missed: MissedCase[], today: string, createdAt: string): { errors: NewChapterError[]; cards: ReviewItem[] } {
  const errors: NewChapterError[] = [];
  const byEntry = new Map<string, { entry: ExoEntry; questions: string[]; pieges: string[] }>();
  for (const { entry, question, piege } of missed) {
    if (piege) errors.push({ description: `${question ? `${entry.titre} · Q${question}` : entry.titre} : ${piege}`.slice(0, 200), type: "méthode", source: "exercice", date: today });
    const group = byEntry.get(entry.id) ?? { entry, questions: [], pieges: [] };
    if (question) group.questions.push(`Q${question}`);
    if (piege && !group.pieges.includes(piege)) group.pieges.push(piege);
    byEntry.set(entry.id, group);
  }
  const cards = [...byEntry.values()].map(({ entry, questions, pieges }) =>
    redoCard({ subject: chapter.subject, label: `${entry.titre}${questions.length ? ` · ${questions.join(", ")}` : ""}`, chapterTitle: chapter.title, pieges, url: entry.url ?? null, page: entry.page ?? null, createdAt })
  );
  return { errors, cards };
}

/** Ajoute les fiches « Exo raté » à la collection `reviewItems`, sans doublon. */
export function addRedoCardsTo(current: unknown, cards: ReviewItem[]): { ok: true; items: ReviewItem[]; value: number } {
  const items = (Array.isArray(current) ? current : []).map(normalizeReviewItem).filter((item): item is ReviewItem => item !== null);
  const result = addRedoCards(items, cards);
  return { ok: true, items: result.items, value: result.added };
}
