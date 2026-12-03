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

/** Lit la chaîne générée (data/beos-catalogue.generated.ts). Tolérant : une forme inattendue donne un catalogue vide. */
export function parseBundledCatalogue(json: string): BundledCatalogue {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return new Map();
  }
  const chapters = typeof raw === "object" && raw !== null ? (raw as { chapters?: unknown }).chapters : null;
  const out = new Map<string, ExoEntry[]>();
  if (typeof chapters !== "object" || chapters === null) return out;
  for (const [chapterId, list] of Object.entries(chapters)) {
    if (!PROGRAMME_BY_ID.has(chapterId) || !Array.isArray(list)) continue;
    // Données produites par scripts/beos, déjà propres : contrôle léger (≈ 3× plus rapide que
    // normalizeExoEntries sur 12 000 entrées) ; une entrée qui ne colle pas passe par la normalisation complète.
    const entries: ExoEntry[] = [];
    for (const item of list) {
      if (isBundledShape(item)) entries.push({ ...item, questions: [], createdAt: BUNDLED_DATE });
      else entries.push(...normalizeExoEntries([item], BUNDLED_DATE));
    }
    if (entries.length) out.set(chapterId, entries);
  }
  return out;
}

function isBundledShape(item: unknown): item is Omit<ExoEntry, "questions" | "createdAt"> {
  if (typeof item !== "object" || item === null) return false;
  const entry = item as Record<string, unknown>;
  return (
    entry.source === "beos" &&
    typeof entry.id === "string" &&
    typeof entry.titre === "string" &&
    entry.titre.length > 0 &&
    entry.titre.length <= 160 &&
    typeof entry.url === "string" &&
    /^https:\/\/beos\.prepas\.org\/sujet\.php\?id=\d+$/.test(entry.url) &&
    (entry.detail === undefined || (typeof entry.detail === "string" && entry.detail.length <= 200)) &&
    (entry.concours === undefined || (typeof entry.concours === "string" && entry.concours.length <= 60)) &&
    (entry.annee === undefined || (typeof entry.annee === "number" && entry.annee >= 1990 && entry.annee <= 2100))
  );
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
