import type { BundledCatalogue } from "@/lib/beos-catalogue";
import type { ExoEntry } from "@/lib/exos";
import { PROGRAMME_BY_ID } from "@/lib/programme-data";

/**
 * LES EXOS DE PROFESSEURS LIVRÉS AVEC L'APPLICATION — TD de L. Garcin
 * (lgarcin.github.io, sup et spé, avec l'oral d'origine quand il est indiqué),
 * recueil d'oraux de M. Quercia et fiches de J.-L. Rouget (Exo7), rangés par
 * chapitre par scripts/profs. Même principe que les oraux BEOS
 * (lib/beos-catalogue.ts) : donnée de référence chargée à la demande, jamais
 * synchronisée ; une case cochée reste une tentative `exo:<chapitre>:<id>`.
 * Métadonnées et lien seulement, jamais l'énoncé.
 */

const BUNDLED_DATE = "2026-12-03T00:00:00.000Z";

const httpUrl = (value: unknown) => (typeof value === "string" && /^https:\/\/\S+$/.test(value) ? value : undefined);

/** `[id, titre, url, urlCorrige|0, niveau|0, concours|0, annee|0, detail|0]` → entrée ; `null` si un champ cloche. */
function unpackRow(row: unknown): ExoEntry | null {
  if (!Array.isArray(row)) return null;
  const [id, titre, url, corrige, niveau, concours, annee, detail] = row as unknown[];
  if (typeof id !== "string" || !id || id.length > 80) return null;
  if (typeof titre !== "string" || !titre || titre.length > 160) return null;
  const link = httpUrl(url);
  if (!link) return null;
  const entry: ExoEntry = { id, source: "autre", titre, url: link, questions: [], createdAt: BUNDLED_DATE };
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
