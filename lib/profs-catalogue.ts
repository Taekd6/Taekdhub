import type { BundledCatalogue } from "@/lib/beos-catalogue";
import { QUESTIONS_MAX, questionLabels, type ExoEntry } from "@/lib/exos";
import { PROGRAMME_BY_ID } from "@/lib/programme-data";

/**
 * LES EXOS DE PROFESSEURS LIVRÉS AVEC L'APPLICATION — TD de L. Garcin
 * (lgarcin.github.io, sup et spé, avec l'oral d'origine quand il est indiqué),
 * recueil d'oraux de M. Quercia et fiches de J.-L. Rouget (Exo7), rangés par
 * chapitre par scripts/profs. Même principe que les oraux BEOS
 * (lib/beos-catalogue.ts) : donnée de référence chargée à la demande, jamais
 * synchronisée ; une case cochée reste une tentative `exo:<chapitre>:<id>`.
 * Métadonnées et lien seulement, jamais l'énoncé.
 *
 * Même format pour les sujets officiels d'informatique (scripts/annales,
 * data/annales-info.generated.ts), marqués « annale » avec leurs questions.
 */

const BUNDLED_DATE = "2026-12-03T00:00:00.000Z";

const httpUrl = (value: unknown) => (typeof value === "string" && /^https:\/\/\S+$/.test(value) ? value : undefined);

/** Libellés lus dans une ligne : un nombre n → « 1 »…« n », ou une liste de libellés courts. */
function unpackQuestions(value: unknown): string[] {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return questionLabels(value);
  if (!Array.isArray(value)) return [];
  return value.filter((q): q is string => typeof q === "string" && q.length > 0 && q.length <= 12).slice(0, QUESTIONS_MAX);
}

/**
 * `[id, titre, url, urlCorrige|0, niveau|0, concours|0, annee|0, detail|0, "a"|0, questions|0]` → entrée ;
 * `null` si un champ cloche. `"a"` marque un sujet officiel (source annale, une case par question).
 */
function unpackRow(row: unknown): ExoEntry | null {
  if (!Array.isArray(row)) return null;
  const [id, titre, url, corrige, niveau, concours, annee, detail, kind, questions] = row as unknown[];
  if (typeof id !== "string" || !id || id.length > 80) return null;
  if (typeof titre !== "string" || !titre || titre.length > 160) return null;
  const link = httpUrl(url);
  if (!link) return null;
  const entry: ExoEntry = kind === "a"
    ? { id, source: "annale", titre, url: link, questions: unpackQuestions(questions), createdAt: BUNDLED_DATE }
    : { id, source: "autre", titre, url: link, questions: [], createdAt: BUNDLED_DATE };
  const linkCorrige = httpUrl(corrige);
  if (linkCorrige) entry.urlCorrige = linkCorrige;
  if (niveau === 1 || niveau === 2 || niveau === 3) entry.niveau = niveau;
  if (typeof concours === "string" && concours && concours.length <= 60) entry.concours = concours;
  if (typeof annee === "number" && Number.isInteger(annee) && annee >= 1990 && annee <= 2100) entry.annee = annee;
  if (typeof detail === "string" && detail && detail.length <= 200) entry.detail = detail;
  return entry;
}

/** Lit la chaîne générée (data/profs-catalogue.generated.ts). Tolérant : forme inattendue → catalogue vide. */
export function parseProfsCatalogue(json: string): BundledCatalogue {
  const out = new Map<string, ExoEntry[]>();
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return out;
  }
  const chapters = typeof raw === "object" && raw !== null ? (raw as { chapters?: unknown }).chapters : null;
  if (typeof chapters !== "object" || chapters === null) return out;
  for (const [chapterId, list] of Object.entries(chapters)) {
    if (!PROGRAMME_BY_ID.has(chapterId) || !Array.isArray(list)) continue;
    const entries = list.map(unpackRow).filter((entry): entry is ExoEntry => entry !== null);
    if (entries.length) out.set(chapterId, entries);
  }
  return out;
}

/** Réunit plusieurs catalogues livrés, chapitre par chapitre, sans doubler un identifiant. */
export function mergeBundled(...catalogues: Array<BundledCatalogue | null>): BundledCatalogue {
  const out = new Map<string, ExoEntry[]>();
  for (const catalogue of catalogues) {
    for (const [chapterId, list] of catalogue ?? []) {
      const current = out.get(chapterId);
      if (!current) {
        out.set(chapterId, list);
        continue;
      }
      const ids = new Set(current.map((entry) => entry.id));
      out.set(chapterId, [...current, ...list.filter((entry) => !ids.has(entry.id))]);
    }
  }
  return out;
}
