import { describe, expect, it } from "vitest";
import { chapterHotspots, pitfallsOf, recurringPitfalls } from "@/lib/error-patterns";
import type { ErrorEntry } from "@/lib/storage";
import type { Subject } from "@/lib/supabase/types";

let n = 0;
function err(subject: Subject, description: string, date = "2026-11-29", programmeChapterId?: string): ErrorEntry {
  n += 1;
  return {
    id: `e${n}`,
    subject,
    date,
    source: "exercice",
    type: "méthode",
    description,
    fix: null,
    chapterId: null,
    exerciseId: null,
    ...(programmeChapterId ? { programmeChapterId } : {}),
  } as ErrorEntry;
}

const ids = (entry: ErrorEntry) => pitfallsOf(entry).map((family) => family.id);

describe("pitfallsOf", () => {
  it("reconnaît les pièges classiques de maths", () => {
    expect(ids(err("Mathématiques", "A cru que la convergence de la série pour tout x suffisait à la convergence uniforme"))).toContain("convergences");
    expect(ids(err("Mathématiques", "Compact ⇒ borné : a fixé un seul M dans la négation, donc pas de suite à extraire"))).toContain("quantificateurs");
    expect(ids(err("Mathématiques", "Confusion polynôme annulateur / polynôme caractéristique"))).toContain("polynomes-endo");
    expect(ids(err("Mathématiques", "A seulement montré la divergence pour x < 0, domaine non établi"))).toContain("existence");
    expect(ids(err("Mathématiques", "Interversion série-intégrale : passage aux sommes partielles mal rédigé"))).toContain("interversions");
  });

  it("reconnaît les pièges de physique et d'autres matières", () => {
    expect(ids(err("Physique", "Efficacité du frigo écrite −W/Qf : rapport inversé"))).toContain("rendement");
    expect(ids(err("Physique", "Signe de W : écrit W<0 « car reçu par la machine »"))).toContain("signes-energie");
    expect(ids(err("Physique", "Formule devinée « par homogénéité » au lieu de partir d'un bilan"))).toContain("homogeneite");
    expect(ids(err("Physique", "A appliqué ∂/∂t → iω aussi à la constante T₀"))).toContain("complexes-physique");
    expect(ids(err("Anglais", "Present perfect avec ago"))).toContain("temps-anglais");
    expect(ids(err("Informatique TC", "Boucle : indice de fin décalé de un"))).toContain("indices-boucles");
  });

  it("ne range pas une famille hors de sa matière", () => {
    expect(ids(err("Mathématiques", "Rendement du calcul"))).not.toContain("rendement");
    expect(ids(err("Physique", "Calcul banal"))).toEqual([]);
  });
});

describe("recurringPitfalls", () => {
  const now = new Date("2026-12-03T12:00:00");
  const errors = [
    err("Physique", "Q50 : efficacité écrite η=δW/δQf (inversée)", "2026-11-22"),
    err("Physique", "Efficacité du frigo écrite −W/Qf : rapport inversé", "2026-11-22"),
    err("Physique", "Efficacité de Carnot trouvée négative", "2026-11-22"),
    err("Mathématiques", "Convergence normale : a conclu avec un majorant qui tend vers 0", "2026-11-29"),
    err("Mathématiques", "A pris ε = 1/n dans la définition de la convergence uniforme", "2026-11-29"),
    err("Mathématiques", "Déterminant faux", "2026-10-01"),
  ];

  it("ne garde que ce qui revient, le plus urgent d'abord", () => {
    const found = recurringPitfalls(errors, now);
    expect(found[0]).toMatchObject({ id: "rendement", recent: 3, last: "2026-11-22" });
    expect(found.map((r) => r.id)).toContain("convergences");
    expect(found.every((r) => r.entries.length >= 2)).toBe(true);
    expect(found.find((r) => r.id === "convergences")!.question).toMatch(/\?$/);
  });

  it("rien quand chaque piège n'apparaît qu'une fois", () => {
    expect(recurringPitfalls([err("Physique", "Efficacité inversée")], now)).toEqual([]);
  });
});

describe("chapterHotspots", () => {
  it("signale un chapitre avec au moins 3 erreurs récentes, pas les anciennes", () => {
    const now = new Date("2026-12-03T12:00:00");
    const recent = [1, 2, 3].map(() => err("Mathématiques", "x", "2026-11-29", "m2-suites-fonctions"));
    const old = [1, 2, 3].map(() => err("Mathématiques", "x", "2026-09-01", "m2-reduction"));
    const found = chapterHotspots([...recent, ...old], now);
    expect(found.map((r) => r.id)).toEqual(["chapitre:m2-suites-fonctions"]);
    expect(found[0].label).toBe("Suites et séries de fonctions");
  });
});
