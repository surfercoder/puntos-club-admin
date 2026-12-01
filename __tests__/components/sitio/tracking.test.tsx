import { fireEvent, render } from "@testing-library/react";

import { Gtm } from "@/components/gtm";
import { selectPlan } from "@/components/sitio/select-plan";
import { TrackClicks } from "@/components/sitio/track-clicks";

const dataLayer = () => (window as unknown as { dataLayer: object[] }).dataLayer;

beforeEach(() => {
  (window as unknown as { dataLayer: object[] }).dataLayer = [];
});

describe("Gtm", () => {
  const original = process.env.NEXT_PUBLIC_GTM_ID;
  afterEach(() => {
    process.env.NEXT_PUBLIC_GTM_ID = original;
  });

  it("no carga sin ID", () => {
    delete process.env.NEXT_PUBLIC_GTM_ID;
    expect(Gtm()).toBeNull();
  });

  it("arma el snippet con el ID", () => {
    process.env.NEXT_PUBLIC_GTM_ID = "GTM-TEST";
    expect(Gtm()?.props.children).toContain("'GTM-TEST'");
  });
});

describe("TrackClicks", () => {
  const renderLinks = () =>
    render(
      <>
        <TrackClicks />
        <a href="mailto:hola@puntosclub.com.ar">mail</a>
        <a href="/owner/onboarding">
          <span>demo</span>
        </a>
        <a href="/planes">otro</a>
      </>
    );

  it("mail → clic_contacto", () => {
    const { getByText } = renderLinks();
    fireEvent.click(getByText("mail"));
    expect(dataLayer()).toEqual([{ event: "clic_contacto", canal: "mail" }]);
  });

  it("Solicitar demo (click en un hijo del link) → registro_iniciado trial desde home", () => {
    const { getByText } = renderLinks();
    fireEvent.click(getByText("demo"));
    expect(dataLayer()).toEqual([{ event: "registro_iniciado", plan: "trial", origen: "home" }]);
  });

  it("otros links y clicks fuera de links no mandan nada; se desuscribe al desmontar", () => {
    const { getByText, container, unmount } = renderLinks();
    fireEvent.click(getByText("otro"));
    fireEvent.click(container);
    unmount();
    fireEvent.click(document.body);
    expect(dataLayer()).toEqual([]);
  });
});

describe("selectPlan", () => {
  it("en /planes manda origen planes", () => {
    window.history.pushState({}, "", "/planes");
    selectPlan("advance", jest.fn());
    window.history.pushState({}, "", "/");
    expect(dataLayer()).toEqual([{ event: "registro_iniciado", plan: "advance", origen: "planes" }]);
  });
});
