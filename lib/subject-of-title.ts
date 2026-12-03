import type { Subject } from "@/lib/supabase/types";

/**
 * LA MATIÈRE D'APRÈS UN TITRE — « Colle de physique », « DM maths 7 ».
 * Partagé par l'agenda (lib/calendar.ts) et le formulaire d'échéance ; dans
 * son propre module pour que le formulaire n'embarque pas ical.js avec.
 */
const SUBJECT_PATTERNS: Array<[RegExp, Subject]> = [
  [/\bmath/i, "Mathématiques"],
  [/\bchimi|\bcristallo/i, "Chimie"],
  [/\bphysi/i, "Physique"],
  [/\binfo\s*(sp[eé]|option)|\boption\s*info|\bocaml/i, "Informatique Spé"],
  [/\binfo|\bpython/i, "Informatique TC"],
  [/\bfran[cç]ais|\bphilo|\blettres/i, "Français"],
  [/\banglais|\benglish/i, "Anglais"],
];

export function subjectOfTitle(title: string): Subject | null {
  for (const [pattern, subject] of SUBJECT_PATTERNS)
    if (pattern.test(title)) return subject;
  return null;
}
