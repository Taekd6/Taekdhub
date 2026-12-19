import { describe, expect, it } from "vitest";
import type { ExerciseAttempt } from "@/lib/attempts";
import type { ChapterNotes } from "@/lib/chapter-notes";
import { caseKey, type ExoEntry, type ExoStatus } from "@/lib/exos";
import { describeChapterExos, describeExoSheet, describeExosOverview, entryFilieres, paginate, wikiprepaSlug } from "@/lib/mcp-exos";
import { PROGRAMME, PROGRAMME_BY_ID } from "@/lib/programme-data";
import { parseWikiPlan } from "@/lib/wikiprepa";

/**
 * get_exos POUR CLAUDE — filtres, pages, vue d'ensemble réduite, fiche
 * d'une annale Wikiprepa. Données fabriquées ici, aucune base contactée.
 */

const series = PROGRAMME_BY_ID.get("m2-series-entieres")!;
const DAY = "2026-12-19";
const CREATED = "2026-12-01T00:00:00.000Z";

const exo = (over: Partial<ExoEntry> & Pick<ExoEntry, "id" | "titre">): ExoEntry => ({ source: "beos", questions: [], createdAt: CREATED, ...over });
const note = (id: string, exos: ExoEntry[]): ChapterNotes => ({ id, cours: null, methodes: [], updatedAt: CREATED, exos });

let clock = 0;
function attempt(chapterId: string, entryId: string, day: string, status: ExoStatus, question: string | null = null): ExerciseAttempt {
  clock += 1;
  const stamp = new Date(new Date(`${day}T08:00:00Z`).getTime() + clock).toISOString();
  return {
    id: `t${clock}`,
    exerciseKey: caseKey(chapterId, entryId, question),
    label: entryId,
    subject: "Mathématiques",
    chapterId,
    origin: "exercice",
    day,
    createdAt: stamp,
    updatedAt: stamp,
    result: status === "rate" ? "échec" : "réussi",
    help: status === "indices" ? "indices" : "sans",
    minutes: null,
    plannedMinutes: null,
    cause: null,
    lackOfTime: false,
    gradeId: null,
    note: null,
  };
}

const ENTRIES: ExoEntry[] = [
  exo({ id: "wp-centrale_maths-1_mp-mpi_2024", source: "annale", titre: "Centrale Maths 1 · MP/MPI 2024", url: "https://wikiprepa.fr/concours/ecrit/centrale_maths-1_mp-mpi_2024", annee: 2024 }),
  exo({ id: "wp-ccinp_maths_psi_2016", source: "annale", titre: "CCINP Maths · PSI 2016", url: "https://wikiprepa.fr/concours/ecrit/ccinp_maths_psi_2016", annee: 2016 }),
  // Entrée rangée à la main : le concours et l'année ne sont pas dans le titre.
  exo({ id: "ecd7ab55-e186-479d-b6d8-8633475275fa", titre: "Convergence uniforme - Développement en série entière #9119", url: "https://beos.prepas.org/sujet.php?id=9119", concours: "Centrale-Supélec", annee: 2025 }),
  exo({ id: "beos-1", titre: "Centrale-Supélec · MP 2015 · Séries entières", concours: "Centrale-Supélec", annee: 2015 }),
  exo({ id: "beos-2", titre: "CCINP · MPI 2023 · Séries entières", concours: "CCINP", annee: 2023 }),
  exo({ id: "beos-3", titre: "Banque PT · PSI 2022 · Composition et séries entières", concours: "Banque PT", annee: 2022 }),
  exo({ id: "beos-4", titre: "Mines-Ponts · MP 2021 · Composition de séries", concours: "Mines-Ponts", annee: 2021 }),
  exo({ id: "garcin-1", source: "autre", titre: "Centrale-Supélec MP 2018 · Garcin, Révisions oraux, ex. 156", concours: "Centrale-Supélec", annee: 2018 }),
];
const NOTES = [note("m2-series-entieres", ENTRIES)];
const ATTEMPTS = [attempt("m2-series-entieres", "beos-1", "2026-12-10", "rate"), attempt("m2-series-entieres", "beos-2", "2026-12-18", "seul")];

const listed = (text: string) => [...text.matchAll(/\(id ([^)]+)\)/g)].map((m) => m[1]);

describe("get_exos — recherche", () => {
  it("une entrée trouvée par un champ caché (concours, année) l'affiche sur sa ligne", () => {
    const text = describeChapterExos(series, NOTES, [], DAY, { recherche: "centrale" });
    expect(listed(text)).toContain("ecd7ab55-e186-479d-b6d8-8633475275fa");
    expect(text).toMatch(/#9119 \(id ecd7ab55-e186-479d-b6d8-8633475275fa\) — Centrale-Supélec 2025/);
    // Le concours déjà dans le titre n'est pas répété.
    expect(text).not.toMatch(/beos-1\) — Centrale-Supélec/);
  });
  it("cherche en début de mot : « mp » ne trouve plus « Composition »", () => {
    const ids = listed(describeChapterExos(series, NOTES, [], DAY, { recherche: "mp" }));
    expect(ids).toContain("beos-1");
    expect(ids).toContain("beos-2"); // MPI commence par mp
    expect(ids).toContain("beos-4");
    expect(ids).not.toContain("beos-3"); // « Composition » contient « mp » mais ne commence pas par
    expect(ids).not.toContain("beos-3");
  });
  it("l'ancienne signature (recherche en chaîne) marche toujours", () => {
    expect(listed(describeChapterExos(series, NOTES, [], DAY, "ccinp 2016"))).toEqual(["wp-ccinp_maths_psi_2016"]);
  });
});

describe("get_exos — filtres", () => {
  it("filiere : « MP » garde MP et MP/MPI ; « MP/MPI » ajoute MPI ; « Banque PT » n'est pas la filière PT", () => {
    expect(listed(describeChapterExos(series, NOTES, [], DAY, { filiere: "MP" })).sort()).toEqual(["beos-1", "beos-4", "garcin-1", "wp-centrale_maths-1_mp-mpi_2024"].sort());
    expect(listed(describeChapterExos(series, NOTES, [], DAY, { filiere: "MP/MPI" }))).toContain("beos-2");
    expect(listed(describeChapterExos(series, NOTES, [], DAY, { filiere: "PT" }))).toEqual([]);
    expect([...entryFilieres(ENTRIES[5])]).toEqual(["PSI"]);
  });
  it("annee_min écarte les plus anciennes", () => {
    const ids = listed(describeChapterExos(series, NOTES, [], DAY, { annee_min: 2022 }));
    expect(ids.sort()).toEqual(["beos-2", "beos-3", "ecd7ab55-e186-479d-b6d8-8633475275fa", "wp-centrale_maths-1_mp-mpi_2024"].sort());
  });
  it("source et statut", () => {
    expect(listed(describeChapterExos(series, NOTES, [], DAY, { source: "annale" }))).toHaveLength(2);
    expect(listed(describeChapterExos(series, NOTES, [], DAY, { source: "autre" }))).toEqual(["garcin-1"]);
    expect(listed(describeChapterExos(series, NOTES, ATTEMPTS, DAY, { statut: "rate" }))).toEqual(["beos-1"]);
    expect(listed(describeChapterExos(series, NOTES, ATTEMPTS, DAY, { statut: "a_revoir" }))).toEqual(["beos-1"]);
    const notDone = listed(describeChapterExos(series, NOTES, ATTEMPTS, DAY, { statut: "pas_fait" }));
    expect(notDone).toHaveLength(ENTRIES.length - 2);
    expect(notDone).not.toContain("beos-1");
  });
  it("les filtres se combinent et sont rappelés en tête", () => {
    const text = describeChapterExos(series, NOTES, ATTEMPTS, DAY, { recherche: "centrale", filiere: "MP", annee_min: 2016, statut: "pas_fait" });
    expect(listed(text)).toEqual(["wp-centrale_maths-1_mp-mpi_2024", "garcin-1"]);
    expect(text).toMatch(/Recherche « centrale », filière MP, année ≥ 2016, statut : jamais tentées : 2 entrée\(s\)\./);
  });
  it("sans paramètre : tout le chapitre, déjà tentées d'abord", () => {
    const ids = listed(describeChapterExos(series, NOTES, ATTEMPTS, DAY));
    expect(ids).toHaveLength(ENTRIES.length);
    expect(ids.slice(0, 2).sort()).toEqual(["beos-1", "beos-2"]);
  });
});

describe("get_exos — pages", () => {
  it("paginate borne la taille et compte les pages", () => {
    const list = Array.from({ length: 53 }, (_, i) => i);
    expect(paginate(list).items).toHaveLength(25);
    expect(paginate(list, 1000).items).toHaveLength(53); // sous le plafond (2000)
    const last = paginate(list, 25, 3);
    expect([last.from, last.to, last.pages]).toEqual([51, 53, 3]);
    expect(paginate(list, 25, 9).items).toEqual([]);
  });
  it("liste d'un chapitre : limite, page, et pied « page suivante »", () => {
    const first = describeChapterExos(series, NOTES, [], DAY, { limite: 3 });
    expect(listed(first)).toHaveLength(3);
    expect(first).toMatch(/Affichées : 1–3 sur 8 \(page 1\/3\)/);
    expect(first).toMatch(/page 1\/3 — page suivante : page=2/);
    const third = describeChapterExos(series, NOTES, [], DAY, { limite: 3, page: 3 });
    expect(listed(third)).toHaveLength(2);
    expect(third).not.toMatch(/page suivante/);
    const all = new Set([1, 2, 3].flatMap((page) => listed(describeChapterExos(series, NOTES, [], DAY, { limite: 3, page }))));
    expect(all.size).toBe(ENTRIES.length);
    expect(describeChapterExos(series, NOTES, [], DAY, { limite: 3, page: 7 })).toMatch(/Page 7 hors limites : 3 page\(s\)/);
  });
});

describe("get_exos — vue d'ensemble réduite", () => {
  // 30 chapitres avec un catalogue ; un seul a des cases faites, 40 cases dues.
  const chapters = PROGRAMME.slice(0, 30);
  const notes = chapters.map((chapter) => note(chapter.id, Array.from({ length: 40 }, (_, i) => exo({ id: `e${i}`, titre: `Exo ${i}` }))));
  const busy = chapters[0].id;
  const attempts = Array.from({ length: 40 }, (_, i) => attempt(busy, `e${i}`, "2026-12-01", "rate"));

  it("n'affiche que les chapitres avec une case faite, et résume les autres", () => {
    const text = describeExosOverview(notes, attempts, DAY);
    expect(text).toMatch(/CHAPITRES AVEC ACTIVITÉ \(1\) :/);
    expect(text).toContain(`(${busy})`);
    expect(text).not.toContain(`(${chapters[1].id})`);
    expect(text).toMatch(/29 autres chapitres sans activité \(catalogue seul\) — tous_chapitres: true/);
    const full = describeExosOverview(notes, attempts, DAY, { tousChapitres: true });
    expect(full).toContain(`(${chapters[1].id})`);
    expect(full).not.toMatch(/sans activité/);
  });
  it("« à revoir » : X affichées sur N, en pages, avec l'identifiant de chaque entrée", () => {
    const text = describeExosOverview(notes, attempts, DAY);
    expect(text).toMatch(/À REVOIR AUJOURD'HUI \(40\) — 25 affichées sur 40, page 1\/2 :/);
    expect(text).toMatch(/page 1\/2 — page suivante : page=2/);
    expect(text).toMatch(/\(id e0\)/);
    const second = describeExosOverview(notes, attempts, DAY, { page: 2 });
    expect(second).toMatch(/15 affichées sur 40, page 2\/2/);
    expect(second).not.toMatch(/page suivante/);
  });
});

const PLAN_HTML = `
<p class="wp-annales-texte">Le sujet étudie l&#x27;inégalité de Carleman, en trois parties.</p><ol class="wp-annales-parties"><li><span class="wp-annales-numero">1</span><span><b>Partie I : inégalité de Knopp</b><small>première et deuxième années</small><br/>Intégrales impropres et sommes de Riemann.</span></li><li><span class="wp-annales-numero">2</span><span><b>Partie II : inégalité de Carleman</b><small>deuxième année</small><br/>Extremum sous contrainte.</span></li><li><span class="wp-annales-numero">3</span><span><b>Partie III : Carleman-Yang</b><small>deuxième année</small><br/>Développement en série entière de la fonction (1-t)^(1-1/t).</span></li></ol>
<h3 data-h="2" type="section" class="section-title" id="t">Inégalité de Carleman</h3>
<h3 data-h="2" type="section" class="section-title" id="a">
I Inégalité de Knopp</h3><h3 data-h="2" type="section" class="section-title" id="b">I.A - Deux inégalités</h3>
<div>Q 1. Soit f.</div><div>Q 2. Montrer.</div>
<h3 data-h="2" type="section" class="section-title" id="c">II Inégalité de Carleman</h3>
<div>Q 3. Soit.</div><br>
Q 4. Enfin.
<h3 data-h="2" type="section" class="section-title" id="d">III Inégalité de Carleman-Yang</h3>
<div>Q 5. Développer.</div>`;

describe("get_exos — fiche d'une annale Wikiprepa", () => {
  it("parseWikiPlan lit les parties et leurs questions sans rien inventer", () => {
    const plan = parseWikiPlan(PLAN_HTML);
    expect(plan.resume).toBe("Le sujet étudie l'inégalité de Carleman, en trois parties.");
    expect(plan.parties.map((part) => [part.titre, part.niveau, part.questions])).toEqual([
      ["Partie I : inégalité de Knopp", "première et deuxième années", [1, 2]],
      ["Partie II : inégalité de Carleman", "deuxième année", [3, 4]],
      ["Partie III : Carleman-Yang", "deuxième année", [5, 5]],
    ]);
    expect(parseWikiPlan("<html>rien</html>")).toEqual({ resume: null, parties: [] });
    // Plan sans énoncé : pas de numéros de questions.
    expect(parseWikiPlan(PLAN_HTML.split("<h3")[0]).parties.every((part) => part.questions === null)).toBe(true);
  });
  it("la fiche marque les parties qui citent le chapitre", () => {
    expect(wikiprepaSlug(ENTRIES[0])).toBe("centrale_maths-1_mp-mpi_2024");
    const text = describeExoSheet(series, NOTES, [], DAY, "wp-centrale_maths-1_mp-mpi_2024", parseWikiPlan(PLAN_HTML));
    expect(text).toMatch(/année 2024 · filière MP\/MPI/);
    expect(text).toMatch(/- ▶ Partie III : Carleman-Yang \(deuxième année\) — Q5 à Q5 : Développement en série entière/);
    expect(text).toMatch(/- Partie I : inégalité de Knopp/);
  });
  it("sans plan lisible, la fiche le dit", () => {
    expect(describeExoSheet(series, NOTES, [], DAY, "wp-centrale_maths-1_mp-mpi_2024", { error: "Wikiprepa ne répond pas" })).toMatch(/Plan Wikiprepa : illisible \(Wikiprepa ne répond pas\)/);
    expect(describeExoSheet(series, NOTES, [], DAY, "wp-centrale_maths-1_mp-mpi_2024", { resume: null, parties: [] })).toMatch(/ne donne pas de plan par parties/);
    expect(describeExoSheet(series, NOTES, [], DAY, "inconnu")).toMatch(/^Erreur : entrée « inconnu » introuvable/);
  });
});
