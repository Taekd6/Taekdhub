"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Library, Settings, CalendarRange, Timer, ListChecks, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * NAVIGATION — une barre haute, pas une colonne latérale.
 *
 * TaekdHub est un produit de LECTURE : ce qu'il faut donner à l'écran, c'est
 * de la largeur pour le contenu, pas un meuble vertical. La barre haute coûte
 * 64 px, et donne la même géométrie sur les trois formats. Sur mobile, elle
 * est doublée d'une barre d'onglets en bas — les mêmes destinations, à
 * portée de pouce.
 *
 * CINQ destinations + deux outils. « Chrono » (/session) et « Réglages » ne
 * sont pas des lieux où l'on va travailler : ce sont des outils, en icônes à
 * droite de la barre haute (mobile, iPad) et en bas de la colonne latérale
 * (grand écran).
 *
 * PAS DE BANQUE, PAS DE CONCOURS : l'élève travaille sur ses propres
 * feuilles et ne fait qu'y consigner son temps et ses notes.
 *
 * REFONTE « LIQUID GLASS » (iOS 26). Les deux barres sont des CAPSULES DE
 * VERRE qui flottent au-dessus du contenu, détachées des bords : le contenu
 * passe dessous, flouté et saturé. L'onglet actif prend l'ENCRE de la
 * palette sur une pastille teintée. Sur téléphone, l'accueil a sa propre barre (avatar, date,
 * réglages — components/home/hero.tsx) : la barre haute globale s'y efface
 * pour laisser la maquette respirer.
 *
 * `match` : préfixes d'URL qui allument l'onglet, en plus de `href` — Cours
 * reste allumé sur une fiche `/chapitre/…`, Aujourd'hui sur l'ancienne
 * adresse `/aujourdhui` (redirigée vers l'accueil).
 */
type Destination = { href: string; label: string; icon: typeof Home; match?: string[] };

const DESTINATIONS: Destination[] = [
  { href: "/dashboard", label: "Aujourd'hui", icon: Home, match: ["/aujourdhui"] },
  { href: "/semaine", label: "Semaine", icon: CalendarRange },
  { href: "/exos", label: "Travail", icon: ListChecks },
  { href: "/chapitres", label: "Cours", icon: Library, match: ["/chapitre"] },
  { href: "/progress", label: "Progrès", icon: TrendingUp },
];

/**
 * LA COLONNE LATÉRALE (grand écran) — les mêmes cinq destinations que la
 * barre d'onglets ; les outils (Chrono, Réglages) sont posés en bas. Le reste
 * (planification, révisions, Anki, échéances…) existe toujours à son
 * adresse, pour Claude et pour un lien direct, mais ne s'affiche pas dans la
 * navigation.
 */
const SIDEBAR = DESTINATIONS;

const TOOLS = [
  { href: "/session", label: "Chrono", icon: Timer },
  { href: "/settings", label: "Réglages", icon: Settings },
];

/** Une section est active si l'URL commence par son chemin — les écrans de détail (`/preparation?...`) gardent leur onglet allumé. */
function useActive() {
  const pathname = usePathname();
  const under = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  return (href: string, match: string[] = []) => under(href) || match.some(under);
}

export function AppNav() {
  const isActive = useActive();
  const onHome = usePathname() === "/dashboard";

  return (
    <>
      {/* ── BARRE HAUTE ────────────────────────────────────────────
          Une capsule de verre (`.glass`) de 56 px, à 12 px du haut et des
          bords : elle flotte, le contenu défile dessous. `sticky` et non
          `fixed` : la page garde son flux normal, et la barre ne recouvre
          jamais une ancre atteinte au clavier. */}
      <header className={cn("vt-nav-top sticky top-0 z-40 px-3 pt-3 sm:px-4 lg:hidden print:hidden", onHome && "max-lg:hidden")}>
        <div className="glass mx-auto flex h-14 max-w-[var(--shell-max)] items-center gap-2 rounded-full pl-3 pr-2 sm:pl-4">
          <Link
            href="/dashboard"
            className="press mr-1 flex min-h-11 shrink-0 items-center rounded-lg pr-2 lg:mr-6"
            aria-label="TaekdHub — accueil"
          >
            <Wordmark />
          </Link>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            {TOOLS.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  href={href}
                  title={label}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "press grid h-10 w-10 place-items-center rounded-full transition-colors duration-200 max-lg:h-11 max-lg:w-11",
                    active ? "bg-accent/10 text-accent" : "text-muted hover:text-ink"
                  )}
                >
                  <Icon size={18} strokeWidth={2} />
                </Link>
              );
            })}
          </div>
        </div>
      </header>

      <Sidebar />

      {/* ── BARRE D'ONGLETS MOBILE ─────────────────────────────────
          La barre d'onglets d'iOS 26 : une capsule de verre qui flotte à
          12 px des bords, au-dessus de la marge de sécurité des téléphones à
          encoche. Cinq destinations, sans plus ; Chrono et Réglages sont dans
          la barre haute. L'onglet actif est posé sur une pastille teintée. */}
      <nav
        aria-label="Sections"
        className="vt-nav-tab glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 rounded-[2rem] px-1.5 py-1 lg:hidden print:hidden"
      >
        {DESTINATIONS.map((destination) => {
          const { href, label, icon: Icon, match } = destination;
          const active = isActive(href, match);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "press flex min-h-[var(--tabbar-h)] flex-col items-center justify-center gap-1 rounded-[1.5rem] px-0.5 py-1.5 text-[0.6875rem] font-semibold transition-colors duration-300",
                active ? "bg-accent/10 text-accent" : "text-subtle"
              )}
            >
              <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
              <span className="leading-none">{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

/** Colonne fixe à gauche, visible dès `lg` : le cadre (app-shell.tsx) lui réserve sa largeur. */
function Sidebar() {
  const isActive = useActive();
  const item = (href: string, label: string, Icon: typeof Home, match?: string[]) => {
    const active = isActive(href, match);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors duration-200",
          active ? "bg-accent/10 text-accent" : "text-muted hover:bg-inset hover:text-ink"
        )}
      >
        <Icon size={18} strokeWidth={active ? 2.2 : 1.9} aria-hidden />
        {label}
      </Link>
    );
  };
  return (
    <aside className="vt-nav-side glass fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col px-3 pb-4 pt-5 lg:flex print:hidden">
      <Link href="/dashboard" className="press mb-6 flex min-h-11 items-center rounded-lg px-2" aria-label="TaekdHub — accueil">
        <Wordmark />
      </Link>
      <nav aria-label="Sections" className="flex flex-col gap-1">
        {SIDEBAR.map(({ href, label, icon, match }) => item(href, label, icon, match))}
      </nav>
      <div className="mt-auto flex flex-col gap-1">
        {TOOLS.map(({ href, label, icon }) => item(href, label, icon))}
      </div>
    </aside>
  );
}

/**
 * SIGNATURE — une pastille ronde en dégradé de marque (l'avatar de
 * l'accueil, en petit), puis le nom en 700, à l'encre.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("t-wordmark inline-flex items-center gap-2 text-ink", className)}>
      <span aria-hidden className="grad-brand grid h-7 w-7 place-items-center rounded-full text-[0.8125rem] [box-shadow:0_6px_14px_-6px_var(--g1)]">
        T
      </span>
      TaekdHub
    </span>
  );
}
