import fs from "node:fs";
import { classify } from "./rules.mjs";
const L = fs.readFileSync("all.jsonl", "utf8").trim().split("\n").map(JSON.parse).filter((r) => !r.missing && !r.error);
const existing = new Set(JSON.parse(fs.readFileSync("existing.json", "utf8")));
const KEEP = new Set(["MP", "MPI", "PC", "PSI", "PT", "TSI"]);
const texts = fs.existsSync("texts.json") ? JSON.parse(fs.readFileSync("texts.json", "utf8")) : {};
const todo = L.filter((r) => KEEP.has(r.filiere) && !existing.has(r.id) && !(/^(Entretien|ADS)/i.test(r.types || "") && !/Exercice/.test(r.types || "")) && classify(r.matieres, r.motscles, null).how !== "mots-cles" && !(r.id in texts)).map((r) => r.id);
console.log("à lire", todo.length);
const dec = (s) => s.replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&([a-zA-Z])(acute|grave|circ|uml|cedil);/g, "$1");
async function one(id) { try { const h = await (await fetch(`https://beos.prepas.org/sujet.php?id=${id}`, { signal: AbortSignal.timeout(20000) })).text(); const t = dec(h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")); const i = t.indexOf("Détails sur l'épreuve"); return (i >= 0 ? t.slice(i) : t).slice(0, 5000); } catch { return null; } }
let n = 0;
async function w() { while (todo.length) { const id = todo.shift(); const t = await one(id); if (t) texts[id] = t; if (++n % 200 === 0) { fs.writeFileSync("texts.json", JSON.stringify(texts)); console.log(n); } await new Promise((r) => setTimeout(r, 120)); } }
await Promise.all([w(), w(), w()]);
fs.writeFileSync("texts.json", JSON.stringify(texts)); console.log("fin", Object.keys(texts).length);
