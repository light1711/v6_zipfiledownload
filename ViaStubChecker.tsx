'use client';

import React, { useState } from 'react';

interface ViaStubCheckerProps {
  erEff: number;
}

export const ViaStubChecker: React.FC<ViaStubCheckerProps> = ({ erEff }) => {
  const [stubLengthMm, setStubLengthMm] = useState<number>(1.2);
  const [dataRateGbps, setDataRateGbps] = useState<number>(25.78);

  const cMmPerNs = 299.792458;
  const quarterWaveFreqGhz = cMmPerNs / (4 * Math.max(0.05, stubLengthMm) * Math.sqrt(Math.max(1.0, erEff)));
  const nyquistFreqGhz = dataRateGbps * 0.5;
  const marginRatio = quarterWaveFreqGhz / Math.max(0.1, nyquistFreqGhz);
  const pass = marginRatio >= 1.5;

  return (
    <div style={{ background: '#0f172a', borderRadius: 10, padding: 14, border: '1px solid #1e293b', color: '#e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 13, color: '#f8fafc' }}>Via Stub Resonance Check (Go / No-Go)</strong>
        <span
          style={{
            background: pass ? '#064e3b' : '#7f1d1d',
            color: pass ? '#6ee7b7' : '#fca5a5',
            padding: '2px 8px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          {pass ? 'PASS (No Backdrill Needed)' : 'FAIL (Backdrill Required)'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, fontSize: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, color: '#94a3b8' }}>
          <span>Via Stub Length (mm)</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            max="10"
            value={stubLengthMm}
            onChange={(e) => setStubLengthMm(parseFloat(e.target.value) || 0.5)}
            style={{ background: '#020617', color: '#f8fafc', border: '1px solid #334155', borderRadius: 6, padding: '5px 8px' }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, color: '#94a3b8' }}>
          <span>NRZ Bit Rate (Gbps)</span>
          <input
            type="number"
            step="1"
            min="1"
            max="112"
            value={dataRateGbps}
            onChange={(e) => setDataRateGbps(parseFloat(e.target.value) || 10)}
            style={{ background: '#020617', color: '#f8fafc', border: '1px solid #334155', borderRadius: 6, padding: '5px 8px' }}
          />
        </label>

        <div style={{ background: '#020617', borderRadius: 6, padding: '6px 10px', border: '1px solid #1e293b' }}>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>λ/4 Null vs Nyquist</div>
          <div style={{ fontWeight: 700, color: '#38bdf8', marginTop: 2 }}>
            {quarterWaveFreqGhz.toFixed(1)} GHz / {nyquistFreqGhz.toFixed(1)} GHz
          </div>
        </div>
      </div>
    </div>
  );
};
