import type { ChapterNotes } from "@/lib/chapter-notes";
import { normalizeExoEntries, type ExoEntry } from "@/lib/exos";
import { PROGRAMME_BY_ID } from "@/lib/programme-data";

/**
 * LES ORAUX BEOS LIVRÉS AVEC L'APPLICATION — tout beos.prepas.org (filières
 * MP, MPI, PC, PSI, PT, TSI), rangé par chapitre par scripts/beos.
 *
 * Pourquoi pas dans `chapterNotes` comme le reste du catalogue : c'est une
 * donnée de RÉFÉRENCE, la même pour tout le monde, ≈ 12 000 entrées. Dans les
 * données synchronisées, elle aurait triplé le poids du catalogue (2,3 →
 * 6 millions de caractères) : téléchargement, compression (≈ 2 s par
 * réception sur ordinateur, bien plus sur iPad) et envoi de 6 Mo à chaque
 * lien ajouté. Ici elle est chargée une fois, à la demande, et mise en cache
 * par le navigateur comme le reste du code.
 *
 * Ce qui appartient à l'élève ne change pas : une case cochée reste une
 * tentative `exo:<chapitre>:beos-<n>` (lib/exos.ts), synchronisée comme
 * avant. Ses propres entrées passent toujours en premier ; un oral déjà
 * présent chez lui (même identifiant ou même lien) n'est pas doublé.
 */

export type BundledCatalogue = ReadonlyMap<string, ExoEntry[]>;

/** Date de référence des entrées livrées (aucune n'a de `createdAt` propre). */
const BUNDLED_DATE = "2026-12-03T00:00:00.000Z";

/**
 * Lit la chaîne générée (data/beos-catalogue.generated.ts, format v2 décrit
 * dans scripts/beos/emit.mjs). Tolérant : une forme inattendue donne un
 * catalogue vide, une entrée illisible est ignorée. Les entrées objet (ancien
 * format) passent par la normalisation complète.
 */
export function parseBundledCatalogue(json: string): BundledCatalogue {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return new Map();
  }
  const out = new Map<string, ExoEntry[]>();
  if (typeof raw !== "object" || raw === null) return out;
  const { chapters, dict } = raw as { chapters?: unknown; dict?: unknown };
  if (typeof chapters !== "object" || chapters === null) return out;
  const words = Array.isArray(dict) ? dict.map((word) => (typeof word === "string" ? word : "")) : [];
  for (const [chapterId, list] of Object.entries(chapters)) {
    if (!PROGRAMME_BY_ID.has(chapterId) || !Array.isArray(list)) continue;
    const entries: ExoEntry[] = [];
    for (const item of list) {
      if (Array.isArray(item)) {
        const entry = unpackEntry(item, words);
        if (entry) entries.push(entry);
      } else entries.push(...normalizeExoEntries([item], BUNDLED_DATE));
    }
    if (entries.length) out.set(chapterId, entries);
  }
  return out;
}

/** `[n, concours, annee, titre, début du détail, suite?]` → entrée ; `null` si un champ cloche. */
function unpackEntry(item: unknown[], words: string[]): ExoEntry | null {
  const [n, c, annee, rest, d, suite] = item;
  if (!Number.isInteger(n) || (n as number) <= 0 || typeof rest !== "string" || !rest) return null;
  const concours = typeof c === "number" && c >= 0 ? words[c] || undefined : undefined;
  const titre = concours ? `${concours} · ${rest}` : rest;
  const head = typeof d === "number" && d >= 0 ? words[d] || undefined : undefined;
  const detail = head && typeof suite === "string" && suite ? `${head} · ${suite}` : head;
  if (titre.length > 160 || (detail?.length ?? 0) > 200) return null;
  const entry: ExoEntry = {
    id: `beos-${n}`,
    source: "beos",
    titre,
    url: `https://beos.prepas.org/sujet.php?id=${n}`,
    questions: [],
    createdAt: BUNDLED_DATE,
  };
  if (detail) entry.detail = detail;
  if (concours) entry.concours = concours;
  if (typeof annee === "number" && annee >= 1990 && annee <= 2100) entry.annee = annee;
  return entry;
}

const bare = (url: string | undefined) => (url ? url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase() : "");

/**
 * Le catalogue de l'élève complété par les entrées livrées. Les chapitres
 * sans entrée livrée gardent leur objet (références stables pour React) ; un
 * chapitre sans note chez l'élève en reçoit une, vide, le temps de l'affichage.
 * Rien n'est écrit : le résultat ne doit jamais repartir vers `saveChapterNotes`.
 */
export function withBundledCatalogue(notes: ChapterNotes[], bundled: BundledCatalogue | null): ChapterNotes[] {
  if (!bundled || bundled.size === 0) return notes;
  const seen = new Set<string>();
  const merged = notes.map((note) => {
    seen.add(note.id);
    const extra = bundled.get(note.id);
    if (!extra) return note;
    const own = note.exos ?? [];
    const ids = new Set(own.map((entry) => entry.id));
    const urls = new Set(own.map((entry) => bare(entry.url)).filter(Boolean));
    const added = extra.filter((entry) => !ids.has(entry.id) && !urls.has(bare(entry.url)));
    return added.length ? { ...note, exos: [...own, ...added] } : note;
  });
  for (const [chapterId, extra] of bundled) {
    if (!seen.has(chapterId)) merged.push({ id: chapterId, cours: null, methodes: [], updatedAt: new Date(0).toISOString(), exos: extra });
  }
  return merged;
}

/** Nombre d'entrées livrées (pour l'affichage et les comptes rendus). */
export function bundledCount(bundled: BundledCatalogue | null): number {
  let total = 0;
  for (const list of bundled?.values() ?? []) total += list.length;
  return total;
}
