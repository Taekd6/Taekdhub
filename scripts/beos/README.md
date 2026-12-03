# scripts/beos — le catalogue des oraux BEOS

Produit `data/beos-catalogue.generated.ts` : tous les oraux de beos.prepas.org
(filières MP, MPI, PC, PSI, PT, TSI), rangés par chapitre du programme.
L'application le charge à la demande (`hooks/use-beos-catalogue.ts`) et le
connecteur l'utilise dans `get_exos` / `log_exos` (`lib/beos-catalogue.ts`).
On ne garde que les **métadonnées de classement et le lien**, jamais l'énoncé.

## Régénérer (dans un dossier de travail hors du dépôt)

Il faut que `beos.prepas.org` soit autorisé par le réseau. Derrière le proxy
de l'environnement cloud, Node a besoin de :
`NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`.

1. **Collecte** : `node crawl.mjs all.jsonl [idMax=9600] [idDébut=1]`.
   Une ligne JSON par identifiant, et la commande peut reprendre là où elle s'est arrêtée (≈ 1 h pour 9 600 pages).
2. **Déjà présents** : `existing.json` = tableau des numéros `id=N` des liens
   BEOS déjà dans le catalogue synchronisé (Supabase, `user_collections`,
   collection `chapter-notes`) ; ils ne sont pas dupliqués.
3. **Énoncés des cas vagues** : `node texts.mjs` (lit `all.jsonl` et `existing.json`
   dans le dossier courant, écrit `texts.json`). Seuls les oraux que les mots-clés
   ne rangent pas sont lus, uniquement pour être classés : le texte n'est pas conservé.
4. **Classement** : `node build.mjs all.jsonl texts.json existing.json final.json`.
   Les règles sont dans `rules.mjs`. Quand les mots-clés ne suffisent pas, on classe
   d'après l'énoncé, mais seulement si un chapitre domine nettement. Ces cas, et
   ceux rangés par un mot-clé large (« Analyse », « Électromagnétisme ») ou pas
   rangés du tout, ont été
   RELUS un par un, énoncé en main : `relecture.txt` (n° BEOS → chapitre(s), ou
   `-` pour écarter) prime sur les règles. Le premier passage automatique se
   trompait sur ≈ 37 % de ces cas. Les entrées relues portent « rangé d'après
   l'énoncé » dans leur détail. Les oraux sans classement sûr sont écartés (le
   script affiche leur nombre). Un nouvel oral classé autrement que par ses
   mots-clés devrait être relu de la même façon.
5. **Émission** : `node emit.mjs final.json AAAA-MM-JJ` (depuis la racine du dépôt).
   La commande réécrit `data/beos-catalogue.generated.ts`.

Puis `pnpm vitest run lib/beos-catalogue.test.ts` vérifie le fichier généré.
