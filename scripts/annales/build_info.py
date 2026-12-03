"""Sujets officiels d'informatique (MP) -> data/annales-info.generated.ts.

Usage (python3 -I, depuis la racine du dépôt) :
  python3 -I scripts/annales/build_info.py <dossier_pdf> AAAA-MM-JJ
<dossier_pdf> contient <id>.pdf pour chaque ligne de scripts/annales/info-manifest.tsv
(id, concours, année, tc|option, URL officielle), téléchargés depuis ces URL.
On ne garde que le lien officiel, les numéros de questions et un classement par chapitre
(mots-clés comptés dans le texte) : jamais l'énoncé.
"""
import json, re, subprocess, sys, unicodedata

PDF_DIR, DATE = sys.argv[1], sys.argv[2]

# Chapitre -> (mot-clé normalisé, poids). Les mots trop généraux (complexité, OCaml) pèsent peu.
KEYWORDS = {
    "i-python-complexite": [("invariant", 1), ("terminaison", 1)],
    "i-tris-recherche": [(" tri ", 3), ("trier", 3), ("dichotomi", 4), ("tri fusion", 6), ("tri rapide", 6)],
    "i-recursivite": [("diviser pour regner", 8), ("recursi", 1)],
    "i-graphes": [("graphe", 2), ("sommet", 1), ("dijkstra", 8), ("parcours en largeur", 5), ("parcours en profondeur", 5), ("plus court chemin", 6)],
    "i-prog-dyn": [("programmation dynamique", 10), ("memoisation", 8), ("sac a dos", 8)],
    "i-sql": [("sql", 8), ("select", 2), ("requete", 4), ("jointure", 6), ("base de donnees", 6)],
    "i-ia-jeux": [("minimax", 8), ("min-max", 8), ("alpha-beta", 8), ("elagage", 6), ("heuristique", 3), ("plus proches voisins", 8), ("k-moyennes", 8), ("apprentissage", 4), ("attracteur", 6), ("joueur", 2)],
    "o-ocaml": [("ocaml", 1), ("filtrage", 2), ("recursive terminale", 6)],
    "o-arbres-tas": [("arbre binaire", 4), ("abr", 4), (" tas ", 4), ("file de priorite", 6), ("feuille", 1), ("noeud", 1)],
    "o-logique": [("formule", 1), ("tautologie", 5), ("satisfiab", 4), ("valuation", 3), ("clause", 3), ("forme normale", 5), ("logique", 2)],
    "o-automates": [("automate", 2), ("langage", 1), ("expression reguliere", 5), ("rationnel", 2), ("reconnaissable", 3), ("kleene", 6)],
    "o-graphes": [("kruskal", 8), ("union-find", 8), ("union find", 8), ("tri topologique", 8), ("fortement connexe", 8), ("arbre couvrant", 8), ("couplage", 5)],
}
# Informatique commune : chapitres i-* ; option : o-* et les chapitres de spé partagés.
ALLOWED = {
    "tc": [c for c in KEYWORDS if c.startswith("i-")],
    "option": [c for c in KEYWORDS if c.startswith("o-")] + ["i-prog-dyn", "i-ia-jeux", "i-graphes"],
}
EPREUVE = {"tc": "Informatique commune", "option": "Option informatique"}

PATS = [r"^\s*\W{0,2}\s*Q\s?(\d{1,3})\b", r"^\s*(\d{1,2})\s+[–—]\s", r"^\s*Question\s+([IVX]+\.\d{1,2})\b",
        r"^\s*([IVX]+\.[A-Z](?:\.\d{1,2})?)\)", r"^\s*([IVX]+\.\d{1,2})\.\s", r"^\s*Question\s+(\d{1,2})\b"]

def text_of(pdf):
    return subprocess.run(["pdftotext", "-layout", "-q", pdf, "-"], capture_output=True, text=True, check=True).stdout

def norm(t):
    t = unicodedata.normalize("NFKD", t.lower())
    return re.sub(r"\s+", " ", "".join(c for c in t if not unicodedata.combining(c)))

def questions(t):
    """Libellés des questions ; nombre si numérotées 1..n ; 0 si la numérotation n'est pas lisible."""
    best = []
    for p in PATS:
        seen = []
        for m in re.finditer(p, t, re.M):
            if m.group(1) not in seen:
                seen.append(m.group(1))
        if len(seen) > len(best):
            best = seen
    if len(best) < 15:
        return 0
    if best[0].isdigit():
        n = max(int(x) for x in best)
        return n if n <= len(best) + 3 else 0
    return best

def chapters(t, kind):
    t = " " + norm(t) + " "
    scores = {c: sum(t.count(k) * w for k, w in KEYWORDS[c]) for c in ALLOWED[kind]}
    ranked = sorted(scores.items(), key=lambda kv: -kv[1])
    top = ranked[0][1]
    return [c for c, s in ranked[:2] if s > 0 and s >= (0.3 if kind == "tc" else 0.5) * top] or [ranked[0][0]]

def main():
    out, n = {}, 0
    for line in open("scripts/annales/info-manifest.tsv"):
        ident, concours, annee, kind, url = line.rstrip("\n").split("\t")
        t = text_of(f"{PDF_DIR}/{ident}.pdf")
        row = [ident, f"{concours} · {EPREUVE[kind]} · MP {annee}", url, 0, 0, concours, int(annee), 0, "a", questions(t)]
        while row[-1] == 0:
            row.pop()
        for ch in chapters(t, kind):
            out.setdefault(ch, []).append(row)
        n += 1
        print(ident, chapters(t, kind), row[9] if len(row) > 9 else "-", sep="\t")
    for rows in out.values():
        rows.sort(key=lambda r: (-r[6], r[1]))
    payload = json.dumps({"v": 1, "collected": DATE, "chapters": out}, ensure_ascii=False, separators=(",", ":"))
    head = (
        "/* eslint-disable */\n"
        "// FICHIER GÉNÉRÉ par scripts/annales/build_info.py — ne pas modifier à la main.\n"
        f"// Sujets officiels d'informatique MP (Centrale, CCINP, Mines-Ponts), collecte du {DATE} : {n} sujets.\n"
        "// Lien officiel, numéros de questions et chapitres seulement, jamais l'énoncé.\n"
    )
    with open("data/annales-info.generated.ts", "w") as f:
        f.write(head + "export const ANNALES_INFO_JSON: string = " + json.dumps(payload, ensure_ascii=False) + ";\n")
    print(n, {k: len(v) for k, v in sorted(out.items())})

main()
