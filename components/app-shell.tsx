import { NavTransitions } from "@/components/ui/nav-transitions";
import { AccountProvider } from "@/components/account/account-provider";
import { AppNav } from "@/components/app-nav";
import { StorageAlert } from "@/components/storage-alert";
import { ActivityTracker } from "@/components/activity-tracker";
import { RedoConverter } from "@/components/redo-converter";

/**
 * CADRE DE L'APPLICATION.
 *
 * Une seule colonne centrée, bornée à `--shell-max`.
 *
 * LE FOND. L'aplat (#f5f5f7 en clair, presque noir en sombre) est posé sur
 * `body` (app/globals.css). Par-dessus, et SOUS tout le contenu, trois HALOS
 * pastel teintés par la palette (`.halo-a` en c1, `.halo-b` en c2, `.halo-c` en bas) qui
 * dérivent très lentement — la lumière de la maquette « Revolut clair ».
 * Leur calque est `fixed` : ils restent en place pendant le défilement,
 * comme une lumière et non comme un décor collé à la page. Jamais
 * cliquables, jamais lus (`aria-hidden`).
 *
 * `pb-32` sous `lg` réserve la hauteur de la barre d'onglets mobile, qui est
 * en position fixe : sans cela, le dernier élément de chaque page se
 * retrouverait définitivement dessous.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    // Compte et synchronisation (components/account/account-provider.tsx) : actif
    // sur toutes les pages, inerte quand Supabase n'est pas configuré.
    <AccountProvider>
      <div className="min-h-screen lg:pl-[var(--sidebar-w)]">
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden print:hidden">
          <div className="halo halo-a" />
          <div className="halo halo-b" />
          <div className="halo halo-c" />
        </div>
        <div aria-hidden className="scroll-progress print:hidden" />
        <NavTransitions />
        <ActivityTracker />
        <RedoConverter />
        <AppNav />
        {/* Plus de bannières d'alerte dans l'application (2026-10-24, à la demande de l'élève : TaekdHub est un outil d'organisation, il ne doit pas le relancer). `components/alerts/alert-center.tsx` et `lib/alerts.ts` sont conservés ; les notifications iPhone se règlent dans Réglages. */}
        <main className="mx-auto w-full max-w-[var(--shell-max)] px-4 pb-32 pt-5 sm:px-6 sm:pt-10 lg:pb-24 lg:pt-10">
          <StorageAlert />
          {children}
        </main>
      </div>
    </AccountProvider>
  );
}
