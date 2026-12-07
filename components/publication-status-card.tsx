"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, CheckCircle2, Circle, ExternalLink, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { publishOrganization } from "@/actions/dashboard/organization/publication";
import { Clubi } from "@/components/dashboard/home/clubi";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSidebar } from "@/components/ui/sidebar";
import { PUNTOS_CLUB_WEB_URL } from "@/lib/mobile-apps";
import {
  PUBLICATION_CHANGED_EVENT,
  REQUIREMENTS,
  summarize,
  type PublicationStatus,
} from "@/lib/publication";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const GRADIENT = "bg-linear-to-r from-[#7C3AED] to-[#EC4899]";

/**
 * Tarjeta "Estado de publicación" del sidebar (owner y collaborator). Los
 * requisitos los calcula la base; se vuelven a pedir al navegar y cuando un
 * guardado sin navegación (perfil del club) dispara PUBLICATION_CHANGED_EVENT.
 * ponytail: con el sidebar colapsado no se muestra; sumar un ícono si hace falta.
 */
export function PublicationStatusCard({ activeOrgId }: { activeOrgId: string }) {
  const t = useTranslations("Publication");
  const tCommon = useTranslations("Common");
  const pathname = usePathname();
  const { state: sidebarState } = useSidebar();
  const [status, setStatus] = React.useState<PublicationStatus | null>(null);
  const [reload, setReload] = React.useState(0);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [successOpen, setSuccessOpen] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    createClient()
      .rpc("organization_publication_status", { p_org: Number(activeOrgId) })
      .then(({ data }) => {
        if (!cancelled) setStatus((data as PublicationStatus | null) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, pathname, reload]);

  React.useEffect(() => {
    const bump = () => setReload((n) => n + 1);
    window.addEventListener(PUBLICATION_CHANGED_EVENT, bump);
    return () => window.removeEventListener(PUBLICATION_CHANGED_EVENT, bump);
  }, []);

  if (!status || sidebarState === "collapsed") return null;

  const { done, total, percent, state } = summarize(status);
  const clubUrl = `${PUNTOS_CLUB_WEB_URL}/organization/${activeOrgId}`;

  const publish = async () => {
    setPublishing(true);
    let error: string | null;
    try {
      ({ error } = await publishOrganization());
    } catch {
      error = tCommon("error");
    }
    setPublishing(false);
    setConfirmOpen(false);
    setReload((n) => n + 1);
    if (error) {
      toast.error(error);
      return;
    }
    setSuccessOpen(true);
  };

  const successDialog = (
    <Dialog open={successOpen} onOpenChange={setSuccessOpen}>
      <DialogContent className="sm:max-w-sm text-center">
        <Clubi className="mx-auto h-32 w-auto" />
        <DialogHeader className="items-center text-center sm:text-center">
          <DialogTitle>{t("successTitle")}</DialogTitle>
          <DialogDescription>{t("successDescription")}</DialogDescription>
        </DialogHeader>
        <Button asChild className={cn(GRADIENT, "text-white hover:opacity-90")}>
          <a href={clubUrl} target="_blank" rel="noopener noreferrer">
            {t("viewClub")}
          </a>
        </Button>
      </DialogContent>
    </Dialog>
  );

  if (state === "published") {
    return (
      <div className="mx-2 rounded-2xl border border-[#EDE9FE] bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="size-4 text-brand-green" aria-hidden="true" />
          <span>{t("published")}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t("publishedHint")}</p>
        <a
          href={clubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#6D28D9] hover:underline"
        >
          {t("viewClub")}
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
        {successDialog}
      </div>
    );
  }

  const ready = state === "ready";
  const wasUnpublished = Boolean(status.auto_unpublished_at);

  return (
    <div className="mx-2 rounded-2xl border border-[#EDE9FE] bg-[#F5F3FF] p-3 shadow-sm">
      <p className="text-sm font-semibold">{t("title")}</p>
      <span
        className={cn(
          "mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
          ready ? "bg-[#EDE9FE] text-[#6D28D9]" : "bg-orange-100 text-orange-700",
        )}
      >
        <span
          className={cn("size-1.5 rounded-full", ready ? "bg-[#7C3AED]" : "bg-orange-400")}
          aria-hidden="true"
        />
        {ready ? t("ready") : t("unpublished")}
      </span>

      {wasUnpublished && !ready && (
        <p className="mt-2 flex gap-1.5 text-xs text-orange-700">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {t("autoUnpublished")}
        </p>
      )}

      <div className="mt-2 flex items-center gap-2">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EDE9FE]"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t("progress", { percent })}
        >
          <div className="h-full rounded-full bg-[#7C3AED]" style={{ width: `${percent}%` }} />
        </div>
        <span className="text-xs font-medium tabular-nums">{percent}%</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t("count", { done, total })}</p>

      <Popover>
        <PopoverTrigger className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#6D28D9] hover:underline">
          {wasUnpublished ? t("viewPending") : t("viewRequirements")}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent side="right" align="start" sideOffset={12} className="w-80 rounded-2xl p-4">
          <p className="font-semibold">{t("popoverTitle")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("popoverDescription")}</p>
          <ul className="mt-3 divide-y border-y">
            {REQUIREMENTS.map(({ key, href }) =>
              status.requirements[key] ? (
                <li key={key} className="flex items-center gap-2 py-2 text-sm">
                  <CheckCircle2 className="size-5 shrink-0 fill-brand-green text-white" aria-hidden="true" />
                  <span>{t(`requirements.${key}.done`)}</span>
                  <span className="sr-only">{t("doneSr")}</span>
                </li>
              ) : (
                <li key={key}>
                  <Link href={href} className="flex items-center gap-2 py-2 text-sm hover:text-[#6D28D9]">
                    <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{t(`requirements.${key}.todo`)}</span>
                    <ArrowRight className="size-4 text-[#7C3AED]" aria-hidden="true" />
                  </Link>
                </li>
              ),
            )}
          </ul>
          <Button
            className={cn("mt-3 w-full", ready ? `${GRADIENT} text-white hover:opacity-90` : "")}
            disabled={!ready}
            onClick={() => setConfirmOpen(true)}
          >
            {t("publish")}
          </Button>
        </PopoverContent>
      </Popover>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("confirmTitle")}</DialogTitle>
            <DialogDescription>{t("confirmDescription")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={publishing}>
              {t("cancel")}
            </Button>
            <Button
              className={cn(GRADIENT, "text-white hover:opacity-90")}
              onClick={publish}
              disabled={publishing}
            >
              {t("confirmPublish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {successDialog}
    </div>
  );
}
