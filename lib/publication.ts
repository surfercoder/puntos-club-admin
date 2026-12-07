// Requisitos para publicar el club. La validación real vive en la base
// (private.org_publish_requirements): acá solo el orden, el texto y a dónde
// lleva cada uno. Para sumar uno, agregarlo en los dos lados con la misma clave.
export const REQUIREMENTS = [
  { key: "logo", href: "/dashboard/settings/organization" },
  { key: "description", href: "/dashboard/settings/organization" },
  { key: "branch", href: "/dashboard/branch" },
  { key: "points", href: "/dashboard/points-rules" },
  { key: "reward", href: "/dashboard/product/create" },
] as const;

// Evento que avisa a la tarjeta del sidebar que un guardado sin navegación
// pudo cambiar un requisito (p. ej. logo o descripción del perfil del club).
export const PUBLICATION_CHANGED_EVENT = "publication:changed";

export type RequirementKey = (typeof REQUIREMENTS)[number]["key"];

export type PublicationStatus = {
  requirements: Partial<Record<RequirementKey, boolean>>;
  published_at: string | null;
  auto_unpublished_at: string | null;
};

export type PublicationState = "unpublished" | "ready" | "published";

export function summarize(status: PublicationStatus) {
  const done = REQUIREMENTS.filter((r) => status.requirements[r.key]).length;
  const total = REQUIREMENTS.length;
  const state: PublicationState = status.published_at
    ? "published"
    : done === total
      ? "ready"
      : "unpublished";
  return { done, total, percent: Math.round((done / total) * 100), state };
}
