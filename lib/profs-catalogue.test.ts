import { describe, expect, it } from "vitest";
import { PROFS_CATALOGUE_JSON } from "@/data/profs-catalogue.generated";
import { concoursBadge } from "@/lib/exo-concours";
import { mergeBundled, parseProfsCatalogue } from "@/lib/profs-catalogue";
import type { ExoEntry } from "@/lib/exos";

const entry = (id: string): ExoEntry => ({ id, source: "autre", titre: id, questions: [], createdAt: "2026-12-03T00:00:00.000Z" });

describe("parseProfsCatalogue", () => {
  it("lit une ligne complète et une ligne courte", () => {
    const json = JSON.stringify({
      v: 1,
      chapters: {
        "m2-reduction": [
          ["garcin-td-x-1", "Mines-Ponts MP 2015 · Garcin, ex. 1", "https://lgarcin.github.io/a.pdf#page=2", "https://lgarcin.github.io/a.corrige.pdf", 3, "Mines-Ponts", 2015, "Polynômes annulateurs · oral"],
          ["quercia-1", "Quercia, ex. 1", "https://exo7.emath.fr/ficpdf/fic00080.pdf#page=9"],
        ],
      },
    });
    const [full, short] = parseProfsCatalogue(json).get("m2-reduction")!;
    expect(full).toMatchObject({ id: "garcin-td-x-1", source: "autre", niveau: 3, concours: "Mines-Ponts", annee: 2015, urlCorrige: "https://lgarcin.github.io/a.corrige.pdf", detail: "Polynômes annulateurs · oral" });
    expect(short).toMatchObject({ id: "quercia-1", questions: [] });
    expect(short.niveau).toBeUndefined();
  });

  it("écarte un chapitre inconnu, une ligne sans lien et un JSON illisible", () => {
    const json = JSON.stringify({ chapters: { inconnu: [["a", "A", "https://x.fr"]], "m2-evn": [["b", "B", "javascript:alert(1)"], ["c", "C"]] } });
    expect(parseProfsCatalogue(json).size).toBe(0);
    expect(parseProfsCatalogue("{").size).toBe(0);
  });

  it("le fichier livré se lit en entier, sans identifiant en double", () => {
    const catalogue = parseProfsCatalogue(PROFS_CATALOGUE_JSON);
    const all = [...catalogue.values()].flat();
    expect(all.length).toBeGreaterThan(4000);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    expect(catalogue.get("m2-reduction")!.length).toBeGreaterThan(200);
    expect(all.filter((e) => e.concours).length).toBeGreaterThan(800);
  });
});

describe("mergeBundled", () => {
  it("réunit les chapitres sans doubler un identifiant", () => {
    const a = new Map([["m2-evn", [entry("x"), entry("y")]]]);
    const b = new Map([["m2-evn", [entry("y"), entry("z")]], ["m2-probas", [entry("p")]]]);
    const merged = mergeBundled(a, null, b);
    expect(merged.get("m2-evn")!.map((e) => e.id)).toEqual(["x", "y", "z"]);
    expect(merged.get("m2-probas")!.length).toBe(1);
  });
});

describe("pastille X", () => {
  it("reconnaît « X » seul comme concours", () => {
    expect(concoursBadge({ concours: "X", titre: "X MP 2001 · Quercia, ex. 4452", source: "autre" })?.key).toBe("x-ens");
    expect(concoursBadge({ titre: "Exercice 3", source: "autre" })).toBeNull();
  });
});

describe("sujets officiels d'informatique", () => {
  it("une ligne « a » devient une annale, avec ses questions", () => {
    const json = JSON.stringify({
      chapters: {
        "o-automates": [
          ["s1", "CCINP · Option informatique · MP 2019", "https://x.fr/s1.pdf", 0, 0, "CCINP", 2019, 0, "a", 3],
          ["s2", "CCINP · Option informatique · MP 2014", "https://x.fr/s2.pdf", 0, 0, "CCINP", 2014, 0, "a", ["I.1", "II.1"]],
          ["s3", "Sans questions lisibles", "https://x.fr/s3.pdf", 0, 0, "Centrale", 2017, 0, "a"],
        ],
      },
    });
    const [a, b, c] = parseProfsCatalogue(json).get("o-automates")!;
    expect(a).toMatchObject({ source: "annale", questions: ["1", "2", "3"], concours: "CCINP", annee: 2019 });
    expect(b.questions).toEqual(["I.1", "II.1"]);
    expect(c).toMatchObject({ source: "annale", questions: [] });
  });

  it("le fichier livré couvre l'informatique commune et l'option", async () => {
    const { ANNALES_INFO_JSON } = await import("@/data/annales-info.generated");
    const catalogue = parseProfsCatalogue(ANNALES_INFO_JSON);
    const all = [...catalogue.values()].flat();
    expect(new Set(all.map((e) => e.id)).size).toBeGreaterThanOrEqual(30);
    expect(all.every((e) => e.source === "annale" && e.url?.startsWith("https://"))).toBe(true);
    expect(catalogue.has("i-sql")).toBe(true);
    expect(catalogue.has("o-automates")).toBe(true);
  });
});
