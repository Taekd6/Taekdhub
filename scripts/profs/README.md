# scripts/profs — les exos de professeurs livrés avec l'application

Produit `data/profs-catalogue.generated.ts`, lu par `lib/profs-catalogue.ts` et réuni
aux oraux BEOS dans l'application (`hooks/use-beos-catalogue.ts`) et le connecteur
(`get_exos` / `log_exos`). Les entrées apparaissent dans « TD et autres » de chaque chapitre.
On ne garde que les **métadonnées et le lien** (numéro, oral d'origine, difficulté,
rubrique, page du PDF), jamais l'énoncé.

Sources (collecte du 2026-12-03) :
- **L. Garcin**, MP Dumont d'Urville — `https://lgarcin.github.io/td/` : TD de spé
  (`/pdfs/TD/*.pdf`) et de sup (`/pdfs/TD1A/*.pdf`), corrigés `*.corrige.pdf` quand ils existent.
  L'oral d'origine (« Banque Mines-Ponts MP 2022 ») et les étoiles sont lus d'après la position
  des mots dans le PDF (deux colonnes).
- **M. Quercia**, recueil Exo7 `https://exo7.emath.fr/ficpdf/fic00080.pdf` (≈ 2 100 exos, oraux
  annotés « Centrale MP 2001 »…) : chapitre d'après le sommaire du PDF. Géométrie, séries de
  Fourier, intégrales multiples, équations non linéaires : hors programme MP, écartés.
- **J.-L. Rouget**, fiches Exo7 `fic00117` à `fic00138` : étoiles et mention « I » (incontournable).

## Régénérer

Dans un dossier de travail hors du dépôt : `garcin/TD/`, `garcin/TD1A/` (PDF, et les
`*.corrige.pdf`, ou des fichiers vides du même nom pour signaler qu'un corrigé existe) et
`exo7/fic*.pdf`. Il faut `pdftotext` et `pdftohtml` (poppler). Puis, depuis la racine du dépôt :

    python3 -I scripts/profs/build.py <dossier> AAAA-MM-JJ
    pnpm vitest run lib/profs-catalogue.test.ts

Les correspondances fichier/rubrique → chapitre du programme sont en tête de `build.py`.
