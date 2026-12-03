"""Catalogue des exos de profs (Garcin, Quercia, Rouget) -> data/profs-catalogue.generated.ts.

Usage (python3 -I, PDF téléchargés dans un dossier de travail hors du dépôt) :
  python3 -I scripts/profs/build.py <dossier> AAAA-MM-JJ
<dossier> contient garcin/TD/*.pdf, garcin/TD1A/*.pdf, exo7/fic*.pdf (voir README.md).
On ne garde que des métadonnées de classement (numéro, origine, difficulté, rubrique, page) et le lien :
jamais l'énoncé.
"""
import html, json, os, re, subprocess, sys

ROOT, DATE = sys.argv[1], sys.argv[2]
FILIERE = r"MPI|MP\*?|MP∗|PSI\*?|PC\*?|PT|TSI|P'|P’|P|M'|M’"

def run(*args):
    return subprocess.run(args, capture_output=True, text=True, check=True).stdout

def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()

# ── Noms de concours ────────────────────────────────────────────────
SCHOOLS = [
    (r"^d[’']apr[eè]s\s+", None),
    (r"ccinp|\bccp\b|banque ccp", "CCINP"),
    (r"mines[- ]t[ée]l[ée]com|petites mines|c\.c\.e\. mines|t[ée]l[ée]com", "Mines-Télécom"),
    (r"mines|ponts", "Mines-Ponts"),
    (r"centrale|sup[ée]lec", "Centrale-Supélec"),
    (r"polytechnique|^x\b|\bx[- ]", "X"),
    (r"\bens\b|ulm|lyon|cachan|saclay", "ENS"),
    (r"e3a|polytech\b", "e3a"),
    (r"tpe|eivp", "TPE-EIVP"),
    (r"navale", "École navale"),
    (r"saint[- ]cyr", "Saint-Cyr"),
    (r"ensea|ensiie", "ENSEA-ENSIIE"),
    (r"ensae", "ENSAE"),
    (r"\bensi\b", "ENSI"),
]

def school(raw):
    t = raw.strip()
    t = re.sub(r"^d[’']apr[eè]s\s+", "", t, flags=re.I)
    for pattern, name in SCHOOLS[1:]:
        if re.search(pattern, t, re.I):
            return name
    return None

ORIGIN = re.compile(rf"^(?P<o>.+?)\s*(?P<f>{FILIERE})?\s*(?P<y>(?:19|20)\d\d)?$")

def origin(label):
    """« Mines-Ponts MP 2015 » -> ("Mines-Ponts", 2015, "MP") ; None si ce n'est pas une origine."""
    if not label:
        return None
    m = re.match(rf"^(?P<o>.+?)(?:\s+(?P<f>{FILIERE}))?(?:\s+(?P<y>(?:19|20)\d\d|9\d))?\s*$", label)
    if not m:
        return None
    name = school(m.group("o"))
    if not name or (not m.group("f") and not m.group("y") and len(m.group("o").split()) > 3):
        return None
    y = m.group("y")
    year = int(y) + (1900 if y and len(y) == 2 else 0) if y else None
    f = (m.group("f") or "").replace("∗", "*").rstrip("*").replace("’", "'")
    return name, year, f

def niveau(stars):
    return None if not stars else 1 if stars == 1 else 2 if stars == 2 else 3

# ── Garcin (lgarcin.github.io, MP Dumont d'Urville) ────────────────
GARCIN_TD = {
    "TDAnneauxArithmetique": "m2-groupes-anneaux", "TDGroupes": "m2-groupes-anneaux",
    "TDCalculDifferentiel": "m2-calcul-diff", "TDEndomorphismesEspacesEuclidiens": "m2-euclidiens",
    "TDEquationsDifferentielles": "m2-equadiff", "TDEspacesVectorielsNormes": "m2-evn", "TDTopologie": "m2-evn",
    "TDFonctionsVectorielles": "m2-calcul-diff", "TDIntegralesImpropres": "m2-integration",
    "TDIntegralesParametres": "m2-integrales-parametre", "TDProbabilites": "m2-probas",
    "TDReductionAlgebrique": "m2-reduction", "TDReductionGeometrique": "m2-reduction",
    "TDSeriesEntieres": "m2-series-entieres", "TDSeriesFamillesSommables": "m2-series-compl",
    "TDSuitesSeriesFonctions": "m2-suites-fonctions", "TDRevisionsOraux": None,
}
GARCIN_TD1A = {
    "FonctionsDeuxVariables": "m2-calcul-diff", "TDApplications": "m1-logique", "TDRaisonnements": "m1-logique",
    "TDApplicationsLineaires": "m1-applications-lineaires", "TDArithmetique": "m1-arithmetique",
    "TDComparaisonFonctions": "m1-asymptotique", "TDComplexes": "m1-complexes",
    "TDDenombrementProbabilites": "m1-probas", "TDDerivabilite": "m1-derivabilite",
    "TDDeterminants": "m1-determinants", "TDDimensionFinie": "m1-ev", "TDEspacesVectoriels": "m1-ev",
    "TDEquaDiff": "m1-equadiff", "TDEspacesPrehilbertiensReels": "m1-prehilbertiens",
    "TDFonctionsUsuelles": "m1-fonctions", "TDFractionsRationnellesSousEspacesAffines": "m1-fractions",
    "TDGroupesAnneauxCorps": "m1-structures", "TDIntegralesPrimitives": "m1-integration",
    "TDIntegration": "m1-integration", "TDLimiteContinuite": "m1-limites-continuite", "TDMatrices": "m1-matrices",
    "TDPolynomes": "m1-polynomes", "TDReels": "m1-reels-suites", "TDSuites": "m1-reels-suites",
    "TDSeriesFamillesSommables": "m1-series", "TDSommesProduits": "m1-sommes",
}
REVISIONS = {  # rubriques de TDRevisionsOraux
    "Réduction": "m2-reduction", "Séries entières": "m2-series-entieres",
    "Espaces préhilbertiens réels": "m2-euclidiens", "Intégrales à paramètres": "m2-integrales-parametre",
    "Suites et séries de fonctions": "m2-suites-fonctions", "Séries et familles sommables": "m2-series-compl",
    "Topologie": "m2-evn", "Probabilités": "m2-probas", "Intégrales impropres": "m2-integration",
    "Calcul différentiel": "m2-calcul-diff", "Algèbre linéaire": "m2-algebre-lineaire",
    "Arithmétique": "m2-groupes-anneaux", "Equations différentielles": "m2-equadiff",
    "Polynômes": "m1-polynomes", "Algèbre générale": "m2-groupes-anneaux", "Convexité": "m1-convexite",
    "Suites": "m1-reels-suites",
}
TITRES_GARCIN = {
    "TDAnneauxArithmetique": "Anneaux et arithmétique", "TDGroupes": "Groupes", "TDCalculDifferentiel": "Calcul différentiel",
    "TDEndomorphismesEspacesEuclidiens": "Endomorphismes des espaces euclidiens",
    "TDEquationsDifferentielles": "Équations différentielles", "TDEspacesVectorielsNormes": "Espaces vectoriels normés",
    "TDTopologie": "Topologie", "TDFonctionsVectorielles": "Fonctions vectorielles",
    "TDIntegralesImpropres": "Intégrales impropres", "TDIntegralesParametres": "Intégrales à paramètres",
    "TDProbabilites": "Probabilités", "TDReductionAlgebrique": "Réduction algébrique",
    "TDReductionGeometrique": "Réduction géométrique", "TDSeriesEntieres": "Séries entières",
    "TDSeriesFamillesSommables": "Séries et familles sommables", "TDSuitesSeriesFonctions": "Suites et séries de fonctions",
    "TDRevisionsOraux": "Révisions oraux", "FonctionsDeuxVariables": "Fonctions de deux variables",
    "TDApplications": "Applications", "TDRaisonnements": "Raisonnements", "TDApplicationsLineaires": "Applications linéaires",
    "TDArithmetique": "Arithmétique", "TDComparaisonFonctions": "Comparaison de fonctions", "TDComplexes": "Complexes",
    "TDDenombrementProbabilites": "Dénombrement et probabilités", "TDDerivabilite": "Dérivabilité",
    "TDDeterminants": "Déterminants", "TDDimensionFinie": "Dimension finie", "TDEspacesVectoriels": "Espaces vectoriels",
    "TDEquaDiff": "Équations différentielles", "TDEspacesPrehilbertiensReels": "Espaces préhilbertiens réels",
    "TDFonctionsUsuelles": "Fonctions usuelles", "TDFractionsRationnellesSousEspacesAffines": "Fractions rationnelles",
    "TDGroupesAnneauxCorps": "Groupes, anneaux, corps", "TDIntegralesPrimitives": "Intégrales et primitives",
    "TDIntegration": "Intégration", "TDLimiteContinuite": "Limites et continuité", "TDMatrices": "Matrices",
    "TDPolynomes": "Polynômes", "TDReels": "Réels", "TDSuites": "Suites", "TDSommesProduits": "Sommes et produits",
}

def nice(stem):
    return TITRES_GARCIN[stem]

def garcin_pdf(path):
    xml = run("pdftohtml", "-xml", "-i", "-q", "-stdout", path)
    sizes, out, section = {}, [], None
    for page in re.split(r"<page number=", xml)[1:]:
        pn = int(re.match(r'"(\d+)"', page).group(1))
        w = int(re.search(r'width="(\d+)"', page).group(1))
        for m in re.finditer(r'<fontspec id="(\d+)" size="(\d+)"', page):
            sizes[m.group(1)] = int(m.group(2))
        items = [(int(t), int(l), sizes.get(f, 0), "<b>" in s, clean(s))
                 for t, l, f, s in re.findall(r'<text top="(\d+)" left="(\d+)" width="\d+" height="\d+" font="(\d+)">(.*?)</text>', page)]
        for col in (0, 1):
            ci = sorted((i for i in items if (i[1] < w / 2) == (col == 0)), key=lambda i: (i[0], i[1]))
            for top, left, size, bold, txt in ci:
                if 20 <= size < 30 and bold and txt and not txt.startswith("Exercice"):
                    section = txt
                    continue
                m = re.fullmatch(r"Exercice (\d+)", txt)
                if not (bold and m):
                    continue
                same = [i for i in ci if abs(i[0] - top) <= 6 and i[1] > left]
                e = {"n": int(m.group(1)), "stars": sum(i[4].count("★") for i in same), "section": section, "page": pn}
                for i in same:
                    if i[3] and i[4] != txt:
                        o = origin(i[4])
                        if o:
                            e["origin"] = o
                        elif not i[4].strip("★ "):
                            pass
                        else:
                            e["theme"] = i[4]
                out.append(e)
    return out

def entries_garcin():
    res = []
    for sub, table in (("TD", GARCIN_TD), ("TD1A", GARCIN_TD1A)):
        folder = os.path.join(ROOT, "garcin", sub)
        for stem, chapter in table.items():
            path = os.path.join(folder, stem + ".pdf")
            if not os.path.exists(path):
                print("absent :", path, file=sys.stderr)
                continue
            corrige = os.path.exists(os.path.join(folder, stem + ".corrige.pdf"))
            for e in garcin_pdf(path):
                ch = chapter or REVISIONS.get(e["section"] or "")
                if not ch:
                    continue
                base = f"https://lgarcin.github.io/pdfs/{sub}/{stem}"
                where = f"Garcin, {nice(stem)}, ex. {e['n']}"
                entry = {"id": f"garcin-{sub.lower()}-{stem[2:] if stem.startswith('TD') else stem}-{e['n']}".lower(),
                         "source": "autre", "url": f"{base}.pdf#page={e['page']}"}
                if corrige:
                    entry["urlCorrige"] = f"{base}.corrige.pdf"
                details = [x for x in (e.get("theme"), e["section"]) if x]
                if "origin" in e:
                    name, year, fil = e["origin"]
                    entry["concours"] = name
                    if year:
                        entry["annee"] = year
                    entry["titre"] = " ".join(x for x in (name, fil, str(year) if year else "") if x) + " · " + where
                    details.append("oral")
                else:
                    entry["titre"] = where
                lvl = niveau(e["stars"])
                if lvl:
                    entry["niveau"] = lvl
                if details:
                    entry["detail"] = " · ".join(dict.fromkeys(details))[:200]
                res.append((ch, entry))
    return res

# ── Exo7 : Rouget (fiches spé) ─────────────────────────────────────
ROUGET = {
    "fic00117": "m2-algebre-lineaire", "fic00118": "m2-algebre-lineaire", "fic00119": "m2-algebre-lineaire",
    "fic00120": "m1-determinants", "fic00121": "m2-reduction", "fic00122": "m2-series-compl",
    "fic00123": "m2-integration", "fic00124": "m2-suites-fonctions", "fic00125": "m2-integrales-parametre",
    "fic00126": "m2-series-entieres", "fic00127": "m2-integrales-parametre", "fic00128": "m2-euclidiens",
    "fic00130": "m2-euclidiens", "fic00131": "m2-euclidiens", "fic00134": "m2-evn", "fic00135": "m2-evn",
    "fic00136": "m2-evn", "fic00137": "m2-equadiff", "fic00138": "m2-calcul-diff",
}

def entries_rouget():
    res = []
    for fic, chapter in ROUGET.items():
        path = os.path.join(ROOT, "exo7", fic + ".pdf")
        text = run("pdftotext", path, "-")
        pages = text.split("\f")
        title = next((l.strip() for l in pages[0].splitlines()[1:4] if l.strip() and l.strip() != "Exo7"), fic)
        seen = set()
        for pn, page in enumerate(pages, 1):
            for m in re.finditer(r"^Exercice (\d+)\s*(\**)\s*(I?)\s*(.*)$", page, re.M):
                n = int(m.group(1))
                if n in seen:
                    continue
                seen.add(n)
                entry = {"id": f"rouget-{fic[3:]}-{n}", "source": "autre",
                         "titre": f"Rouget, {title}, ex. {n}"[:160],
                         "url": f"https://exo7.emath.fr/ficpdf/{fic}.pdf#page={pn}",
                         "urlCorrige": f"https://exo7.emath.fr/ficpdf/{fic}.pdf"}
                stars = len(m.group(2))
                lvl = None if not stars else 1 if stars <= 2 else 2 if stars == 3 else 3
                if lvl:
                    entry["niveau"] = lvl
                details = ["incontournable"] if m.group(3) == "I" else []
                details.append("exo7, corrigé en fin de fiche")
                entry["detail"] = " · ".join(details)
                res.append((chapter, entry))
    return res

# ── Exo7 : Quercia (fic00080, recueil d'oraux) ─────────────────────
QUERCIA = {
    "Applications": "m1-logique", "Coefficients du binôme": "m1-sommes", "Ensembles finis": "m1-denombrement",
    "Nombres complexes": "m1-complexes", "Opérations": "m1-structures", "Groupes": "m2-groupes-anneaux",
    "Anneaux": "m2-groupes-anneaux", "Relations d'équivalence": "m1-logique", "Relations d'ordre": "m1-logique",
    "Propriétés de N": "m1-reels-suites", "Propriétés de R": "m1-reels-suites",
    "Suites récurrentes linéaires": "m1-reels-suites", "Permutations": "m1-determinants",
    "Congruences": "m1-arithmetique", "Pgcd": "m1-arithmetique", "Relation de Bézout": "m1-arithmetique",
    "Factorisation en nombres premiers": "m1-arithmetique", "Propriétés de Q": "m1-arithmetique",
    "Propriétés de Z/nZ": "m2-groupes-anneaux", "Polynômes": "m1-polynomes", "Division euclidienne": "m1-polynomes",
    "Racines de polynômes": "m1-polynomes", "Polynômes irréductibles": "m1-polynomes",
    "Fonctions symétriques": "m1-polynomes", "Fractions rationnelles": "m1-fractions",
    "Décompositions de fractions rationnelles": "m1-fractions", "Décomposition en éléments simples": "m1-fractions",
    "Division suivant les puissances croissantes": "m1-polynomes", "Espaces vectoriels": "m1-ev",
    "Applications linéaires": "m1-applications-lineaires", "Espaces vectoriels de dimension finie": "m1-ev",
    "Applications linéaires en dimension finie": "m1-applications-lineaires", "Matrices": "m1-matrices",
    "Calcul matriciel": "m1-matrices", "Équations linéaires": "m1-matrices", "Déterminants": "m1-determinants",
    "Calculs de déterminants": "m1-determinants", "Rang de matrices": "m1-matrices",
    "Projections": "m1-applications-lineaires", "Réductions des endomorphismes": "m2-reduction",
    "Dualité": "m2-algebre-lineaire", "Sommes directes": "m2-algebre-lineaire", "Produit scalaire": "m1-prehilbertiens",
    "Espace vectoriel euclidien orienté de dimension 3": "m2-euclidiens", "Formes quadratiques": "m2-euclidiens",
    "Transformations orthogonales": "m2-euclidiens", "Endomorphismes auto-adjoints": "m2-euclidiens",
    "Problèmes matriciels": "m2-euclidiens", "Fonctions continues": "m1-limites-continuite",
    "Fonctions monotones": "m1-limites-continuite", "Fonctions usuelles": "m1-fonctions",
    "Fonctions circulaires inverses": "m1-fonctions", "Dérivation": "m1-derivabilite",
    "Fonctions convexes": "m1-convexite", "Formules de Taylor": "m1-asymptotique",
    "Calculs de développements limités": "m1-asymptotique",
    "Calculs de limites par développements limités": "m1-asymptotique",
    "Développements limités théoriques": "m1-asymptotique", "Développements limités implicites": "m1-asymptotique",
    "Équivalents": "m1-asymptotique", "Équations différentielles linéaires (I)": "m1-equadiff",
    "Équations différentielles linéaires (II)": "m2-equadiff", "Dérivées partielles": "m2-calcul-diff",
    "Étude d'extrémums": "m2-calcul-diff", "Équations aux dérivées partielles": "m2-calcul-diff",
    "Intégrale de Riemann": "m1-integration", "Primitives": "m1-integration",
    "Intégrale généralisée": "m2-integration", "Intégrale dépendant d'un paramètre": "m2-integrales-parametre",
    "Fonction exponentielle complexe": "m1-complexes", "Séries numérique": "m2-series-compl",
    "Familles sommables": "m2-series-compl", "Suites et séries de fonctions": "m2-suites-fonctions",
    "Séries entières": "m2-series-entieres", "Suites convergentes": "m1-reels-suites",
    "Suites un+1 = f(un)": "m1-reels-suites", "Topologie de R": "m1-reels-suites",
    "Topologie dans les espaces métriques": "m2-evn", "Topologie dans les espaces vectoriels normés": "m2-evn",
    "Compacité": "m2-evn", "Connexité": "m2-evn", "Espaces complets": "m2-evn", "Fonctions vectorielles": "m2-calcul-diff",
}

def entries_quercia():
    path = os.path.join(ROOT, "exo7", "fic00080.pdf")
    xml = run("pdftohtml", "-xml", "-i", "-q", "-stdout", path)
    outline, depth = [], 0
    for m in re.finditer(r'<outline>|</outline>|<item page="(\d+)">(.*?)</item>', xml[xml.index("<outline>"):]):
        if m.group(0) == "<outline>":
            depth += 1
        elif m.group(0) == "</outline>":
            depth -= 1
        elif depth == 2:
            outline.append((int(m.group(1)), html.unescape(m.group(2))))
    def chapter_at(pn):
        cur = None
        for start, title in outline:
            if start <= pn:
                cur = title
        return cur
    res, sizes = [], {}
    for page in re.split(r"<page number=", xml)[1:]:
        pn = int(re.match(r'"(\d+)"', page).group(1))
        for m in re.finditer(r'<fontspec id="(\d+)" size="(\d+)"', page):
            sizes[m.group(1)] = int(m.group(2))
        items = [(int(t), int(l), clean(s)) for t, l, f, s in re.findall(r'<text top="(\d+)" left="(\d+)" width="\d+" height="\d+" font="(\d+)">(.*?)</text>', page)]
        for top, left, txt in items:
            m = re.fullmatch(r"Exercice (\d+)", txt)
            if not m or pn < 6:
                continue
            title = chapter_at(pn)
            ch = QUERCIA.get(title or "")
            if not ch:
                continue
            label = " ".join(i[2] for i in sorted(items, key=lambda i: i[1]) if abs(i[0] - top) <= 4 and i[1] > left + 50).strip()
            n = int(m.group(1))
            entry = {"id": f"quercia-{n}", "source": "autre", "url": f"https://exo7.emath.fr/ficpdf/fic00080.pdf#page={pn}"}
            o = None
            for part in re.split(r"\s*[,(]\s*|\)", label):
                o = origin(part.strip()) if part.strip() else None
                if o:
                    break
            theme = re.sub(r"\(.*?\)", "", label).strip(" ,") if label else ""
            if o and theme and origin(theme):
                theme = ""
            if o:
                name, year, fil = o
                entry["concours"] = name
                if year and 1990 <= year <= 2100:
                    entry["annee"] = year
                entry["titre"] = " ".join(x for x in (name, fil, str(year) if year else "") if x) + f" · Quercia, ex. {n}"
            else:
                entry["titre"] = f"Quercia, ex. {n}"
            details = [x for x in (theme if len(theme) <= 80 and not re.search(r"[𝑎-𝑧]", theme) else "", title) if x]
            details.append("oral" if o else "exo7")
            entry["detail"] = " · ".join(details)[:200]
            res.append((ch, entry))
    return res

def pack(e):
    """Entrée -> [id, titre, url, urlCorrige|0, niveau|0, concours|0, annee|0, detail|0] (lu par lib/profs-catalogue.ts)."""
    row = [e["id"], e["titre"], e["url"], e.get("urlCorrige") or 0, e.get("niveau") or 0,
           e.get("concours") or 0, e.get("annee") or 0, e.get("detail") or 0]
    while row and row[-1] == 0:
        row.pop()
    return row

def main():
    chapters = {}
    counts = {}
    for name, fn in (("garcin", entries_garcin), ("rouget", entries_rouget), ("quercia", entries_quercia)):
        got = fn()
        counts[name] = len(got)
        for ch, entry in got:
            chapters.setdefault(ch, []).append(entry)
    total = sum(counts.values())
    payload = json.dumps({"v": 1, "collected": DATE, "chapters": {ch: [pack(e) for e in l] for ch, l in chapters.items()}},
                         ensure_ascii=False, separators=(",", ":"))
    head = (
        "/* eslint-disable */\n"
        "// FICHIER GÉNÉRÉ par scripts/profs/build.py (voir scripts/profs/README.md) — ne pas modifier à la main.\n"
        "// Exos de professeurs (L. Garcin, M. Quercia et J.-L. Rouget sur Exo7) rangés par chapitre :\n"
        f"// métadonnées et lien seulement, jamais l'énoncé. Collecte du {DATE} : {total} entrées "
        f"({', '.join(f'{k} {v}' for k, v in counts.items())}).\n"
    )
    with open("data/profs-catalogue.generated.ts", "w") as f:
        f.write(head + "export const PROFS_CATALOGUE_JSON: string = " + json.dumps(payload, ensure_ascii=False) + ";\n")
    print(counts, total, {k: len(v) for k, v in sorted(chapters.items())})

main()
