// final.json (sortie de build.mjs) → data/beos-catalogue.generated.ts
// Usage : node scripts/beos/emit.mjs <final.json> [date de collecte AAAA-MM-JJ]
//
// Format compact (v: 2), lu par parseBundledCatalogue (lib/beos-catalogue.ts) :
//   { v: 2, collected, dict: [chaînes], chapters: { <chapitre>: [[n, c, annee, titre, d, suite?], …] } }
//   n      : numéro BEOS → id "beos-<n>", url "https://beos.prepas.org/sujet.php?id=<n>", source "beos"
//   c      : indice du concours dans dict (-1 : aucun) ; le titre complet est "<concours> · <titre>"
//   annee  : 0 si inconnue
//   d      : indice du début du détail dans dict (« Mathématiques · Exercice », -1 : aucun),
//            suite : le reste du détail (« rangé d'après l'énoncé », mots-clés complets…)
// Tout ce qui se répète 12 000 fois (lien, source, concours) n'est écrit qu'une fois : 3,2 → ≈ 1,5 Mo.
import fs from "node:fs";
const [, , input, collected = new Date().toISOString().slice(0, 10)] = process.argv;
const chapters = JSON.parse(fs.readFileSync(input, "utf8"));
const dict = []; const index = new Map();
const ref = (s) => { if (!index.has(s)) { index.set(s, dict.length); dict.push(s); } return index.get(s); };
const packed = {}; let count = 0;
for (const [chapterId, list] of Object.entries(chapters)) {
  packed[chapterId] = list.map((e) => {
    const n = Number(/^https:\/\/beos\.prepas\.org\/sujet\.php\?id=(\d+)$/.exec(e.url)?.[1]);
    if (!n || e.id !== `beos-${n}` || e.source !== "beos") throw new Error(`entrée inattendue : ${JSON.stringify(e)}`);
    let c = -1, titre = e.titre;
    if (e.concours) {
      if (!titre.startsWith(`${e.concours} · `)) throw new Error(`titre sans son concours : ${titre}`);
      c = ref(e.concours); titre = titre.slice(e.concours.length + 3);
    }
    let d = -1, suite;
    if (e.detail) { const parts = e.detail.split(" · "); d = ref(parts.slice(0, 2).join(" · ")); if (parts.length > 2) suite = parts.slice(2).join(" · "); }
    count++;
    return suite === undefined ? [n, c, e.annee ?? 0, titre, d] : [n, c, e.annee ?? 0, titre, d, suite];
  });
}
const payload = JSON.stringify({ v: 2, collected, dict, chapters: packed });
const out = `/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/beos (voir scripts/beos/README.md) — ne pas modifier à la main.
// Oraux BEOS (beos.prepas.org) rangés par chapitre : métadonnées de classement et lien seulement,
// jamais l'énoncé. Collecte du ${collected} : ${count} entrées. Format décrit dans scripts/beos/emit.mjs.
// Une chaîne JSON plutôt qu'un .json : TypeScript ne type pas ces données à chaque compilation,
// et JSON.parse est plus rapide à évaluer qu'un gros littéral objet.
export const BEOS_CATALOGUE_JSON: string = ${JSON.stringify(payload)};
`;
fs.writeFileSync("data/beos-catalogue.generated.ts", out);
console.log("écrit", count, "entrées,", out.length, "caractères");
