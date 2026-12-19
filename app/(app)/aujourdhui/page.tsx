import { redirect } from "next/navigation";

/** L'ancienne « Séance du jour » vit désormais dans l'accueil (components/dashboard-overview.tsx). */
export default function AujourdhuiPage() {
  redirect("/dashboard");
}
