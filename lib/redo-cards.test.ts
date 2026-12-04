import { describe, expect, it } from "vitest";
import { addRedoCards, convertRedoTasks, isRedoCardOf, redoCard } from "@/lib/redo-cards";
import { normalizeReviewItem, type WorkItem } from "@/lib/storage";
import { createWorkItem } from "@/lib/work-items";

const NOW = new Date("2026-12-04T12:00:00Z");

function task(title: string, note: string, status: WorkItem["status"] = "à faire"): WorkItem {
  const item = createWorkItem({ title, kind: "exercices", subject: "Mathématiques", estimatedMinutes: 20, dueDate: "2026-12-05" }, NOW);
  return { ...item, note, status };
}

describe("fiches « Exo raté »", () => {
  it("recto = la question, verso = le piège puis le corrigé ; passe la normalisation", () => {
    const card = redoCard({ subject: "Mathématiques", label: "CCINP 2024 · Q3", chapterTitle: "Réduction", pieges: ["a oublié que χ_u est scindé"], url: "https://exemple.fr/c", page: "p. 12", createdAt: NOW.toISOString() });
    expect(card.text).toBe("Exo raté — CCINP 2024 · Q3 (Réduction) : quelle idée t'a manqué ?");
    expect(card.answer).toBe("a oublié que χ_u est scindé\nCorrigé : https://exemple.fr/c\nManuel p. 12");
    expect(normalizeReviewItem(card)).toEqual(card);
    expect(isRedoCardOf(card, NOW.toISOString())).toBe(true);
  });

  it("titre très long : coupé sans perdre la question", () => {
    const card = redoCard({ subject: "Physique", label: "x".repeat(400), chapterTitle: "Diffusion", pieges: [], createdAt: NOW.toISOString() });
    expect(card.text.length).toBeLessThanOrEqual(200);
    expect(card.text.endsWith("quelle idée t'a manqué ?")).toBe(true);
    expect(normalizeReviewItem(card)).not.toBeNull();
  });

  it("pas de doublon", () => {
    const card = redoCard({ subject: "Mathématiques", label: "A", chapterTitle: "B", pieges: [], createdAt: NOW.toISOString() });
    const once = addRedoCards([], [card]);
    expect(addRedoCards(once.items, [{ ...card, id: "autre" }]).added).toBe(0);
  });

  it("convertit les anciennes tâches « Refaire » ouvertes, une seule fois", () => {
    const open = task("Refaire : CCINP 2025 · Q1, Q2", "Réduction\nhttps://wikiprepa.fr/x\nPiège : χ_u non scindé");
    const done = task("Refaire : Vieux", "Séries", "terminé");
    const other = task("TD 12 exo 3", "");
    const first = convertRedoTasks([open, done, other], []);
    expect(first.converted).toBe(1);
    expect(first.reviewItems).toHaveLength(1);
    expect(first.reviewItems[0]).toMatchObject({ id: `redo-${open.id}`, text: "Exo raté — CCINP 2025 · Q1, Q2 (Réduction) : quelle idée t'a manqué ?", answer: "χ_u non scindé\nCorrigé : https://wikiprepa.fr/x" });
    expect(first.workItems.find((item) => item.id === open.id)?.status).toBe("abandonné");
    expect(first.workItems.find((item) => item.id === done.id)?.status).toBe("terminé");
    expect(first.workItems.find((item) => item.id === other.id)?.status).toBe("à faire");
    const again = convertRedoTasks(first.workItems, first.reviewItems);
    expect(again.converted).toBe(0);
    // Deux appareils qui convertissent la même tâche : même identifiant, aucun doublon.
    expect(convertRedoTasks([open], first.reviewItems).reviewItems).toHaveLength(1);
  });
});
