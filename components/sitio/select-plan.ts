import { LS_PLAN } from "@/lib/onboarding-storage";
import { trackEvent } from "@/lib/track-event";
import type { PlanType } from "@/types/plan";

/** Evento de marketing: origen solo distingue /planes del resto del sitio. */
export function trackRegistroIniciado(plan: PlanType) {
  trackEvent("registro_iniciado", { plan, origen: location.pathname === "/planes" ? "planes" : "home" });
}

/** El paso 1 del onboarding (el plan) lee LS_PLAN: el plan elegido acá llega preseleccionado. */
export function selectPlan(plan: PlanType, push: (href: string) => void) {
  trackRegistroIniciado(plan);
  try {
    localStorage.setItem(LS_PLAN, plan);
  } catch {
    // Sin storage el onboarding arranca en Trial, que es el default.
  }
  push("/owner/onboarding");
}
