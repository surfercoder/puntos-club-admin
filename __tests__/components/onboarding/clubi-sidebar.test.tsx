import React from 'react';
import { render, screen } from '@testing-library/react';

import { ClubiSidebar } from '@/components/onboarding/clubi-sidebar';

describe('ClubiSidebar', () => {
  it('greets and explains the current step', () => {
    render(<ClubiSidebar step="personalInfo" />);
    expect(screen.getByText('greeting')).toBeInTheDocument();
    expect(screen.getByText('messages.personalInfo')).toBeInTheDocument();
    expect(screen.getByText('safeTitle')).toBeInTheDocument();
  });

  it('adds a tip on the steps that have one', () => {
    render(<ClubiSidebar step="business" />);
    expect(screen.getByText('tipTitle')).toBeInTheDocument();
    expect(screen.getByText('tips.business')).toBeInTheDocument();
  });

  it('skips the tip on the final step', () => {
    render(<ClubiSidebar step="qr" />);
    expect(screen.queryByText('tipTitle')).not.toBeInTheDocument();
  });
});
