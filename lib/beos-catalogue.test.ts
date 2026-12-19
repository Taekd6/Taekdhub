import { describe, expect, it } from "vitest";
import { BEOS_CATALOGUE_JSON } from "@/data/beos-catalogue.generated";
import { bundledCount, parseBundledCatalogue, withBundledCatalogue } from "@/lib/beos-catalogue";
import type { ChapterNotes } from "@/lib/chapter-notes";
import { caseKey, type ExoEntry } from "@/lib/exos";
import { describeChapterExos, PAGE_SIZE_DEFAULT } from "@/lib/mcp-exos";
import { PROGRAMME_BY_ID } from "@/lib/programme-data";

const oral = (n: number, over: Partial<ExoEntry> = {}): ExoEntry => ({ id: `beos-${n}`, source: "beos", titre: `CCINP · MP ${2010 + (n % 15)} · Réduction ${n}`, url: `https://beos.prepas.org/sujet.php?id=${n}`, questions: [], createdAt: "2026-12-03T00:00:00.000Z", ...over });
const note = (id: string, exos: ExoEntry[]): ChapterNotes => ({ id, cours: null, methodes: [], updatedAt: "2026-11-24T10:00:00.000Z", exos });

describe("catalogue BEOS livré — le fichier généré", () => {
  const bundled = parseBundledCatalogue(BEOS_CATALOGUE_JSON);
  it("se lit, et ne vise que des chapitres du programme", () => {
    expect(bundledCount(bundled)).toBeGreaterThan(10000);
    for (const chapterId of bundled.keys()) expect(PROGRAMME_BY_ID.has(chapterId)).toBe(true);
  });
  it("chaque entrée est un oral BEOS avec son lien, sans énoncé recopié", () => {
    for (const list of bundled.values())
      for (const entry of list) {
        expect(entry.source).toBe("beos");
        expect(entry.url).toMatch(/^https:\/\/beos\.prepas\.org\/sujet\.php\?id=\d+$/);
        expect(entry.id).toBe(`beos-${entry.url!.split("=")[1]}`);
        expect((entry.detail ?? "").length).toBeLessThanOrEqual(200);
      }
  });
  it("format compact : lien, identifiant, concours et détail reconstruits ; une ligne abîmée est ignorée", () => {
    const json = JSON.stringify({
      v: 2,
      dict: ["CCINP", "Mathématiques · Exercice"],
      chapters: { "m2-reduction": [[87, 0, 2012, "MP 2012 · Réduction", 1, "rangé d'après l'énoncé"], [88, -1, 0, "Sans concours", -1], ["x", 0, 2012, "abîmée", 1], [89, 0, 2012, "", 1]] },
    });
    const list = parseBundledCatalogue(json).get("m2-reduction")!;
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: "beos-87", source: "beos", url: "https://beos.prepas.org/sujet.php?id=87", titre: "CCINP · MP 2012 · Réduction", concours: "CCINP", annee: 2012, detail: "Mathématiques · Exercice · rangé d'après l'énoncé" });
    expect(list[1]).toEqual({ id: "beos-88", source: "beos", titre: "Sans concours", url: "https://beos.prepas.org/sujet.php?id=88", questions: [], createdAt: "2026-12-03T00:00:00.000Z" });
  });
  it("une chaîne illisible donne un catalogue vide, sans lever", () => {
    expect(parseBundledCatalogue("{{{").size).toBe(0);
    expect(parseBundledCatalogue('{"chapters":{"inconnu":[{"source":"beos","titre":"x"}]}}').size).toBe(0);
  });
});

describe("withBundledCatalogue — le catalogue de l'élève d'abord, sans doublon", () => {
  const bundled = new Map([["m2-reduction", [oral(1), oral(2), oral(3)]], ["m2-evn", [oral(9)]]]);
  it("ajoute après les entrées de l'élève, en écartant même id ou même lien", () => {
    const own = [oral(1, { titre: "Mon titre à moi" }), { ...oral(77), id: "perso", url: "https://beos.prepas.org/sujet.php?id=2" }];
    const merged = withBundledCatalogue([note("m2-reduction", own)], bundled);
    const exos = merged.find((n) => n.id === "m2-reduction")!.exos!;
    expect(exos.map((e) => e.id)).toEqual(["beos-1", "perso", "beos-3"]);
    expect(exos[0].titre).toBe("Mon titre à moi");
  });
  it("un chapitre sans note chez l'élève apparaît ; les autres gardent leur objet", () => {
    const untouched = note("m2-series-entieres", [oral(50)]);
    const merged = withBundledCatalogue([untouched, note("m2-reduction", [])], bundled);
    expect(merged[0]).toBe(untouched);
    expect(merged.find((n) => n.id === "m2-evn")?.exos?.[0].id).toBe("beos-9");
  });
  it("sans catalogue livré, rien ne change", () => {
    const notes = [note("m2-reduction", [oral(1)])];
    expect(withBundledCatalogue(notes, null)).toBe(notes);
  });
});

describe("get_exos sur un gros chapitre — lisible pour Claude", () => {
  const many = Array.from({ length: 300 }, (_, i) => oral(i + 1));
  const notes = [note("m2-reduction", many)];
  const reduction = PROGRAMME_BY_ID.get("m2-reduction")!;
  const tried = { id: "a1", exerciseKey: caseKey("m2-reduction", "beos-200", null), label: "x", subject: "Mathématiques", chapterId: "m2-reduction", origin: "exercice", day: "2026-12-01", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", result: "réussi", help: "sans", minutes: null, plannedMinutes: null, cause: null, lackOfTime: false } as never;

  it("une page à la fois, déjà tentées d'abord, et dit comment voir la suite", () => {
    const text = describeChapterExos(reduction, notes, [tried], "2026-12-03");
    const lines = text.match(/^- \[BEOS\]/gm) ?? [];
    expect(lines).toHaveLength(PAGE_SIZE_DEFAULT);
    expect(text.split("\n").find((line) => line.startsWith("- ["))).toMatch(/id beos-200\)/);
    expect(text).toMatch(/Affichées : 1–25 sur 300 \(page 1\/12\)/);
    expect(text).toMatch(/page 1\/12 — page suivante : page=2/);
  });
  it("`recherche` filtre tout le chapitre (tous les mots, sans accents)", () => {
    const text = describeChapterExos(reduction, notes, [], "2026-12-03", "reduction 2014 ccinp");
    const hits = text.match(/^- \[BEOS\]/gm) ?? [];
    expect(hits.length).toBe(many.filter((e) => e.titre.includes("2014")).length);
    expect(text).toMatch(/Recherche « reduction 2014 ccinp »/);
  });
});
