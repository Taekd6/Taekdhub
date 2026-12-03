"use client";

import { useEffect, useState } from "react";
import { parseBundledCatalogue, type BundledCatalogue } from "@/lib/beos-catalogue";
import { mergeBundled, parseProfsCatalogue } from "@/lib/profs-catalogue";

/*
 * Les oraux BEOS et les exos de profs livrés avec l'application
 * (lib/beos-catalogue.ts, lib/profs-catalogue.ts), chargés
 * UNE fois par onglet et seulement quand un écran Exos les demande : le
 * module généré devient un fichier séparé (import dynamique), mis en cache
 * par le navigateur. Tant qu'il n'est pas là, les écrans affichent le
 * catalogue de l'élève seul — rien n'attend.
 */
let loaded: BundledCatalogue | null = null;
let loading: Promise<BundledCatalogue> | null = null;

function load(): Promise<BundledCatalogue> {
  loading ??= Promise.all([import("@/data/beos-catalogue.generated"), import("@/data/profs-catalogue.generated"), import("@/data/annales-info.generated")])
    .then(([beos, profs, info]) => (loaded = mergeBundled(parseBundledCatalogue(beos.BEOS_CATALOGUE_JSON), parseProfsCatalogue(profs.PROFS_CATALOGUE_JSON), parseProfsCatalogue(info.ANNALES_INFO_JSON))))
    .catch(() => {
      loading = null; // hors ligne au premier chargement : on réessaiera au prochain écran
      return new Map() as BundledCatalogue;
    });
  return loading;
}

export function useBeosCatalogue(): BundledCatalogue | null {
  const [catalogue, setCatalogue] = useState<BundledCatalogue | null>(loaded);
  useEffect(() => {
    if (loaded) return;
    let alive = true;
    // Après le premier affichage, quand le navigateur souffle (au plus tard 1,5 s) :
    // l'écran montre d'abord le catalogue de l'élève, les oraux arrivent ensuite.
    const start = () =>
      void load().then((value) => {
        if (alive) setCatalogue(value);
      });
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle ? window.requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 200);
    return () => {
      alive = false;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, []);
  return catalogue;
}
