// final.json (sortie de build.mjs) → data/beos-catalogue.generated.ts
// Usage : node scripts/beos/emit.mjs <final.json> [date de collecte AAAA-MM-JJ]
import fs from "node:fs";
const [, , input, collected = new Date().toISOString().slice(0, 10)] = process.argv;
const chapters = JSON.parse(fs.readFileSync(input, "utf8"));
const count = Object.values(chapters).reduce((sum, list) => sum + list.length, 0);
const payload = JSON.stringify({ collected, chapters });
const out = `/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/beos (voir scripts/beos/README.md) — ne pas modifier à la main.
// Oraux BEOS (beos.prepas.org) rangés par chapitre : métadonnées de classement et lien seulement,
// jamais l'énoncé. Collecte du ${collected} : ${count} entrées.
// Une chaîne JSON plutôt qu'un .json : TypeScript ne type pas 3 Mo de données à chaque compilation.
export const BEOS_CATALOGUE_JSON: string = ${JSON.stringify(payload)};
`;
fs.writeFileSync("data/beos-catalogue.generated.ts", out);
console.log("écrit", count, "entrées,", out.length, "caractères");
