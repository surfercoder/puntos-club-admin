/**
 * Maquetas estáticas para PlanFeatureLocked. Todo es inventado: van
 * desenfocadas a una org que no tiene el plan, así que nunca leen la base.
 * Copian las medidas de la funcionalidad real para que la página no salte al
 * desbloquearla.
 */

// Zonas de calor del mapa ficticio: x, y (en %) y radio.
const HEAT_SPOTS = [
  [22, 30, 90], [35, 55, 130], [48, 40, 110], [62, 62, 150], [70, 28, 80],
  [80, 50, 100], [55, 78, 90], [28, 75, 70], [44, 18, 60],
] as const;

export function BeneficiaryMapPreview() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm">
      <div className="space-y-1">
        <div className="h-4 w-48 rounded bg-foreground/80" />
        <div className="h-3 w-72 rounded bg-muted-foreground/40" />
      </div>
      <div className="relative h-[360px] overflow-hidden rounded-lg border bg-[#eef1ec] md:h-[520px]">
        <svg className="absolute inset-0 size-full" preserveAspectRatio="none" viewBox="0 0 100 100">
          <path d="M0 35 L100 28 M0 68 L100 74 M30 0 L24 100 M66 0 L72 100 M0 100 L100 0" stroke="#fff" strokeWidth="1.6" fill="none" />
          <path d="M0 15 L100 12 M0 52 L100 50 M0 88 L100 90 M12 0 L10 100 M48 0 L46 100 M86 0 L88 100" stroke="#fff" strokeWidth="0.6" fill="none" />
          <path d="M-5 80 Q30 60 55 85 T105 70" stroke="#b9dcf3" strokeWidth="3" fill="none" />
        </svg>
        {HEAT_SPOTS.map(([x, y, size]) => (
          <span
            key={`${x}-${y}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,#E5352Bcc_0%,#FD7E1499_35%,#F8D44C66_60%,transparent_75%)]"
            style={{ left: `${x}%`, top: `${y}%`, width: size, height: size }}
          />
        ))}
      </div>
      <div className="h-2 rounded-full bg-[linear-gradient(90deg,#4BB562_0%,#F8D44C_45%,#FD7E14_75%,#E5352B_100%)]" />
    </div>
  );
}

const FAKE_CAMPAIGNS = [
  { name: 'Doble puntos los martes', tag: 'x2', color: 'bg-brand-violet' },
  { name: 'Happy hour 18 a 20 hs', tag: '+50%', color: 'bg-brand-pink' },
  { name: 'Bienvenida socios nuevos', tag: '+500', color: 'bg-brand-green' },
  { name: 'Fin de semana largo', tag: 'x3', color: 'bg-brand-orange' },
];

export function CampaignsPreview() {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 h-4 w-40 rounded bg-foreground/80" />
      <ul className="space-y-3">
        {FAKE_CAMPAIGNS.map((c) => (
          <li key={c.name} className="flex items-center gap-3 rounded-lg border p-3">
            <span className={`grid size-10 place-items-center rounded-lg text-sm font-bold text-white ${c.color}`}>
              {c.tag}
            </span>
            <div className="flex-1">
              <p className="text-sm font-medium">{c.name}</p>
              <p className="text-xs text-muted-foreground">Todas las sucursales · Activa</p>
            </div>
            <span className="rounded-full bg-brand-green/15 px-2 py-0.5 text-xs text-brand-green">Activa</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const FAKE_SWATCHES = ['#E63946', '#1D3557', '#F4A261', '#2A9D8F', '#8338EC'];

export function BrandColorPreview() {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="h-4 w-44 rounded bg-foreground/80" />
      <div className="mt-2 h-3 w-64 rounded bg-muted-foreground/40" />
      <div className="mt-4 flex gap-2">
        {FAKE_SWATCHES.map((color, i) => (
          <span
            key={color}
            className={`size-9 rounded-full ${i === 0 ? 'ring-2 ring-offset-2 ring-foreground' : ''}`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
      <div className="mt-4 h-40 rounded-lg bg-[linear-gradient(135deg,#E63946_0%,#F4A261_100%)]" />
    </div>
  );
}
