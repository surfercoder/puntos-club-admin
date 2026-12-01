"use client";

import { useEffect } from "react";

import { DEMO_HREF } from "@/components/sitio/rich";
import { trackRegistroIniciado } from "@/components/sitio/select-plan";
import { trackEvent } from "@/lib/track-event";

/** Un solo listener para los links de las páginas server: mails y "Solicitar demo". */
export function TrackClicks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const href = (e.target as Element).closest("a")?.getAttribute("href");
      if (href?.startsWith("mailto:")) trackEvent("clic_contacto", { canal: "mail" });
      else if (href === DEMO_HREF) trackRegistroIniciado("trial");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
