import { REVIEW_ANSWER_MAX, REVIEW_TEXT_MAX } from "@/lib/review-items";
import type { ReviewItem, WorkItem } from "@/lib/storage";
import type { Subject } from "@/lib/supabase/types";
import { abandonWorkItem } from "@/lib/work-items";

/**
 * EXO RATÉ → UNE CARTE, PLUS UNE TÂCHE « REFAIRE ».
 *
 * Demande de l'élève (2026-12-04) : refaire un exo entier trois jours après
 * un échec est irréaliste en prépa (« pas le temps »), et ces tâches
 * remplissaient sa liste. Un raté devient donc UNE fiche de révision
 * (collection `reviewItems`, révisée par FSRS dans « À revoir ») :
 *   - recto : l'exo et la question « quelle idée t'a manqué ? » ;
 *   - verso : le piège noté (le pourquoi), et le lien du corrigé.
 * 20 secondes à revoir, au bon moment, au lieu de 20 minutes à refaire.
 *
 * La fiche porte le `createdAt` de la tentative ratée : annuler le raté
 * (bouton « annuler » de l'écran Exos) la retrouve et l'enlève.
 */

export const REDO_PREFIX = "Exo raté — ";
const QUESTION = " : quelle idée t'a manqué ?";

export interface RedoCardInput {
  subject: Subject;
  /** « Titre de l'exo · Q3 », tel qu'affiché dans l'écran Exos. */
  label: string;
  chapterTitle: string;
  pieges: string[];
  url?: string | null;
  page?: string | null;
  /** Le `createdAt` de la tentative ratée. */
  createdAt: string;
  id?: string;
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function redoCard(input: RedoCardInput): ReviewItem {
  const head = `${REDO_PREFIX}${input.label} (${input.chapterTitle})`;
  const text = clip(head, REVIEW_TEXT_MAX - QUESTION.length) + QUESTION;
  const pieges = input.pieges.map((p) => p.trim()).filter(Boolean);
  const where = [input.url ? `Corrigé : ${input.url}` : null, input.page ? `Manuel ${input.page}` : null].filter(Boolean).join("\n");
  const body = pieges.length ? pieges.join("\n") : "Aucun piège noté : relis le corrigé et retiens l'idée clé en une phrase.";
  const answer = where ? `${clip(body, REVIEW_ANSWER_MAX - where.length - 1)}\n${where}` : clip(body, REVIEW_ANSWER_MAX);
  return {
    id: input.id ?? crypto.randomUUID(),
    subject: input.subject,
    text,
    kind: "à revoir",
    createdAt: input.createdAt,
    doneAt: null,
    answer: clip(answer, REVIEW_ANSWER_MAX),
  };
}

/** La fiche née d'une tentative ratée (même `createdAt`), tant qu'elle n'a jamais été révisée. */
export function isRedoCardOf(item: ReviewItem, createdAt: string): boolean {
  return item.createdAt === createdAt && item.text.startsWith(REDO_PREFIX) && !item.srs && item.doneAt === null;
}

/** Ajoute des fiches sans doublon (même identifiant, ou même recto encore ouvert). */
export function addRedoCards(items: ReviewItem[], cards: ReviewItem[]): { items: ReviewItem[]; added: number } {
  const ids = new Set(items.map((item) => item.id));
  const open = new Set(items.filter((item) => item.doneAt === null).map((item) => item.text));
  const next = [...items];
  let added = 0;
  for (const card of cards) {
    if (ids.has(card.id) || open.has(card.text)) continue;
    next.push(card);
    ids.add(card.id);
    open.add(card.text);
    added += 1;
  }
  return { items: next, added };
}

const REDO_TASK = "Refaire : ";

/**
 * CONVERSION DES ANCIENNES TÂCHES « Refaire : … » encore à faire : chacune
 * devient une fiche (identifiant dérivé de la tâche, donc jamais en double,
 * même si deux appareils convertissent en même temps), puis la tâche passe
 * « abandonnée » (une tâche ne se supprime pas : la fusion la ressusciterait).
 * Le piège et le lien sont repris de la note de la tâche.
 */
export function convertRedoTasks(workItems: WorkItem[], reviewItems: ReviewItem[]): { workItems: WorkItem[]; reviewItems: ReviewItem[]; converted: number } {
  const tasks = workItems.filter((item) => item.title.startsWith(REDO_TASK) && (item.status === "à faire" || item.status === "en cours"));
  if (!tasks.length) return { workItems, reviewItems, converted: 0 };
  const cards = tasks.map((task) => {
    const lines = (task.note ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
    const pieges = lines.filter((line) => line.startsWith("Piège : ")).map((line) => line.slice("Piège : ".length));
    const url = lines.find((line) => /^https?:\/\//.test(line)) ?? null;
    const page = lines.find((line) => line.startsWith("Manuel "))?.slice("Manuel ".length) ?? null;
    const chapterTitle = lines.find((line) => !line.startsWith("Piège : ") && !/^https?:\/\//.test(line) && !line.startsWith("Manuel ")) ?? "exercice";
    return redoCard({ id: `redo-${task.id}`, subject: task.subject ?? "Mathématiques", label: task.title.slice(REDO_TASK.length), chapterTitle, pieges, url, page, createdAt: task.createdAt });
  });
  const { items } = addRedoCards(reviewItems, cards);
  const next = tasks.reduce((all, task) => abandonWorkItem(all, task.id), workItems);
  return { workItems: next, reviewItems: items, converted: tasks.length };
}
