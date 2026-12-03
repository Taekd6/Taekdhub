import { PROGRAMME_BY_ID } from "@/lib/programme-data";
import type { ErrorEntry } from "@/lib/storage";
import type { Subject } from "@/lib/supabase/types";

/**
 * LES PIÈGES QUI REVIENNENT — ce que le carnet d'erreurs ne disait pas.
 *
 * Les compteurs par genre (calcul, méthode…) disent COMMENT on se trompe ;
 * ils ne disent pas qu'on refait LA MÊME erreur. Ici, chaque erreur est lue
 * (description + bonne idée) et rapprochée d'une famille de pièges classiques
 * de prépa, toutes matières. Une famille qui apparaît deux fois n'est plus
 * une étourderie : c'est un réflexe à construire.
 *
 * Pas de solution toute faite : chaque famille pose LA question à se poser
 * avant d'écrire — c'est l'élève qui fabrique sa règle.
 *
 * Deuxième lecture : un chapitre qui accumule les erreurs récentes (« fuite »),
 * quelle que soit leur famille.
 */

export interface PitfallFamily {
  id: string;
  label: string;
  /** Matières où la famille a un sens ; vide = toutes. */
  subjects: Subject[];
  pattern: RegExp;
  /** La question à se poser avant d'écrire. */
  question: string;
}

const MATHS: Subject[] = ["Mathématiques"];
const PHYS: Subject[] = ["Physique", "Chimie"];
const INFO: Subject[] = ["Informatique TC", "Informatique Spé"];

export const PITFALL_FAMILIES: PitfallFamily[] = [
  {
    id: "convergences",
    label: "Modes de convergence confondus",
    subjects: MATHS,
    pattern: /converg\p{L}*\s+(?:uniforme|normale|simple|domin)|\bcv[usn]\b|‖[^‖]*‖\s*∞/iu,
    question: "Quel mode de convergence le théorème que tu veux appliquer exige-t-il, exactement — et lequel as-tu prouvé ?",
  },
  {
    id: "quantificateurs",
    label: "Quantificateurs et négations",
    subjects: MATHS,
    pattern: /n[ée]gation|\bnier\b|quantificat|\bε\b|epsilon|∀|∃|pour tout\b|il existe/iu,
    question: "Écris la négation symbole par symbole : qu'est-ce qui dépend de quoi, et qu'as-tu le droit de choisir ?",
  },
  {
    id: "polynomes-endo",
    label: "Polynôme annulateur, minimal, caractéristique",
    subjects: MATHS,
    pattern: /annulateur|polyn[ôo]me\s+(?:minimal|caract[ée]ristique)|χ|π_?[A-Za-z]?\b(?=.*(?:polyn|minimal))/iu,
    question: "Lequel des trois polynômes connais-tu vraiment ici, et que t'autorise-t-il à conclure sur le spectre ?",
  },
  {
    id: "existence",
    label: "Existence et hypothèses non vérifiées",
    subjects: [],
    pattern: /hypoth[èe]se|domaine|existence|sans justif|non [ée]tabli|avant de savoir|avant d'avoir/iu,
    question: "Avant d'écrire : l'objet existe-t-il, et chaque hypothèse du théorème est-elle vérifiée une par une ?",
  },
  {
    id: "inegalites",
    label: "Inégalités et majorations",
    subjects: MATHS,
    pattern: /major|minor|in[ée]galit|valeur absolue|[⩽≤⩾≥]/iu,
    question: "Ta majoration est-elle vraie pour TOUT élément du domaine, dans le bon sens, et ne dépend-elle que de ce qu'il faut ?",
  },
  {
    id: "interversions",
    label: "Interversions limite, somme, intégrale",
    subjects: MATHS,
    pattern: /interver|s[ée]rie[- ]int[ée]grale|∫\s*f[ₙn]\s*→/iu,
    question: "Quel théorème autorise cette interversion, et sur quel intervalle ses hypothèses sont-elles vraies ?",
  },
  {
    id: "signes-energie",
    label: "Conventions de signe (travail, chaleur)",
    subjects: PHYS,
    pattern: /signe de [WQ]|\b[WQ]\p{L}?\s*[<>]\s*0|re[çc]u par|fournit? (?:du|le) (?:travail|transfert)/iu,
    question: "Pour quel système comptes-tu ce transfert, et le reçoit-il vraiment ?",
  },
  {
    id: "rendement",
    label: "Rendement et efficacité",
    subjects: PHYS,
    pattern: /efficacit|rendement|\bη\b|\bcop\b/iu,
    question: "Qu'est-ce qui est utile, qu'est-ce qui est payé ? Lequel va au numérateur ?",
  },
  {
    id: "complexes-physique",
    label: "Notation complexe en physique",
    subjects: PHYS,
    pattern: /iω|notation complexe|repasser en r[ée]el|r[ée]gime sinuso/iu,
    question: "Qu'est-ce qui oscille vraiment, qu'est-ce qui est constant, et comment repasses-tu au réel à la fin ?",
  },
  {
    id: "homogeneite",
    label: "Formule devinée ou non homogène",
    subjects: PHYS,
    pattern: /homog[ée]n|devin[ée]|dimension|unit[ée]/iu,
    question: "D'où vient cette formule : d'un bilan écrit, ou d'un souvenir ? Vérifie son unité avant de l'utiliser.",
  },
  {
    id: "numerique",
    label: "Applications numériques",
    subjects: PHYS,
    pattern: /arrondi|application num|chiffres significatifs|ordre de grandeur/iu,
    question: "Le résultat a-t-il un ordre de grandeur plausible, et as-tu gardé assez de chiffres jusqu'à la fin ?",
  },
  {
    id: "equilibres-chimie",
    label: "Équilibres, avancement, potentiels",
    subjects: ["Chimie"],
    pattern: /avancement|quotient|constante d'[ée]quilibre|nernst|potentiel|oxydant|r[ée]ducteur/iu,
    question: "As-tu écrit l'équation de réaction ajustée et le tableau d'avancement avant tout calcul ?",
  },
  {
    id: "indices-boucles",
    label: "Indices, boucles, invariants",
    subjects: INFO,
    pattern: /indice|off.?by|\brange\b|boucle|terminaison|invariant|r[ée]cursi/iu,
    question: "Quelle est la valeur de l'indice au premier et au dernier tour, et quel invariant la boucle conserve-t-elle ?",
  },
  {
    id: "complexite",
    label: "Complexité",
    subjects: INFO,
    pattern: /complexit/iu,
    question: "Combien d'opérations élémentaires, en fonction de quoi, dans le pire cas ?",
  },
  {
    id: "temps-anglais",
    label: "Temps verbaux",
    subjects: ["Anglais"],
    pattern: /\bsince\b|\bfor\b|\bago\b|present perfect|pr[ée]t[ée]rit|\btemps\b|tense/iu,
    question: "L'action est-elle terminée, datée, ou dure-t-elle encore ? C'est ce qui choisit le temps.",
  },
  {
    id: "problematique",
    label: "Problématique et plan",
    subjects: ["Français"],
    pattern: /probl[ée]matique|\bplan\b|hors[- ]sujet|th[èe]se|citation|exemple/iu,
    question: "Ta problématique est-elle une vraie question à laquelle chaque partie répond ?",
  },
  {
    id: "lecture",
    label: "Lecture de l'énoncé",
    subjects: [],
    pattern: /mal lu|\blu comme\b|lu [«"]|[ée]nonc[ée] mal|consigne/iu,
    question: "Qu'est-ce que l'énoncé définit, et qu'est-ce qu'il demande exactement ? Relis la question avant de conclure.",
  },
];

export interface Recurrence {
  id: string;
  label: string;
  question: string | null;
  /** Les erreurs concernées, la plus récente d'abord. */
  entries: ErrorEntry[];
  /** Erreurs des 30 derniers jours. */
  recent: number;
  last: string;
  subjects: Subject[];
}

/** Une famille compte à partir de 2 erreurs ; un chapitre « fuit » à partir de 3 erreurs en 30 jours. */
export const RECURRENCE_MIN = 2;
export const HOTSPOT_MIN = 3;
const RECENT_DAYS = 30;

function sinceKey(now: Date, days: number): string {
  const from = new Date(now.getTime() - days * 86_400_000);
  return `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
}

function summarize(id: string, label: string, question: string | null, entries: ErrorEntry[], since: string): Recurrence {
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  return {
    id,
    label,
    question,
    entries: sorted,
    recent: sorted.filter((entry) => entry.date >= since).length,
    last: sorted[0]?.date ?? "",
    subjects: [...new Set(sorted.map((entry) => entry.subject))],
  };
}

/** Les familles de pièges d'une erreur (souvent aucune, parfois plusieurs). */
export function pitfallsOf(entry: ErrorEntry): PitfallFamily[] {
  const text = `${entry.description} ${entry.fix ?? ""}`;
  return PITFALL_FAMILIES.filter((family) => (family.subjects.length === 0 || family.subjects.includes(entry.subject)) && family.pattern.test(text));
}

/** Ordre : d'abord ce qui revient récemment, puis le volume, puis la date. */
function byUrgency(a: Recurrence, b: Recurrence): number {
  return b.recent - a.recent || b.entries.length - a.entries.length || b.last.localeCompare(a.last);
}

/** Les familles de pièges présentes au moins RECURRENCE_MIN fois. */
export function recurringPitfalls(errors: ErrorEntry[], now: Date = new Date()): Recurrence[] {
  const since = sinceKey(now, RECENT_DAYS);
  const groups = new Map<string, ErrorEntry[]>();
  for (const entry of errors) {
    for (const family of pitfallsOf(entry)) {
      const list = groups.get(family.id) ?? [];
      list.push(entry);
      groups.set(family.id, list);
    }
  }
  const out: Recurrence[] = [];
  for (const family of PITFALL_FAMILIES) {
    const entries = groups.get(family.id);
    if (entries && entries.length >= RECURRENCE_MIN) out.push(summarize(family.id, family.label, family.question, entries, since));
  }
  return out.sort(byUrgency);
}

/** Les chapitres du programme où les erreurs s'accumulent (≥ HOTSPOT_MIN sur 30 jours). */
export function chapterHotspots(errors: ErrorEntry[], now: Date = new Date()): Recurrence[] {
  const since = sinceKey(now, RECENT_DAYS);
  const groups = new Map<string, ErrorEntry[]>();
  for (const entry of errors) {
    if (!entry.programmeChapterId || !PROGRAMME_BY_ID.has(entry.programmeChapterId)) continue;
    const list = groups.get(entry.programmeChapterId) ?? [];
    list.push(entry);
    groups.set(entry.programmeChapterId, list);
  }
  const out: Recurrence[] = [];
  for (const [chapterId, entries] of groups) {
    const summary = summarize(`chapitre:${chapterId}`, PROGRAMME_BY_ID.get(chapterId)!.title, null, entries, since);
    if (summary.recent >= HOTSPOT_MIN) out.push(summary);
  }
  return out.sort(byUrgency);
}
