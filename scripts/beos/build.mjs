// all.jsonl (+ textes d'énoncés pour les cas vagues) → entrées par chapitre.
import fs from "node:fs";
import { classify } from "./rules.mjs";
const [, , allPath, textsPath, existingPath, outPath] = process.argv;
const L = fs.readFileSync(allPath, "utf8").trim().split("\n").map(JSON.parse).filter((r) => !r.missing && !r.error);
const texts = fs.existsSync(textsPath) ? JSON.parse(fs.readFileSync(textsPath, "utf8")) : {};
const existing = new Set(fs.existsSync(existingPath) ? JSON.parse(fs.readFileSync(existingPath, "utf8")) : []);
const KEEP = new Set(["MP", "MPI", "PC", "PSI", "PT", "TSI"]);
// Relecture, énoncé en main, des oraux que les mots-clés ne rangent pas sûrement (relecture.txt) :
// « <n> <chapitre>[,<chapitre>] », ou « <n> - » pour écarter. Elle prime sur les règles.
const reviewPath = new URL("./relecture.txt", import.meta.url);
const review = new Map(fs.existsSync(reviewPath) ? fs.readFileSync(reviewPath, "utf8").trim().split("\n").filter((l) => l && !l.startsWith("#")).map((l) => { const [n, c] = l.split(" "); return [Number(n), c === "-" ? [] : c.split(",")]; }) : []);
const CONC = [[/CCINP|CCP/, "CCINP"], [/Mines-T[ée]l[ée]com/, "Mines-Télécom"], [/Mines-Ponts/, "Mines-Ponts"], [/Centrale/, "Centrale-Supélec"], [/^X|Polytechnique|ENS/, "X-ENS"], [/e3a|E3A/i, "e3a"], [/CASTing|Petites Mines/i, "Petites Mines"]];
const conc = (c) => (CONC.find(([re]) => re.test(c || ""))?.[1]) ?? (c || "").replace(/\s*\(.*\)$/, "").trim();
const out = {}; const stats = { kept: 0, skippedFiliere: 0, skippedType: 0, skippedExisting: 0, unclassified: [], how: {} };
for (const r of L) {
  if (!KEEP.has(r.filiere)) { stats.skippedFiliere++; continue; }
  if (/^(Entretien|ADS)/i.test(r.types || "") && !/Exercice/.test(r.types || "")) { stats.skippedType++; continue; }
  if (existing.has(r.id)) { stats.skippedExisting++; continue; }
  const c = classify(r.matieres, r.motscles, texts[r.id] ?? null);
  // Relu (énoncé en main) : prime sur les règles, y compris pour un oral qu'elles ne rangeaient pas.
  if ((c.how !== "mots-cles" || !c.chapters.length) && review.has(r.id)) { c.chapters = review.get(r.id); c.how = "enonce"; }
  stats.how[c.how] = (stats.how[c.how] || 0) + 1;
  if (!c.chapters.length) { stats.unclassified.push(r.id); continue; }
  stats.kept++;
  const kw = (r.motscles || "").split(/\s+-\s+/).filter(Boolean);
  let short = ""; for (const k of kw) { if ((short + (short ? ", " : "") + k).length > 70) break; short += (short ? ", " : "") + k; }
  const titre = `${conc(r.concours)} · ${r.filiere} ${r.annee ?? ""} · ${short || r.matieres || `oral n° ${r.id}`}`.replace(/\s+/g, " ").slice(0, 160);
  const detail = [r.matieres, r.types, c.how === "enonce" ? "rangé d'après l'énoncé" : c.how === "vague" ? "rangé d'après un mot-clé large" : null, kw.length > 0 && short.length < kw.join(", ").length ? kw.join(", ") : null].filter(Boolean).join(" · ").slice(0, 200);
  const entry = { id: `beos-${r.id}`, source: "beos", titre, detail, url: `https://beos.prepas.org/sujet.php?id=${r.id}`, concours: conc(r.concours).slice(0, 60), ...(r.annee ? { annee: r.annee } : {}) };
  for (const ch of c.chapters) (out[ch] ??= []).push(entry);
}
fs.writeFileSync(outPath, JSON.stringify(out));
const per = Object.entries(out).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]);
console.log(JSON.stringify({ ...stats, unclassified: stats.unclassified.length, entries: per.reduce((s, [, n]) => s + n, 0), chars: JSON.stringify(out).length }), "\n", per.map(([k, n]) => `${k}:${n}`).join(" "));
fs.writeFileSync(outPath + ".unclassified.json", JSON.stringify(stats.unclassified));
