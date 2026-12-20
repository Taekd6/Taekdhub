import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { buildTodaySnapshot } from "@/lib/today-snapshot";
import { isMcpKeyValid } from "@/lib/mcp-auth";
import { fetchWithFutureJwtRetry } from "@/lib/supabase-retry";
import { mutateCollection, type CollectionStore } from "@/lib/mcp-collections";
import { addLockCards, courseLocks, lockFor, lockSentence, LOCK_CARDS_MAX, rateLockCards } from "@/lib/course-lock";
import { toSubject } from "@/lib/annales";
import { ERROR_SOURCES, ERROR_TYPES, normalizeErrorEntry, normalizeReviewItem, type ErrorEntry, type ErrorSource, type ErrorType, type ReviewItem } from "@/lib/storage";
import { addMethodes, COURSE_CHUNK_MAX, findChapter, METHODS_PER_CALL_MAX, normalizeChapterNotes, notesFor, setCourse, STEPS_MAX, type ChapterNotes } from "@/lib/chapter-notes";
import { addChapterErrors, describeChapter } from "@/lib/mcp-chapter-notes";
import { addChapterExos, addRedoCardsTo, describeChapterExos, describeExoSheet, describeExosOverview, logChapterExos, missedFollowUps, PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX, wikiprepaSlug } from "@/lib/mcp-exos";
import { findExo } from "@/lib/exos";
import { parseWikiPlan, WIKI_BASE, WIKI_SLUG, type WikiPlan } from "@/lib/wikiprepa";
import { normalizeAttempts } from "@/lib/attempts";
import { parseBundledCatalogue, withBundledCatalogue, type BundledCatalogue } from "@/lib/beos-catalogue";
import { BEOS_CATALOGUE_JSON } from "@/data/beos-catalogue.generated";
import { PROFS_CATALOGUE_JSON } from "@/data/profs-catalogue.generated";
import { mergeBundled, parseProfsCatalogue } from "@/lib/profs-catalogue";
import { addEcheances, deleteEcheance, describeEcheance, ECHEANCE_SUBJECTS, ECHEANCE_TYPES, ECHEANCES_MAX, listEcheances, updateEcheance } from "@/lib/mcp-echeances";

/**
 * CONNECTEUR MCP — la porte d'entrée de Claude dans TaekdHub.
 * URL : /api/mcp/<MCP_SECRET>. Côté serveur uniquement (clé secrète Supabase).
 *
 * À QUI APPARTIENNENT LES DONNÉES. La clé secrète contourne la RLS : c'est
 * donc ici, et nulle part ailleurs, qu'on décide pour quel élève on lit et
 * on écrit. `MCP_USER_ID` le dit explicitement ; à défaut, s'il n'existe
 * qu'UN compte dans le projet, c'est lui. Avec plusieurs comptes et sans
 * `MCP_USER_ID`, le connecteur refuse plutôt que de deviner.
 *
 * Les dates (« aujourd'hui », « hier ») sont celles de l'élève, pas celles
 * du serveur (UTC sur Vercel) : `MCP_TIMEZONE`, Europe/Paris par défaut.
 *
 * DÉPENDANCES. `@modelcontextprotocol/server` (package.json) n'est importé
 * nulle part directement, mais `mcp-handler` l'exige comme dépendance
 * « peer » : ne pas le retirer.
 */
process.env.TZ = process.env.MCP_TIMEZONE || "Europe/Paris";

function db() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
    // Une seule reprise si Supabase juge la clé « issued at future » (voir lib/supabase-retry.ts).
    global: { fetch: fetchWithFutureJwtRetry() },
  });
}

let cachedOwner: string | null = null;

async function ownerId(): Promise<string | null> {
  if (process.env.MCP_USER_ID) return process.env.MCP_USER_ID;
  if (cachedOwner) return cachedOwner;
  const { data, error } = await db().auth.admin.listUsers({ page: 1, perPage: 2 });
  if (error || data.users.length !== 1) return null;
  cachedOwner = data.users[0].id;
  return cachedOwner;
}

const NO_OWNER =
  "Erreur : impossible de savoir à quel compte TaekdHub rattacher les données. Renseigne MCP_USER_ID (l'identifiant du compte, Supabase → Authentication → Users) dans les variables d'environnement Vercel.";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

/**
 * Une collection synchronisée de l'élève, lue et écrite avec la même règle
 * de révision que ses appareils (lib/mcp-collections.ts). La clé secrète
 * contourne la RLS : chaque requête filtre donc `user_id` à la main.
 */
function collectionStore(user_id: string, collection: string): CollectionStore {
  const client = db();
  return {
    async read() {
      const { data, error } = await client.from("user_collections").select("items, revision").eq("user_id", user_id).eq("collection", collection).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { items: data.items, revision: data.revision as number } : null;
    },
    async write(items, baseRevision) {
      if (baseRevision === 0) {
        const { error } = await client.from("user_collections").insert({ user_id, collection, items, revision: 1 });
        if (!error) return "ok";
        return error.code === "23505" ? "conflict" : { error: error.message };
      }
      const { data, error } = await client.from("user_collections").update({ items, revision: baseRevision + 1 }).eq("user_id", user_id).eq("collection", collection).eq("revision", baseRevision).select("revision");
      if (error) return { error: error.message };
      return data && data.length > 0 ? "ok" : "conflict";
    },
  };
}

async function readReviewItems(user_id: string): Promise<ReviewItem[]> {
  const row = await collectionStore(user_id, "reviewItems").read();
  return asReviewItems(row?.items);
}

function asReviewItems(raw: unknown): ReviewItem[] {
  return Array.isArray(raw) ? raw.map(normalizeReviewItem).filter((item): item is ReviewItem => item !== null) : [];
}

async function readChapterNotes(user_id: string): Promise<ChapterNotes[]> {
  return normalizeChapterNotes((await collectionStore(user_id, "chapterNotes").read())?.items);
}

/** Oraux BEOS et exos de profs livrés avec l'application (lib/beos-catalogue.ts, lib/profs-catalogue.ts) : analysés une fois par instance du serveur. */
let bundled: BundledCatalogue | null = null;

/** Le catalogue d'exos tel que l'élève le voit : le sien + les entrées livrées. Lecture seule — ne jamais le réécrire. */
async function readExoCatalogue(user_id: string): Promise<ChapterNotes[]> {
  bundled ??= mergeBundled(parseBundledCatalogue(BEOS_CATALOGUE_JSON), parseProfsCatalogue(PROFS_CATALOGUE_JSON));
  return withBundledCatalogue(await readChapterNotes(user_id), bundled);
}

async function readErrors(user_id: string): Promise<ErrorEntry[]> {
  const items = (await collectionStore(user_id, "errors").read())?.items;
  return (Array.isArray(items) ? items : []).map(normalizeErrorEntry).filter((entry): entry is ErrorEntry => entry !== null);
}

/** Le plan d'un sujet, lu sur sa page Wikiprepa (mise en cache un jour). Lit seulement wikiprepa.fr, slug vérifié. */
async function readWikiPlan(slug: string): Promise<WikiPlan | { error: string }> {
  if (!WIKI_SLUG.test(slug.replace(/_/g, "-")) || slug.length > 80) return { error: "identifiant de sujet invalide" };
  try {
    const res = await fetch(`${WIKI_BASE}/concours/ecrit/${slug}`, {
      headers: { "user-agent": "TaekdHub (outil perso de suivi de révisions)", accept: "text/html" },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { error: `Wikiprepa : ${res.status}` };
    return parseWikiPlan(await res.text());
  } catch {
    return { error: "Wikiprepa ne répond pas" };
  }
}

// Les clients MCP envoient parfois nombres et booléens en chaînes ("25", "true") : on les accepte.
const BOOL = () => z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());
const CHAPTER_FIELD = z.string().min(1).max(120).describe("le chapitre du programme : son titre (« Réduction des endomorphismes », « Réduction », « Séries entières ») ou son identifiant (m2-reduction)");
const SUBJECT_HINT = z.string().max(40).optional().describe("maths / physique / chimie — seulement pour départager deux chapitres de même nom");

const failure = (cause: unknown) => ({ ok: false as const, error: cause instanceof Error ? cause.message : "erreur inconnue" });

/** La mémoire des chapitres, lue seule : les échéances y rattachent leurs chapitres sans jamais l'écrire. */
async function readChapterMemory(user_id: string): Promise<unknown> {
  return (await collectionStore(user_id, "chapterMemory").read())?.items ?? [];
}

const ECHEANCE_FIELDS = {
  titre: z.string().min(1).max(120).describe("ex : « DS 3 — Électrocinétique », « Colle de maths », « DM 5 »"),
  matiere: z.enum(ECHEANCE_SUBJECTS).describe("info = informatique tronc commun"),
  type: z.enum(ECHEANCE_TYPES),
  date: z.string().describe("jour de l'échéance, AAAA-MM-JJ (heure de Paris). Refusée si passée, inexistante (2026-02-30) ou à plus d'un an."),
  chapitres: z
    .array(z.string().max(80))
    .max(24)
    .optional()
    .describe("chapitres au programme, avec le titre que l'élève leur donne dans TaekdHub (get_today → point_faible_principal / chapitres_qui_s_effacent). Les titres reconnus deviennent le programme de l'épreuve ; les autres sont gardés dans la note."),
  note: z.string().max(300).optional().describe("précision libre : salle, calculatrice, consignes"),
  minutes: z.coerce.number().int().min(5).max(1200).optional().describe("temps de PRÉPARATION que l'élève veut y consacrer, en minutes (le planificateur le réserve). 60 par défaut : demande-lui plutôt que de deviner."),
};

const LOCK_RULE =
  "RÈGLE DU VERROU DE COURS : si le chapitre visé figure dans `verrous` (get_today), NE DONNE PAS d'exercice dessus. Dis à l'élève de reprendre son cours, puis interroge-le sur les fiches `interrogeable: true` (recto seul ; il répond de tête ; compare au verso) et note avec review_cards. Le chapitre se déverrouille quand toutes ses fiches sont notées « good » ou « easy ».";

/**
 * Consignes données à TOUTE conversation qui branche ce connecteur (demande
 * de l'élève, 2026-12-02 : « faut que tu coches à chaque fois quand je
 * travaille dans le chat […] fait, pas fait, mal fait, raté, pourquoi »).
 */
const SERVER_INSTRUCTIONS = [
  "TaekdHub est l'outil de travail d'un élève de prépa MP. Ce qu'il fait AVEC TOI dans la conversation doit y être noté, sans qu'il ait à le demander :",
  "1. Un exo du catalogue (annale, BEOS, manuel : get_exos pour le trouver) traité dans le chat → log_exos dès qu'il est fini : statut seul (réussi sans aide), indices (réussi avec ton aide ou un indice), rate (raté, bloqué, ou corrigé lu). Mets TOUJOURS `piege` quand il y a eu indice ou échec : POURQUOI, en une ligne concrète (« a oublié de vérifier que χ_u est scindé »). Un raté part tout seul dans son carnet d'erreurs et devient une fiche de révision « quelle idée t'a manqué ? » (verso = le piège) : plus de tâche « Refaire ».",
  "2. Un exo hors catalogue (inventé par toi, tiré d'un poly) → s'il vient d'un sujet ou d'un livre identifiable, ajoute-le d'abord avec add_exos puis log_exos ; sinon log_exercise, et add_errors pour chaque erreur faite.",
  "3. Mal fait = réussi mais avec erreurs de calcul ou de rédaction : statut indices + piège, et add_errors pour l'erreur précise.",
  "4. Pas fait (prévu mais sauté, ou abandonné avant d'avoir cherché) : ne coche RIEN — la case reste à faire. Dis-le-lui simplement.",
  "5. À la fin, résume en une ligne ce que tu as noté (cases, pièges, tâches). Ne coche jamais ce qu'il n'a pas fait devant toi ou dit avoir fait.",
].join("\n");

const mcp = createMcpHandler((server) => {
  server.registerTool(
    "log_exercise",
    {
      title: "Enregistrer un exercice",
      description:
        "Enregistre le résultat d'un exercice d'annale corrigé (appelé après chaque correction). Il apparaît dans TaekdHub (page Annales) et nourrit ses recommandations. Pour une NOUVELLE tentative d'un exercice déjà fait, réutilise exactement la même `source` et le même `chapitre` : les tentatives sont regroupées sur cette clé.",
      inputSchema: z.object({
        matiere: z.string().describe("maths / physique / chimie"),
        chapitre: z.string().describe("ex : réduction, séries entières"),
        source: z.string().optional().describe("ex : Mines-Ponts 2023 MP1, partie II"),
        niveau: z.string().optional().describe("CCINP / Mines / Centrale / X-ENS"),
        resultat: z.enum(["réussi", "partiel", "échec"]),
        indices: z.coerce.number().int().min(0).max(3).optional(),
        aide: z
          .enum(["sans", "indices", "correction"])
          .optional()
          .describe("aide réellement utilisée pendant l'essai : sans, indices, ou correction (la correction a été montrée avant la fin). Seule une réussite « sans » prouve la maîtrise."),
        temps_min: z.coerce.number().int().optional().describe("temps réellement passé, en minutes"),
        temps_prevu: z.coerce.number().int().optional().describe("temps que l'élève pensait mettre, annoncé AVANT de commencer"),
        erreurs: z.array(z.string()).optional().describe("types d'erreurs relevés à la correction"),
        commentaire: z.string().optional(),
      }),
    },
    async (args) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const { error } = await db().from("exercise_logs").insert({ ...args, user_id });
      // 42703 : la colonne `aide` n'existe pas encore (migration 0008 non appliquée) — on enregistre sans elle plutôt que de perdre l'exercice.
      if (error?.code === "42703" && args.aide !== undefined) {
        const { aide: _aide, ...rest } = args;
        void _aide;
        const retry = await db().from("exercise_logs").insert({ ...rest, user_id });
        return text(retry.error ? `Erreur : ${retry.error.message}` : "Enregistré (sans le niveau d'aide : migration 0008 à appliquer).");
      }
      if (error) return text(`Erreur : ${error.message}`);
      // Un exercice fait sur un chapitre verrouillé est enregistré (rien ne se perd), mais Claude doit le savoir.
      const subject = toSubject(args.matiere);
      const lock = lockFor(courseLocks(await readReviewItems(user_id).catch(() => [])), subject, args.chapitre);
      return text(lock ? `Enregistré. ATTENTION — chapitre verrouillé : ${lockSentence(lock)}. ${LOCK_RULE}` : "Enregistré.");
    }
  );

  server.registerTool(
    "add_cards",
    {
      title: "Créer des fiches de cours (verrou)",
      description:
        "Après la correction d'un exercice raté (ou partiel) À CAUSE DU COURS — définition, théorème et ses hypothèses, propriété, méthode type —, crée 1 à 5 fiches recto/verso sur exactement ce qui a manqué. Elles arrivent dans TaekdHub (carnet « À revoir », envoyables dans Anki, paquet TaekdHub::<matière>::<chapitre>) et VERROUILLENT le chapitre : plus d'exercice dessus tant que l'élève ne les a pas retrouvées de tête, au plus tôt demain. Pas de fiche pour une erreur de calcul ou d'inattention : ce n'est pas le cours. Une fiche = une seule idée ; recto = une question précise (pas « Réduction ? ») ; verso = la réponse courte, avec les hypothèses. Écris les maths en texte lisible (Unicode : ⟺, ∈, ≤, ∑), pas en LaTeX.",
      inputSchema: z.object({
        fiches: z
          .array(
            z.object({
              matiere: z.string().describe("maths / physique / chimie / info"),
              chapitre: z.string().describe("le chapitre du programme, ex : Réduction, Séries entières, Électrostatique"),
              recto: z.string().max(200).describe("la question, ex : « Quand un endomorphisme est-il diagonalisable (polynôme minimal) ? »"),
              verso: z.string().max(400).describe("la réponse, ex : « ⟺ π_u scindé à racines simples sur 𝕂. »"),
              raison: z.string().max(200).optional().describe("ce que l'élève a raté, ex : « a diagonalisé sans vérifier que χ_u était scindé »"),
            })
          )
          .min(1)
          .max(LOCK_CARDS_MAX),
      }),
    },
    async ({ fiches }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const outcome = await mutateCollection(collectionStore(user_id, "reviewItems"), (current) => {
        const result = addLockCards(asReviewItems(current), fiches);
        return result.ok ? { ok: true, items: result.items, value: result } : result;
      }).catch((cause: unknown) => ({ ok: false as const, error: cause instanceof Error ? cause.message : "erreur inconnue" }));
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { added, skipped, items } = outcome.value;
      const locks = courseLocks(items).map(lockSentence);
      return text(
        `${added.length} fiche${added.length > 1 ? "s" : ""} créée${added.length > 1 ? "s" : ""}${skipped ? `, ${skipped} déjà présente${skipped > 1 ? "s" : ""}` : ""}. Verrous actifs : ${locks.join(" ; ") || "aucun"}. Dis à l'élève de reprendre son cours sur ce chapitre aujourd'hui ; tu l'interrogeras sur ces fiches à partir de demain.`
      );
    }
  );

  server.registerTool(
    "review_cards",
    {
      title: "Noter les fiches après interrogation",
      description:
        "Après avoir interrogé l'élève sur des fiches du verrou (recto seul, réponse de tête SANS notes, comparée au verso), enregistre la note de chacune. Sois exigeant : « good » = réponse juste et complète (hypothèses comprises) ; « hard » = juste mais hésitante ou incomplète ; « again » = fausse ou pas trouvée ; « easy » = immédiate et parfaite. Ne note que des fiches `interrogeable: true` de get_today.",
      inputSchema: z.object({
        notes: z.array(z.object({ id: z.string(), note: z.enum(["again", "hard", "good", "easy"]) })).min(1).max(40),
      }),
    },
    async ({ notes }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const outcome = await mutateCollection(collectionStore(user_id, "reviewItems"), (current) => {
        const result = rateLockCards(asReviewItems(current), notes);
        return result.ok ? { ok: true, items: result.items, value: result } : result;
      }).catch((cause: unknown) => ({ ok: false as const, error: cause instanceof Error ? cause.message : "erreur inconnue" }));
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { unlocked, stillLocked } = outcome.value;
      return text(
        [
          "Notes enregistrées.",
          unlocked.length ? `Déverrouillé : ${unlocked.join(", ")} — l'élève peut refaire des exercices dessus.` : "",
          stillLocked.length ? `Toujours verrouillé : ${stillLocked.join(" ; ")}.` : "Plus aucun chapitre verrouillé.",
        ]
          .filter(Boolean)
          .join(" ")
      );
    }
  );

  server.registerTool(
    "get_chapter",
    {
      title: "Lire un chapitre (cours retapé, méthodes, erreurs)",
      description:
        "Ce que TaekdHub garde d'un chapitre : le COURS de l'élève (retapé depuis le PDF de son professeur), ses méthodes et les erreurs qu'il y a faites. À APPELER AVANT de proposer un exercice ou une colle sur ce chapitre : vérifie que la notion visée figure bien dans son cours et tiens compte de ses erreurs. Si aucun cours n'est rangé, dis-le et demande à l'élève ; ne suppose pas ce qu'il a vu.",
      inputSchema: z.object({ chapitre: CHAPTER_FIELD, matiere: SUBJECT_HINT, avec_cours: BOOL().optional().describe("true par défaut ; false pour ne lire que méthodes et erreurs") }),
    },
    async ({ chapitre, matiere, avec_cours }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      try {
        const [notes, errors] = await Promise.all([readChapterNotes(user_id), readErrors(user_id)]);
        return text(describeChapter(found.chapter, notesFor(notes, found.chapter.id), errors, avec_cours !== false));
      } catch (cause) {
        return text(`Erreur : ${failure(cause).error}`);
      }
    }
  );

  server.registerTool(
    "save_course",
    {
      title: "Ranger le cours d'un chapitre",
      description:
        `Range dans TaekdHub le COURS d'un chapitre, RETAPÉ proprement à partir du PDF, de la photo ou du scan que l'élève t'a envoyé (le fichier d'origine n'est pas conservé). Retape fidèlement ce que dit le professeur — définitions, théorèmes AVEC leurs hypothèses, exemples, démonstrations clés — sans rien inventer ni « améliorer », et signale ce que tu n'as pas pu lire. Format : titres avec #, ##, ###, listes avec « - », paragraphes séparés par une ligne vide ; maths en texte Unicode lisible (⟺, ∈, ≤, ∑, ∫, ℝ), pas de LaTeX. ${COURSE_CHUNK_MAX} caractères au plus par appel : un long cours s'envoie en plusieurs fois, le premier avec mode « remplacer », les suivants avec « ajouter ». Dis ensuite à l'élève où le retrouver (page du chapitre, onglet Cours).`,
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD,
        matiere: SUBJECT_HINT,
        texte: z.string().min(1).max(COURSE_CHUNK_MAX).describe("le cours retapé (ou la suite du cours)"),
        mode: z.enum(["remplacer", "ajouter"]).describe("remplacer = écrase le cours rangé ; ajouter = colle ce texte à la suite"),
      }),
    },
    async ({ chapitre, matiere, texte, mode }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      const outcome = await mutateCollection(collectionStore(user_id, "chapterNotes"), (current) => setCourse(normalizeChapterNotes(current), found.chapter.id, texte, mode, new Date())).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      return text(`Cours rangé pour « ${found.chapter.title} » (${outcome.value.longueur} caractères au total). Visible sur la page du chapitre, onglet Cours.`);
    }
  );

  server.registerTool(
    "add_methods",
    {
      title: "Ranger des méthodes dans un chapitre",
      description:
        "Range dans la page d'un chapitre les MÉTHODES que tu viens de donner à l'élève, pour qu'il les retrouve (et les imprime en PDF). Une méthode = un titre court, « quand » l'utiliser (ce qui doit y faire penser : « Quand je vois… »), 1 à " +
        STEPS_MAX +
        " étapes courtes, et un piège si elle en a un. Une méthode du même titre REMPLACE l'ancienne : tu peux donc corriger. Maths en texte Unicode lisible, pas de LaTeX.",
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD,
        matiere: SUBJECT_HINT,
        methodes: z
          .array(
            z.object({
              titre: z.string().min(1).max(100).describe("ex : « Diagonaliser un endomorphisme »"),
              quand: z.string().min(1).max(300).describe("ex : « On veut une base où u s'écrit simplement, ou calculer uⁿ »"),
              etapes: z.array(z.string().min(1).max(300)).min(1).max(STEPS_MAX),
              piege: z.string().max(300).optional().describe("ex : « Vérifier que χ_u est scindé avant de conclure »"),
            })
          )
          .min(1)
          .max(METHODS_PER_CALL_MAX),
      }),
    },
    async ({ chapitre, matiere, methodes }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      const outcome = await mutateCollection(collectionStore(user_id, "chapterNotes"), (current) => addMethodes(normalizeChapterNotes(current), found.chapter.id, methodes, new Date())).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { added, replaced, total } = outcome.value;
      return text(`${added} méthode${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}${replaced ? `, ${replaced} remplacée${replaced > 1 ? "s" : ""}` : ""} dans « ${found.chapter.title} » (${total} au total). Page du chapitre, onglet Méthodes.`);
    }
  );

  server.registerTool(
    "add_errors",
    {
      title: "Noter des erreurs de l'élève sur un chapitre",
      description:
        "Note dans le carnet d'erreurs de l'élève, rattachées à un chapitre, les erreurs qu'il vient de faire (exercice, colle, DS…). Une erreur = UNE ligne de ce qui s'est mal passé (200 caractères au plus, concret : « a diagonalisé sans vérifier que χ_u est scindé ») et, si tu l'as, « à retenir » = ce qu'il fallait faire. Type : calcul, méthode, cours, lecture, rédaction ou temps. Elles apparaissent dans l'onglet Erreurs du chapitre (et en PDF). Une erreur déjà notée le même jour n'est pas dupliquée.",
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD,
        matiere: SUBJECT_HINT,
        erreurs: z
          .array(
            z.object({
              description: z.string().min(1).max(200),
              a_retenir: z.string().max(200).optional(),
              type: z.enum(ERROR_TYPES as unknown as [ErrorType, ...ErrorType[]]),
              source: z.enum(ERROR_SOURCES as unknown as [ErrorSource, ...ErrorSource[]]).optional().describe("colle / DS / DM / exercice / concours blanc / autre — « exercice » par défaut"),
              date: z.string().optional().describe("jour de l'exercice, AAAA-MM-JJ ; aujourd'hui par défaut"),
            })
          )
          .min(1)
          .max(12),
      }),
    },
    async ({ chapitre, matiere, erreurs }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      const outcome = await mutateCollection(collectionStore(user_id, "errors"), (current) => {
        const result = addChapterErrors(
          current,
          found.chapter,
          erreurs.map((entry) => ({ description: entry.description, fix: entry.a_retenir, type: entry.type, source: entry.source ?? "exercice", date: entry.date })),
          new Date()
        );
        return result.ok ? { ok: true, items: result.items, value: result.value } : result;
      }).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { added, skipped, total } = outcome.value;
      return text(`${added} erreur${added > 1 ? "s" : ""} notée${added > 1 ? "s" : ""}${skipped ? `, ${skipped} déjà présente${skipped > 1 ? "s" : ""}` : ""} sur « ${found.chapter.title} » (${total} au total). Page du chapitre, onglet Erreurs.`);
    }
  );

  server.registerTool(
    "get_exos",
    {
      title: "Lire le suivi des exos (catalogue et cases cochées)",
      description:
        "Le suivi d'exercices de l'élève : un catalogue de RÉFÉRENCES par chapitre (sujets d'annales Wikiprepa, exos d'oral BEOS, exos de manuels, exos de profs) et l'état de chaque case (seul, avec indices, raté, date de retour). Sans chapitre : vue d'ensemble (cases à revoir aujourd'hui, en pages ; chapitres avec au moins une case faite ; points faibles). Avec un chapitre : ses entrées (identifiant, cases), déjà tentées d'abord, en pages, avec filtres combinables (recherche, filiere, annee_min, source, statut). Avec chapitre + exo : la fiche d'une entrée ; pour une annale Wikiprepa, le plan du sujet (parties, questions, parties qui citent le chapitre). Une réponse incomplète finit par « page p/n — page suivante : page=p+1 ». À lire avant de proposer des exos ou une séance, et avant log_exos.",
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD.optional(),
        matiere: SUBJECT_HINT,
        recherche: z.string().max(120).optional().describe("avec un chapitre : tous les mots doivent figurer (début de mot, sans accents) dans le titre, le détail, le concours, l'année ou l'identifiant — « centrale 2024 », « nilpotent »"),
        filiere: z.string().max(40).optional().describe("avec un chapitre : « MP », « MP/MPI », « PSI »… — garde les entrées dont le titre porte une de ces filières (« MP » garde aussi « MP/MPI ») ; sans filière lisible, l'entrée est écartée"),
        annee_min: z.coerce.number().int().min(1990).max(2100).optional().describe("avec un chapitre : année ≥ annee_min (sans année connue, écartée)"),
        source: z
          .preprocess((value) => (typeof value === "string" ? value.trim().toLowerCase().replace(/s$/, "") : value), z.enum(["annale", "beos", "manuel", "autre"]))
          .optional()
          .describe("avec un chapitre : annale (écrits Wikiprepa), beos (oraux), manuel, autre (exos de profs : Garcin, Quercia, Rouget)"),
        statut: z.enum(["pas_fait", "a_revoir", "rate", "tout"]).optional().describe("avec un chapitre : pas_fait (jamais tentée), a_revoir (une case due aujourd'hui), rate (une case dont le dernier essai est raté), tout (défaut)"),
        limite: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).optional().describe(`entrées par page (défaut ${PAGE_SIZE_DEFAULT}, max ${PAGE_SIZE_MAX}) : liste du chapitre, ou liste « à revoir » sans chapitre`),
        page: z.coerce.number().int().min(1).max(1000).optional().describe("numéro de page (défaut 1)"),
        tous_chapitres: BOOL().optional().describe("sans chapitre : lister aussi les chapitres sans aucune case faite"),
        exo: z.string().min(1).max(160).optional().describe("avec un chapitre : identifiant ou titre d'une entrée → sa fiche (et le plan Wikiprepa pour une annale)"),
      }),
    },
    async ({ chapitre, matiere, recherche, filiere, annee_min, source, statut, limite, page, tous_chapitres, exo }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      try {
        const [notes, attemptsRow] = await Promise.all([readExoCatalogue(user_id), collectionStore(user_id, "attempts").read()]);
        const attempts = normalizeAttempts(attemptsRow?.items);
        const today = new Date().toLocaleDateString("en-CA");
        if (!chapitre) {
          if (exo) return text("Erreur : `exo` demande aussi `chapitre`.");
          return text(describeExosOverview(notes, attempts, today, { tousChapitres: tous_chapitres, limite, page }));
        }
        const found = findChapter(chapitre, matiere);
        if (!found.ok) return text(`Erreur : ${found.error}`);
        if (exo) {
          const entry = findExo(notesFor(notes, found.chapter.id)?.exos ?? [], exo);
          const slug = entry ? wikiprepaSlug(entry) : null;
          const plan = slug ? await readWikiPlan(slug) : null;
          return text(describeExoSheet(found.chapter, notes, attempts, today, exo, plan));
        }
        return text(describeChapterExos(found.chapter, notes, attempts, today, { recherche, filiere, annee_min, source, statut, limite, page }));
      } catch (cause) {
        return text(`Erreur : ${failure(cause).error}`);
      }
    }
  );

  server.registerTool(
    "add_exos",
    {
      title: "Ajouter des exos au catalogue d'un chapitre",
      description:
        "Range des RÉFÉRENCES d'exercices dans le catalogue d'un chapitre (écran Exos) : jamais l'énoncé, seulement le titre, le lien, les numéros de questions et, pour un manuel, le livre, le numéro et la page. Sources : annale (sujet d'écrit, lien Wikiprepa vers le corrigé, une case par question), beos (exo d'oral, lien vers la page BEOS, une case), manuel (« Titre du livre · ch. 3 · exo 3.7 », page, une case par question a, b, c…), autre. Même lien ou même titre = mise à jour de l'entrée existante (ses cases cochées sont gardées). Choisis des exos variés en concours, au programme MP, dont la méthode n'est pas annoncée.",
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD,
        matiere: SUBJECT_HINT,
        exos: z
          .array(
            z.object({
              source: z.enum(["annale", "beos", "manuel", "autre"]),
              titre: z.string().min(1).max(160).describe("« CCINP Maths 1 · MP 2025 · Ex. 3 », « BEOS n° 6123 · Mines-Ponts 2024 », « Nom du manuel · ch. 3 · exo 3.7 »"),
              detail: z.string().max(200).optional().describe("ce que l'exo travaille, ou « Corrigé p. 158 »"),
              url: z.string().max(600).optional().describe("lien http(s) vers l'énoncé ou le corrigé"),
              url_corrige: z.string().max(600).optional(),
              questions: z.union([z.array(z.string().min(1).max(12)).max(40), z.coerce.number().int().min(0).max(40)]).optional().describe("libellés des questions ([\"1\",\"2\"] ou [\"a\",\"b\"]) ou leur nombre ; absent = une seule case"),
              concours: z.string().max(60).optional(),
              annee: z.coerce.number().int().min(1990).max(2100).optional(),
              niveau: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional().describe("difficulté indicative, 1 à 3"),
              page: z.string().max(30).optional().describe("« p. 142 »"),
            })
          )
          .min(1)
          .max(60),
      }),
    },
    async ({ chapitre, matiere, exos }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      const inputs = exos.map(({ url_corrige, ...rest }) => ({ ...rest, ...(url_corrige ? { urlCorrige: url_corrige } : {}) }));
      const outcome = await mutateCollection(collectionStore(user_id, "chapterNotes"), (current) => addChapterExos(normalizeChapterNotes(current), found.chapter, inputs, new Date())).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { added, updated, total } = outcome.value;
      return text(`${added} exo${added > 1 ? "s" : ""} ajouté${added > 1 ? "s" : ""}${updated ? `, ${updated} mis à jour` : ""} dans « ${found.chapter.title} » (${total} au catalogue). Écran Exos.`);
    }
  );

  server.registerTool(
    "log_exos",
    {
      title: "Cocher des cases du suivi des exos",
      description:
        "Note ce que l'élève a fait sur des exos du catalogue : statut seul (réussi sans aide), indices (réussi avec indices) ou rate (raté, ou corrigé ouvert). Une tentative par case ; la date de retour se calcule seule (raté 3 j, indices 7 j, seul 14 puis 30, 60…). Entrée par identifiant (get_exos) ou par titre ; questions à cocher si l'entrée en a. Un piège noté apparaît dans la séance de révision. À appeler DE TOI-MÊME dès qu'un exo du catalogue est fini dans la conversation, avec `piege` (le pourquoi, en une ligne) dès qu'il y a eu indice ou échec. Un « rate » ajoute aussi le piège au carnet d'erreurs et une fiche « quelle idée t'a manqué ? » dans À revoir (le piège en est le verso : sans piège, la fiche est vide de sens). Ne coche que ce que l'élève a fait devant toi ou dit avoir fait ; un exo sauté ne se coche pas.",
      inputSchema: z.object({
        chapitre: CHAPTER_FIELD,
        matiere: SUBJECT_HINT,
        cases: z
          .array(
            z.object({
              exo: z.string().min(1).max(160).describe("identifiant ou titre de l'entrée"),
              questions: z.array(z.string().min(1).max(12)).max(40).optional(),
              statut: z.enum(["seul", "indices", "rate"]),
              piege: z.string().max(300).optional().describe("l'erreur ou l'idée à retenir, en une ligne"),
            })
          )
          .min(1)
          .max(30),
      }),
    },
    async ({ chapitre, matiere, cases }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const found = findChapter(chapitre, matiere);
      if (!found.ok) return text(`Erreur : ${found.error}`);
      try {
        const notes = await readExoCatalogue(user_id);
        const now = new Date();
        const today = now.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
        const outcome = await mutateCollection(collectionStore(user_id, "attempts"), (current) => logChapterExos(current, notes, found.chapter, cases, now, today)).catch(failure);
        if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
        const lines = [`Cases cochées sur « ${found.chapter.title} » :`, ...outcome.value.logged.map((line) => `- ${line}`)];
        // Raté : mêmes suites que sur l'écran Exos (carnet d'erreurs, fiche « quelle idée t'a manqué ? »).
        if (outcome.value.missed.length) {
          const follow = missedFollowUps(found.chapter, outcome.value.missed, today, now.toISOString());
          if (follow.errors.length) {
            const errorsOutcome = await mutateCollection(collectionStore(user_id, "errors"), (current) => {
              const result = addChapterErrors(current, found.chapter, follow.errors, now);
              return result.ok ? { ok: true, items: result.items, value: result.value } : result;
            }).catch(failure);
            lines.push(errorsOutcome.ok ? `Pièges notés dans le carnet d'erreurs : ${errorsOutcome.value.added}.` : `Carnet d'erreurs non mis à jour : ${errorsOutcome.error}`);
          }
          const cardsOutcome = await mutateCollection(collectionStore(user_id, "reviewItems"), (current) => addRedoCardsTo(current, follow.cards)).catch(failure);
          lines.push(cardsOutcome.ok ? `Fiches « quelle idée t'a manqué ? » ajoutées dans À revoir : ${cardsOutcome.value}.` : `Fiche de révision non créée : ${cardsOutcome.error}`);
        }
        return text(lines.join("\n"));
      } catch (cause) {
        return text(`Erreur : ${failure(cause).error}`);
      }
    }
  );

  server.registerTool(
    "get_progress",
    {
      title: "Historique de progression",
      description: "Renvoie l'historique des exercices, du plus récent au plus ancien (filtrable par matière/chapitre).",
      inputSchema: z.object({
        matiere: z.string().optional(),
        chapitre: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
      }),
    },
    async ({ matiere, chapitre, limit }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      let q = db().from("exercise_logs").select("*").eq("user_id", user_id).order("created_at", { ascending: false }).limit(limit ?? 100);
      if (matiere) q = q.ilike("matiere", `%${matiere}%`);
      if (chapitre) q = q.ilike("chapitre", `%${chapitre}%`);
      const { data, error } = await q;
      return text(error ? `Erreur : ${error.message}` : JSON.stringify(data));
    }
  );

  server.registerTool(
    "add_echeance",
    {
      title: "Ajouter des échéances (DS, colles, DM…)",
      description:
        `Ajoute 1 à ${ECHEANCES_MAX} échéances d'un coup (ex : tout le planning de DS du trimestre). Elles apparaissent dans TaekdHub (écran Échéances, planificateur) et dans get_today. Une date invalide ou passée fait refuser TOUT le lot, rien n'est écrit : corrige et renvoie. Une échéance déjà présente (même titre, même jour) est sautée, pas dupliquée — renvoyer le même lot est donc sans danger. Vérifie ensuite avec list_echeances.`,
      inputSchema: z.object({ echeances: z.array(z.object(ECHEANCE_FIELDS)).min(1).max(ECHEANCES_MAX) }),
    },
    async ({ echeances }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const now = new Date();
      const chapters = await readChapterMemory(user_id).catch(() => []);
      const outcome = await mutateCollection(collectionStore(user_id, "workItems"), (current) => addEcheances(current, echeances, chapters, now)).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      const { added, duplicates, unknownChapters } = outcome.value;
      return text(
        [
          `${added.length} échéance${added.length > 1 ? "s" : ""} ajoutée${added.length > 1 ? "s" : ""}.`,
          duplicates.length ? `Déjà présente${duplicates.length > 1 ? "s" : ""}, non dupliquée${duplicates.length > 1 ? "s" : ""} : ${duplicates.join(", ")}.` : "",
          unknownChapters.length ? `Chapitres absents de la mémoire de l'élève, gardés dans la note : ${unknownChapters.join(", ")}.` : "",
          JSON.stringify(added.map((item) => describeEcheance(item, chapters, now))),
        ]
          .filter(Boolean)
          .join(" ")
      );
    }
  );

  server.registerTool(
    "update_echeance",
    {
      title: "Modifier une échéance",
      description:
        "Corrige une échéance par son `id` (donné par list_echeances ou get_today) : seuls les champs fournis changent. `chapitres` REMPLACE la liste entière. Mêmes règles de date et de doublon que add_echeance.",
      inputSchema: z.object({
        id: z.string(),
        titre: ECHEANCE_FIELDS.titre.optional(),
        matiere: ECHEANCE_FIELDS.matiere.optional(),
        type: ECHEANCE_FIELDS.type.optional(),
        date: ECHEANCE_FIELDS.date.optional(),
        chapitres: ECHEANCE_FIELDS.chapitres,
        note: ECHEANCE_FIELDS.note,
        minutes: ECHEANCE_FIELDS.minutes,
      }),
    },
    async ({ id, ...patch }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const now = new Date();
      const chapters = await readChapterMemory(user_id).catch(() => []);
      const outcome = await mutateCollection(collectionStore(user_id, "workItems"), (current) => updateEcheance(current, id, patch, chapters, now)).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      return text(`Modifiée. ${JSON.stringify(describeEcheance(outcome.value, chapters, now))}`);
    }
  );

  server.registerTool(
    "delete_echeance",
    {
      title: "Supprimer une échéance",
      description: "Supprime une échéance par son `id` (list_echeances). Elle disparaît de TaekdHub sur tous les appareils et de get_today. À n'utiliser que si l'élève le demande, ou pour une échéance créée par erreur.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const outcome = await mutateCollection(collectionStore(user_id, "workItems"), (current) => deleteEcheance(current, id, new Date())).catch(failure);
      if (!outcome.ok) return text(`Erreur : ${outcome.error}`);
      return text(`Supprimée : « ${outcome.value.title} » (${outcome.value.dueDate ?? "sans date"}).`);
    }
  );

  server.registerTool(
    "list_echeances",
    {
      title: "Lister les échéances à venir",
      description:
        "Les échéances encore à faire, d'aujourd'hui à `jours` jours (toutes si absent), la plus proche d'abord, avec leur `id` (pour update_echeance / delete_echeance), leurs chapitres et leur note. Appelle-la après add_echeance pour vérifier, et avant d'en ajouter pour éviter les doublons de titre approchant.",
      inputSchema: z.object({ jours: z.coerce.number().int().min(0).max(366).optional() }),
    },
    async ({ jours }) => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const [items, chapters] = await Promise.all([collectionStore(user_id, "workItems").read(), readChapterMemory(user_id)]).catch((cause: unknown) => [failure(cause), null] as const);
      if (items && "ok" in items) return text(`Erreur : ${items.error}`);
      const list = listEcheances(items?.items, chapters, new Date(), jours);
      return text(list.length ? JSON.stringify(list) : "Aucune échéance à venir.");
    }
  );

  server.registerTool(
    "get_today",
    {
      title: "Où j'en suis aujourd'hui",
      description:
        "L'état du jour dans TaekdHub : la recommandation Next Move (raison, problème corrigé, critère de fin), le point faible principal établi par le diagnostic (cours, méthode, application, calcul, temps… avec ses preuves), les exercices à refaire sans aide, les échéances et DS des 14 prochains jours (avec leur `id`, modifiables par update_echeance), la mémoire des chapitres, les erreurs récentes, les cartes Anki dues au dernier relevé. À appeler AVANT de proposer un exercice, pour viser le vrai point faible. " + LOCK_RULE,
      inputSchema: z.object({}),
    },
    async () => {
      const user_id = await ownerId();
      if (!user_id) return text(NO_OWNER);
      const client = db();
      const [collections, annales] = await Promise.all([
        client.from("user_collections").select("collection, items").eq("user_id", user_id),
        client.from("exercise_logs").select("*").eq("user_id", user_id).order("created_at", { ascending: false }).limit(1000),
      ]);
      if (collections.error) return text(`Erreur : ${collections.error.message}`);
      if (annales.error) return text(`Erreur : ${annales.error.message}`);
      const byName: Record<string, unknown> = {};
      for (const row of collections.data ?? []) byName[row.collection as string] = row.items;
      if (Object.keys(byName).length === 0) {
        return text("Aucune donnée synchronisée : l'élève doit se connecter à son compte dans TaekdHub (Réglages → Compte) pour que ses séances, échéances et chapitres soient lisibles ici.");
      }
      return text(JSON.stringify(buildTodaySnapshot(byName, annales.data, new Date())));
    }
  );
}, { instructions: SERVER_INSTRUCTIONS });

/**
 * FLUX D'ÉCOUTE. Le client peut ouvrir un `subscriptions/listen` : un flux
 * SSE qui attend des avis de changement (liste d'outils, ressources). Ce
 * serveur n'en publie jamais, et le SDK garde pourtant le flux ouvert
 * indéfiniment — jusqu'à ce que Vercel tue la fonction à `maxDuration`,
 * ce qui remplissait les journaux de « Task timed out after 60 seconds »
 * (une par minute de conversation). On le ferme nous-mêmes un peu avant :
 * le client se reconnecte comme il le faisait déjà, mais sans erreur.
 */
const LISTEN_MAX_MS = 50_000;

async function isListen(req: Request): Promise<boolean> {
  if (req.method !== "POST" || !(req.headers.get("content-type") || "").includes("application/json")) return false;
  try {
    const body: unknown = await req.clone().json();
    return !!body && typeof body === "object" && (body as { method?: unknown }).method === "subscriptions/listen";
  } catch {
    return false;
  }
}

/**
 * Recopie le corps du flux et le ferme au bout de `ms`. Annuler la lecture
 * déclenche le `cancel()` du SDK, qui désabonne l'écouteur et arrête les
 * battements « keepalive ». (Passer un signal d'abandon à une copie de la
 * requête ne suffit pas : undici ne le suit que par référence faible, et il
 * se perd.)
 */
function closeAfter(res: Response, ms: number): Response {
  if (!res.body) return res;
  const reader = res.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setTimeout(() => {
        reader.cancel().catch(() => {});
        try {
          controller.close();
        } catch {}
      }, ms);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          clearTimeout(timer);
          controller.close();
        } else controller.enqueue(value);
      } catch {
        clearTimeout(timer);
        try {
          controller.close();
        } catch {}
      }
    },
    cancel(reason) {
      clearTimeout(timer);
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: res.status, headers: res.headers });
}

async function guarded(req: Request) {
  const secret = process.env.MCP_SECRET;
  // Clé dans le chemin : /api/mcp/<clé>
  const key = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  if (!isMcpKeyValid(key, secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const listen = await isListen(req);
  const res = await mcp(req);
  return listen ? closeAfter(res, LISTEN_MAX_MS) : res;
}

export const maxDuration = 60;
export { guarded as GET, guarded as POST, guarded as DELETE };
