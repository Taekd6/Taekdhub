// Règles de classement BEOS → chapitres TaekdHub. Texte comparé sans casse ni accents.
export const fold = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// [motif, chapitre] — PRÉCIS : un mot-clé qui désigne un chapitre sans ambiguïté.
export const MATHS = [
  [/diagonalis|trigonalis|reduction|valeurs? propres?|vecteurs? propres?|elements? propres?|polynome (caracteristique|annulateur|minimal)|spectre|nilpotent|sous-espaces? propres?|cayley|endomorphismes? diagonalisable|matrices? semblables|commutant|lemme des noyaux|codiagonal/, "m2-reduction"],
  [/euclidien|produit scalaire|orthogon|gram|cauchy-schwarz|isometrie|autoadjoint|symetriques? reel|matrices? symetrique|endomorphismes? symetrique|projecteurs? orthogo|prehilbert|algebre bilineaire|adjoint|so\(|o\(n\)|groupe (special )?orthogonal|matrice de gram|forme quadratique|quadrique|reflexion|rotation|matrices? orthogonales?/, "m2-euclidiens"],
  [/serie entiere|series entieres|rayon de convergence|developpement en serie entiere|developpable en serie/, "m2-series-entieres"],
  [/integrales? a parametres?|fonction definie par une integrale|transformee de (laplace|fourier)|fonction gamma|fonction zeta|integrale de gauss|convergence dominee|derivation sous|leibniz/, "m2-integrales-parametre"],
  [/integrales? generalisee|integrales? impropre|integrabilit|integration sur un intervalle|integrale de riemann|equivalent d'une integrale|suite d'integrales|wallis|integrales? de bertrand/, "m2-integration"],
  [/series? de fonctions|suites? de fonctions|fonctions? definies? par une serie|approximation (polynomiale|uniforme)|convergence (simple|uniforme|normale)|weierstrass|interversion|series? de fourier|double limite/, "m2-suites-fonctions"],
  [/series? numeriques?|familles? sommables|series? a termes positifs|series? alternee|transformation d'abel|produit de cauchy|regle de d'alembert|sommation des relations|serie harmonique|serie de riemann|series? de bertrand/, "m2-series-compl"],
  [/topologie|espaces? vectoriels? normes?|normes? (equivalentes|matricielle|subordonnee)|^norme$|compact|connexe|ouverts?|fermes?|adherence|densite|dense|lipschitz|continuite des applications lineaires|point fixe|evn/, "m2-evn"],
  [/calcul differentiel|plusieurs variables|deux variables|derivees? partielles?|differentiabl|differentielle d'une|gradient|jacobien|hessien|extrema|extremum|fonctions? de classe c1 sur r\^?n|surfaces?|plan tangent|equation aux derivees partielles|edp/, "m2-calcul-diff"],
  [/systemes? differentiels?|exponentielle de matrice|exponentielle d'une matrice|wronskien|equations? differentielles? lineaires? (d'ordre 2|du second ordre)|ordre 2|resolvante/, "m2-equadiff"],
  [/variables? aleatoires?|probabilit|esperance|variance|loi (binomiale|geometrique|de poisson)|fonctions? generatrices?|markov|tchebychev|bienayme|independan|evenement|marche aleatoire|loi faible|covariance|denombrable/, "m2-probas"],
  [/groupes?|anneaux?|ideaux?|ideal|z\/nz|indicatrice d'euler|ordre d'un element|morphismes? de groupes|sous-groupes?|corps$|corps (des|commutatif|fini)|groupe symetrique|permutations?|signature|theoreme de lagrange|chinois|polynomes? irreductible|nombres? algebrique|entiers? algebrique/, "m2-groupes-anneaux"],
  [/sommes? directes?|supplementaire|hyperplan|formes? lineaires?|dualite|matrices? par blocs|polynomes? d'endomorphisme|interpolation de lagrange|trace|projecteurs?|symetries?|rang|lemme de factorisation|base duale/, "m2-algebre-lineaire"],
  [/arithmetique|pgcd|ppcm|nombres? premiers?|congruence|bezout|gauss$|divisibilite|fermat|division euclidienne/, "m1-arithmetique"],
  [/nombres? complexes?|racines? de l'unite|racines? n-iemes|module et argument|exponentielle complexe/, "m1-complexes"],
  [/trigonometri|formule de moivre|linearisation/, "m1-complexes"],
  [/polynomes?|racines? d'un polynome|relations? coefficients|scinde|derive d'un polynome|tchebychev|legendre|hermite|laguerre/, "m1-polynomes"],
  [/fractions? rationnelles?|elements? simples?/, "m1-fractions"],
  [/determinant|vandermonde|comatrice|cramer/, "m1-determinants"],
  [/matrices? inversibles?|calcul matriciel|puissances? d'une matrice|matrices? (tridiagonale|triangulaire|stochastique|de permutation|antisymetrique|magique|circulante)|transvection|pivot de gauss|produit matriciel/, "m1-matrices"],
  [/applications? lineaires?|noyau|image d'une application|isomorphisme|automorphisme|theoreme du rang|endomorphismes?$/, "m1-applications-lineaires"],
  [/espaces? vectoriels?$|sous-espaces? vectoriels?|familles? libres?|bases?$|dimension finie|dimension/, "m1-ev"],
  [/suites? recurrentes?|suites? numeriques?|suites? (adjacentes|extraites|implicites?|definies? implicitement)|suite de syracuse|bolzano|cesaro|suites? recurrentes? lineaires?|point fixe d'une suite|^suites?$/, "m1-reels-suites"],
  [/limites?|continuite|valeurs? intermediaires|uniformement continue|fonctions? continue/, "m1-limites-continuite"],
  [/derivabilit|derivation|rolle|accroissements finis|taylor|classe c\^?[1-9∞]|fonctions? derivable|etude (de|d'une) fonction|fonctions? d'une variable reelle|bijection reciproque/, "m1-derivabilite"],
  [/convexit|convexe|inegalite de jensen|inegalite de holder|inegalite arithmetico/, "m1-convexite"],
  [/equivalents?|developpements? limites?|dl$|comparaison|negligeab|asymptotique|o\(|stirling/, "m1-asymptotique"],
  [/denombrement|combinatoire|coefficients? binomiaux|binome|nombres? de (stirling|catalan|bell)|derangement|partitions?/, "m1-denombrement"],
  [/integrales? (de riemann|sur un segment)|sommes? de riemann|primitives?|integration par parties|changement de variable|integrales?$|calcul d'(une )?integrale|calcul integral/, "m1-integration"],
  [/equations? differentielles?|equa ?diff|ed lineaire|cauchy-lipschitz/, "m2-equadiff"], [/ordre 1|variation de la constante|equation differentielle non lineaire/, "m1-equadiff"],
  [/sommes?$|calculs? de sommes|produits?$|telescopique/, "m1-sommes"],
  [/fonctions? usuelles|fonctions? hyperboliques|arctan|logarithme|exponentielle$/, "m1-fonctions"],
  [/equations? fonctionnelles?|theorie des ensembles|applications?$|injecti|surjecti|bijecti|recurrence|raisonnement|logique/, "m1-logique"],
  [/structures? algebriques|lois de composition/, "m1-structures"],
  [/^series?$/, "m2-series-compl"],
  [/courbes? (parametrees|polaires?)|coniques?|geometrie|enveloppe|cercles?|droites?|plans?$|barycentre/, "m2-calcul-diff_GEOM"],
];
export const PHYS = [
  [/diffusion thermique|conduction thermique|resistance thermique|equation de la chaleur|loi de fourier|bilan thermique|transferts? thermiques?|echanges? thermiques?|ailette|conducto-convectif|newton.*thermique|diffusion de particules|loi de fick|diffusion$/, "p2-diffusion"],
  [/systemes? ouverts?|ecoulement|tuyere|detente de joule|compresseur|turbine|premier principe industriel|diagramme (p-h|des frigoristes)|enthalpie massique/, "p2-thermo-ouverts"],
  [/machines? thermiques?|moteur thermique|pompe a chaleur|refrigerateur|cycle de (carnot|stirling|rankine|diesel|otto|beau de rochas|brayton|joule)|rendement|efficacite/, "p1-machines"],
  [/thermodynamique statistique|physique statistique|facteur de boltzmann|atmosphere isotherme|equipartition|paramagnetisme|systeme a deux niveaux/, "p2-thermo-stat"],
  [/gaz parfait|entropie|premier principe|second principe|transformations? (adiabatique|isotherme|isobare|isochore)|changements? d'etat|chaleur latente|calorimetr|laplace|thermodynamique|energie interne|travail des forces de pression|corps pur|vapeur/, "p1-thermo"],
  [/statique des fluides|pression|poussee d'archimede|archimede|hydrostatique|barometr/, "p1-statique-fluides"],
  [/mecanique des fluides|viscosite|ecoulements? (parfait|visqueux)|bernoulli|reynolds|navier|poiseuille|debit/, "p2-thermo-ouverts"],
  [/interferometre de michelson|michelson|fentes de young|young|interferences?|diffraction|reseaux?$|reseau|coherence|optique ondulatoire|optique interferentielle|dispositif interferentiel|polarisation|lame|fabry|anneaux|trous d'young|division d'amplitude|division du front/, "p2-optique-ondulatoire"],
  [/optique geometrique|lentilles?|miroirs?|lois de descartes|refraction|prisme|fibre optique|instruments? d'optique|lunette|microscope|oeil|loupe|dioptre|stigmatisme|image/, "p1-optique"],
  [/electrostatique|theoreme de gauss|champ electrique|potentiel electrostatique|condensateurs?|loi de coulomb|dipole electrique|capacite|distribution de charges|conducteurs?$/, "p2-electrostatique"],
  [/magnetostatique|theoreme d'ampere|biot|solenoide|bobine|champ magnetique cree|dipole magnetique|moment magnetique|fil infini|spire|helmholtz/, "p2-magnetostatique"],
  [/equations? de maxwell|maxwell|vecteur de poynting|poynting|energie electromagnetique|effet de peau|courant de deplacement|arqs|approximation des regimes quasi/, "p2-maxwell"],
  [/ondes? electromagnetiques?|onde plane|guide d'onde|cavite|plasma|rayonnement dipolaire|propagation dans (un|les) (conducteur|plasma|milieu)|relation de dispersion|ionosphere|cable coaxial|onde guidee|reflexion sur un (metal|conducteur)|ondes dans une cavite|ligne electrique/, "p2-ondes-em"],
  [/ondes? (mecaniques|sonores|acoustiques|stationnaires)|corde vibrante|corde|acoustique|\bson\b|d'alembert|modes propres|chaine d'oscillateurs|houle|vibrations?/, "p2-ondes-mecaniques"],
  [/induction|loi de faraday|loi de lenz|inductance|mutuelle|rails de laplace|courants de foucault|alternateur|transformateur|freinage|haut-parleur|moteur (a courant continu|synchrone)|fem/, "p1-induction"],
  [/force de laplace|actions? de laplace|champ magnetique|aimant|boussole|couple magnetique/, "p1-magnetisme"],
  [/amplificateur operationnel|ali\b|aop|oscillateurs? (electronique|quasi-sinus|de relaxation)|comparateur|multivibrateur|electronique numerique|echantillonnage|shannon|numerique|astable|wien|hacheur|electronique/, "p2-electronique"],
  [/filtres?|filtrage|diagramme de bode|bode|fonction de transfert|regime sinusoidal|impedance|resonance|oscillateur force|passe-(bas|haut|bande)|gain/, "p1-sinusoidal"],
  [/circuits? electriques?|electrocinetique|regime transitoire|circuit rc|circuit rl|circuit rlc|dipole|loi des mailles|electricite|resistances?|generateur|condensateur/, "p1-circuits"],
  [/referentiels? non galileens?|mecanique non galileenne|force d'inertie|coriolis|force centrifuge|frottement solide|lois de coulomb|glissement|maree|pendule de foucault|entrainement/, "p2-mecanique"],
  [/force centrale|mecanique celeste|satellites?|kepler|orbite|gravitation|interaction gravitationnelle|energie gravitationnelle|planete|trajectoire (elliptique|hyperbolique)|vitesse de liberation|rutherford|diffusion de rutherford|deux corps/, "p1-force-centrale"],
  [/mecanique du solide|solide|moment d'inertie|rotation autour d'un axe|pendule pesant|theoreme du moment cinetique|moment cinetique|couple|roue|cylindre qui roule|toupie|liaison pivot/, "p1-solide"],
  [/quantique|schrodinger|effet tunnel|puits de potentiel|fonction d'onde|de broglie|photon|effet photoelectrique|dualite|heisenberg|quantification|atome d'hydrogene|laser|niveaux d'energie/, "p2-quantique"],
  [/mecanique du point|pendule|ressort|oscillateurs?|oscillations?|chute libre|frottements? fluides?|particule chargee|mouvement d'une particule|cyclotron|energie mecanique|cinematique|projectile|tir|lois de newton|plan incline|amortissement|energie potentielle/, "p1-mecanique-point"],
  [/signaux|traitement du signal|propagation|onde progressive|spectre|analyse spectrale|battements|effet doppler|doppler|ondes?$/, "p1-signaux-ondes"],
];
export const CHIMIE = [
  [/thermochimie|enthalpie (standard|de reaction)|loi de hess|temperature de flamme|premier principe/, "c2-thermochimie-1"],
  [/equilibres? chimiques?|constante d'equilibre|deplacement d'equilibre|variance|affinite|enthalpie libre|loi de van't hoff|ellingham|optimisation|le chatelier/, "c2-thermochimie-2"],
  [/courbes? (intensite|courant)[ -/]potentiel|surtension|corrosion|passivation/, "c2-courbes-ip"],
  [/piles?|electrolyse|accumulateur|electrochimie|electro chimie|batterie|hydrometallurgie|conversion electrochimique|faraday/, "c2-piles-electrolyse"],
  [/diagramme e-ph|diagrammes? potentiel-ph|pourbaix|e-ph/, "c1-e-ph"],
  [/oxydoreduction|oxydation|reduction|redox|potentiel de nernst|nernst|dosage potentiometrique/, "c1-redox"],
  [/acides?|bases?|ph$|ph-metrie|ph |dosages?|titrages?|precipitation|solubilite|solutions aqueuses|chimie des solutions|complexation|conductimetrie|tampon/, "c1-acide-base"],
  [/cinetique|vitesse de reaction|ordre de reaction|arrhenius|mecanismes? reactionnels?|catalyse|spectrophotometrie|beer-lambert/, "c1-cinetique"],
  [/cristallographie|maille|cristal|cubique|compacite|sites? (tetraedriques|octaedriques)|alliage/, "c1-cristallo"],
  [/structure electronique|configuration electronique|classification periodique|lewis|vsepr|orbitales?|electronegativite|liaisons?|isotopes?|structure de la matiere|atomistique|chimie quantique|moment dipolaire|interactions? faibles/, "c1-atomistique"],
  [/diagramme binaire|binaire|distillation|hydrodistillation|azeotrope|transformations? de la matiere|avancement|reaction chimique|bilan de matiere|equation d'etat/, "c1-transformations"],
  [/chimie organique|organique|esterification|aromatiques?|rmn|infra-?rouge|ir$|organomagnesien|decarboxylation|ccm|synthese|solvants?|saccharose/, "c1-transformations"],
];
export const INFO = [
  [/automates?|langages?|expressions? regulieres?|kleene|language/, "o-automates"],
  [/graphes?|parcours|dijkstra|plus courts? chemins?|bfs|dfs|kruskal|prim|arbre couvrant|tri topologique|biparti|colonies de fourmi/, "o-graphes"],
  [/logique|sat|formules?|valuation|induction structurelle|verification de programmes|correction|terminaison|nombres surreels|correspondance de galois/, "o-logique"],
  [/arbres?|tas|abr|file de priorite/, "o-arbres-tas"],
  [/programmation dynamique|memoisation|sac a dos|backtracking|retour sur trace|heuristique/, "i-prog-dyn"],
  [/tris?$|tri |recherche dichotomique|dichotomie/, "i-tris-recherche"],
  [/recursiv|diviser pour regner/, "i-recursivite"],
  [/sql|bases? de donnees|requete/, "i-sql"],
  [/jeux|minimax|apprentissage|k-moyennes|knn|plus proches voisins|ia$/, "i-ia-jeux"],
  [/ocaml|caml/, "o-ocaml"],
  [/listes?$/, "i-python-complexite"], // « Liste » seul : sujets PT, donc Python
  [/python|complexite|algorithmique|algorithme|tp algo|invariant|informatique|maple|mathematica|calcul formel|scilab/, "i-python-complexite"],
];
// Mots VAGUES → chapitre par défaut, utilisé seulement si rien de précis.
export const VAGUE = {
  "Mathématiques": [[/algebre lineaire|matrices?|endomorphismes?|algebre$/, "m2-algebre-lineaire"], [/series?$|series et integrales/, "m2-series-compl"], [/integrales?|integration/, "m2-integration"], [/suites?$/, "m1-reels-suites"], [/analyse|fonctions?$/, "m1-derivabilite"], [/geometrie|courbes?|surfaces?/, "m2-calcul-diff"]],
  "Physique": [[/thermodynamique|thermique|chaleur/, "p1-thermo"], [/signal/, "p1-signaux-ondes"], [/electromagnetisme|magnetisme/, "p2-maxwell"], [/electricite|electro/, "p1-circuits"], [/optique/, "p1-optique"], [/mecanique|energie/, "p1-mecanique-point"], [/ondes?|propagation/, "p1-signaux-ondes"], [/chimie/, "c1-transformations"]],
  "Chimie": [[/thermodynamique|enthalpie/, "c2-thermochimie-1"], [/.*/, "c1-transformations"]],
  "Informatique": [[/.*/, "i-python-complexite"]],
};
export const RULES = { "Mathématiques": MATHS, "Physique": [...PHYS, ...CHIMIE], "Chimie": CHIMIE, "Informatique": INFO };
export function classify(matieres, motscles, text) {
  const mats = (matieres || "").split(/\s*-\s*/).filter((m) => RULES[m]);
  const hits = new Map();
  const add = (ch, w) => { ch = ch.replace(/_GEOM$/, ""); hits.set(ch, (hits.get(ch) || 0) + w); };
  const kws = (motscles || "").split(/\s+-\s+/).map((k) => fold(k.trim())).filter(Boolean);
  for (const m of mats) for (const k of kws) for (const [re, ch] of RULES[m]) if (re.test(k)) { add(ch, 3); break; }
  let how = "mots-cles";
  if (!hits.size && text) { how = "enonce"; const t = fold(text); for (const m of mats) for (const [re, ch] of RULES[m]) { const g = new RegExp(re.source, "g"); const n = (t.match(g) || []).length; if (n) add(ch, n); } }
  if (!hits.size) { how = "vague"; for (const m of mats) for (const k of [...kws, fold(m)]) { const v = (VAGUE[m] || []).find(([re]) => re.test(k)); if (v) { add(v[1], 1); break; } } }
  const ranked = [...hits].sort((a, b) => b[1] - a[1]);
  const top = !ranked.length ? [] : how === "enonce"
    ? (ranked[0][1] >= 2 && ranked[0][1] >= 1.5 * (ranked[1]?.[1] ?? 0) ? [ranked[0][0]] : [])
    : ranked.filter(([, w], i) => i < 3 && w >= Math.max(1, ranked[0][1] / 3)).map(([c]) => c);
  if (!top.length && how === "enonce") { hits.clear(); how = "vague"; for (const m of mats) for (const k of [...kws, fold(m)]) { const v = (VAGUE[m] || []).find(([re]) => re.test(k)); if (v) { hits.set(v[1], 1); break; } } return { chapters: [...hits.keys()].map((c) => c.replace(/_GEOM$/, "")), how }; }
  return { chapters: top, how };
}
