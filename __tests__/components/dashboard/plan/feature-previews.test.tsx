import { renderToStaticMarkup } from 'react-dom/server';

import {
  BeneficiaryMapPreview,
  BrandColorPreview,
  CampaignsPreview,
} from '@/components/dashboard/plan/feature-previews';

describe('feature previews', () => {
  it('mapa: misma altura que el mapa real', () => {
    expect(renderToStaticMarkup(<BeneficiaryMapPreview />)).toContain('md:h-[520px]');
  });

  it('campañas y color de marca: sólo datos ficticios', () => {
    expect(renderToStaticMarkup(<CampaignsPreview />)).toContain('Doble puntos los martes');
    expect(renderToStaticMarkup(<BrandColorPreview />)).toContain('#E63946');
  });
});
