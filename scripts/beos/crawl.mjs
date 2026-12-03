// Collecte des MÉTADONNÉES de classement BEOS (jamais l'énoncé). Reprise possible.
import fs from "node:fs";
const out = process.argv[2]; const MAX = Number(process.argv[3] || 9600);
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).id) : []);
const decode = (s) => s.replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&([a-zA-Z])(acute|grave|circ|uml|cedil);/g, (_, l, k) => ({ acute: { e: "é", E: "É", a: "á" }, grave: { e: "è", a: "à", u: "ù", E: "È", A: "À" }, circ: { e: "ê", a: "â", i: "î", o: "ô", u: "û" }, uml: { e: "ë", i: "ï", u: "ü" }, cedil: { c: "ç", C: "Ç" } }[k]?.[l] ?? l));
const field = (t, name, next) => { const m = new RegExp(name + "\\s*:\\s*(.*?)\\s*(?:" + next + ")").exec(t); return m ? m[1].trim() : null; };
async function one(id) {
  for (let tryN = 0; tryN < 3; tryN++) {
    try {
      const r = await fetch(`https://beos.prepas.org/sujet.php?id=${id}`, { signal: AbortSignal.timeout(20000) });
      const html = await r.text();
      if (!html.includes("Informations de classement")) return { id, missing: true };
      const t = decode(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));
      return { id, annee: Number(field(t, "Année", "Filière")) || null, filiere: field(t, "Filière", "Concours"), concours: field(t, "Concours", "Matière"), matieres: field(t, "Matière\\(s\\) concernée\\(s\\)", "Type"), types: field(t, "Type\\(s\\) de sujet\\(s\\)", "Mots-clés"), motscles: field(t, "Mots-clés relatifs au contenu de l'épreuve", "Détails sur l'épreuve|Sources") };
    } catch { await new Promise((res) => setTimeout(res, 2000 * (tryN + 1))); }
  }
  return { id, error: true };
}
const todo = []; const FROM = Number(process.argv[4] || 1); for (let i = FROM; i <= MAX; i++) if (!done.has(i)) todo.push(i);
const fd = fs.openSync(out, "a"); let n = 0;
async function worker() { while (todo.length) { const id = todo.shift(); const rec = await one(id); fs.writeSync(fd, JSON.stringify(rec) + "\n"); if (++n % 500 === 0) console.log(new Date().toISOString(), n, "faits"); await new Promise((r) => setTimeout(r, 120)); } }
await Promise.all([worker(), worker(), worker()]);
console.log("fin", n);
