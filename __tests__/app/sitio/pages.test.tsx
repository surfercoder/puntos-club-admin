import { render, screen } from "@testing-library/react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import SitioLayout from "@/app/(sitio)/layout";
import Home, { generateMetadata as homeMeta } from "@/app/(sitio)/page";
import BeneficiosPage, { generateMetadata as benefitsMeta } from "@/app/(sitio)/beneficios/page";
import ComoFuncionaPage, { generateMetadata as howMeta } from "@/app/(sitio)/como-funciona/page";
import PlanesPage, { generateMetadata as plansMeta } from "@/app/(sitio)/planes/page";
import PreguntasFrecuentesPage, { generateMetadata as faqMeta } from "@/app/(sitio)/preguntas-frecuentes/page";
import UnirsePage, { generateMetadata as joinMeta } from "@/app/(sitio)/unirse/[id]/page";
import { getPublicPlanLimits } from "@/lib/plans/public-limits";

// Los hijos async (server components) no se pueden renderizar con RTL: tienen sus propios tests.
jest.mock("@/components/sitio/site-header", () => ({ SiteHeader: () => <header>header</header> }));
jest.mock("@/components/sitio/site-footer", () => ({ SiteFooter: () => <footer>footer</footer> }));
jest.mock("@/components/sitio/hero-dashboard", () => ({ HeroDashboard: () => <div>hero-dashboard</div> }));
jest.mock("@/components/sitio/home-plans", () => ({ HomePlans: () => <div>home-plans</div> }));
jest.mock("@/components/sitio/plans-table", () => ({ PlansTable: () => <div>plans-table</div> }));
jest.mock("@/components/sitio/contact-form", () => ({ ContactForm: () => <form>contact-form</form> }));
jest.mock("@/components/sitio/faq-explorer", () => ({ FaqExplorer: () => <div>faq-explorer</div> }));
jest.mock("@/lib/plans/public-limits", () => ({ getPublicPlanLimits: jest.fn() }));

beforeEach(() => {
  (getTranslations as jest.Mock).mockImplementation(async () => {
    const t = (key: string) => key;
    t.rich = (key: string) => key;
    return t;
  });
});

describe("sitio público", () => {
  it("el layout envuelve con header y footer", () => {
    render(<SitioLayout>contenido</SitioLayout>);
    expect(screen.getByText("header")).toBeInTheDocument();
    expect(screen.getByText("contenido")).toBeInTheDocument();
    expect(screen.getByText("footer")).toBeInTheDocument();
  });

  it("la home muestra los planes solo si hay plan_limits", async () => {
    (getPublicPlanLimits as jest.Mock).mockResolvedValueOnce({ trial: {} });
    const { container, unmount } = render(await Home());
    expect(screen.getByText("home-plans")).toBeInTheDocument();
    expect(container.querySelector('script[type="application/ld+json"]')).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.querySelector('iframe[src*="youtube-nocookie.com/embed/Bpd916s3U0s"]')).toBeInTheDocument();
    // El form de contacto cierra la home (antes era /contacto).
    expect(container.querySelector("#contacto")).toContainElement(screen.getByText("contact-form"));
    unmount();

    (getPublicPlanLimits as jest.Mock).mockResolvedValueOnce(null);
    render(await Home());
    expect(screen.queryByText("home-plans")).not.toBeInTheDocument();
  });

  it("/planes muestra la tabla y da 404 sin plan_limits", async () => {
    (getPublicPlanLimits as jest.Mock).mockResolvedValueOnce({ trial: {} });
    const { unmount } = render(await PlanesPage());
    expect(screen.getByText("plans-table")).toBeInTheDocument();
    unmount();

    (getPublicPlanLimits as jest.Mock).mockResolvedValueOnce(null);
    await PlanesPage();
    expect(notFound).toHaveBeenCalled();
  });

  it.each([
    ["como-funciona", ComoFuncionaPage, "hero-dashboard"],
    ["beneficios", BeneficiosPage, "ctaTitle"],
    ["preguntas-frecuentes", PreguntasFrecuentesPage, "faq-explorer"],
  ])("renderiza /%s", async (_path, Page, marker) => {
    render(await Page());
    expect(screen.getByText(marker)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it.each([
    [homeMeta, "/"],
    [howMeta, "/como-funciona"],
    [plansMeta, "/planes"],
    [benefitsMeta, "/beneficios"],
    [faqMeta, "/preguntas-frecuentes"],
  ])("metadata con canonical %#", async (meta, canonical) => {
    const m = await meta();
    expect(m.title).toBeDefined();
    expect(m.alternates?.canonical).toBe(canonical);
    // Un openGraph propio pisa la imagen de app/opengraph-image.png.
    expect(m.openGraph).toBeUndefined();
  });

  it("/unirse/[id] manda a Play, abre la app o la web con el id, y no se indexa", async () => {
    render(await UnirsePage({ params: Promise.resolve({ id: "12" }) }));
    expect(screen.getByRole("link", { name: "play" })).toHaveAttribute(
      "href",
      "https://play.google.com/store/apps/details?id=com.agustincassani.PuntosClub"
    );
    expect(screen.getByRole("link", { name: "haveApp" })).toHaveAttribute("href", "puntosclub://unirse/12");
    expect(screen.getByRole("link", { name: "web" }).getAttribute("href")).toMatch(/\/scan-organization\?orgId=12$/);
    expect(await joinMeta()).toMatchObject({ title: "joinTitle", robots: { index: false } });
  });

  it("/unirse con un id que no es numero da 404", async () => {
    (notFound as unknown as jest.Mock).mockImplementationOnce(() => {
      throw new Error("NEXT_NOT_FOUND");
    });
    await expect(UnirsePage({ params: Promise.resolve({ id: "abc" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
