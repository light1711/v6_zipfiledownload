import React from 'react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '2D BEM Controlled Impedance & S-Parameter Field Solver',
  description: 'Browser-based 2D Boundary Element Method transmission-line impedance calculator and Touchstone S-parameter generator.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#020617', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
        {children}
      </body>
    </html>
  );
}
