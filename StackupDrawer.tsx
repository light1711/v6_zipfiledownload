'use client';

import React, { useMemo, useState } from 'react';
import { buildStackup } from '../materials/StackupBuilder';

interface StackupDrawerProps {
  onApplyStackup: (cfg: { h1Um: number; h2Um: number; dk: number; tand: number; name: string }) => void;
}

const PRESETS = [
  {
    id: '4l-fr4',
    name: '4-Layer Standard FR-4 (1.6 mm)',
    h1Um: 180,
    h2Um: 1000,
    specs: [
      { thickness_mm: 0.035 },
      { materialId: 'fr4-generic-prepreg', thickness_mm: 0.18 },
      { thickness_mm: 0.035 },
      { materialId: 'fr4-generic-core', thickness_mm: 1.06 },
      { thickness_mm: 0.035 },
      { materialId: 'fr4-generic-prepreg', thickness_mm: 0.18 },
      { thickness_mm: 0.035 },
    ],
  },
  {
    id: '6l-rogers-hybrid',
    name: '6-Layer Rogers RO4350B / FR-4 Hybrid',
    h1Um: 130,
    h2Um: 130,
    specs: [
      { thickness_mm: 0.035 },
      { materialId: 'rogers-4350b', thickness_mm: 0.13 },
      { thickness_mm: 0.035 },
      { materialId: 'fr4-isola-370hr', thickness_mm: 0.5 },
      { thickness_mm: 0.035 },
      { materialId: 'rogers-4350b', thickness_mm: 0.13 },
      { thickness_mm: 0.035 },
    ],
  },
  {
    id: '8l-megtron6',
    name: '8-Layer High-Speed Panasonic Megtron 6',
    h1Um: 100,
    h2Um: 110,
    specs: [
      { thickness_mm: 0.0175 },
      { materialId: 'panasonic-m6', thickness_mm: 0.1 },
      { thickness_mm: 0.0175 },
      { materialId: 'panasonic-m6', thickness_mm: 0.11 },
      { thickness_mm: 0.0175 },
      { materialId: 'panasonic-m6', thickness_mm: 0.25 },
      { thickness_mm: 0.0175 },
    ],
  },
];

export const StackupDrawer: React.FC<StackupDrawerProps> = ({ onApplyStackup }) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESETS[1].id);
  const preset = PRESETS.find((p) => p.id === selectedPresetId) ?? PRESETS[0];

  const stackup = useMemo(
    () => buildStackup(preset.specs, { includeMask: true, maskThickness_mm: 0.02 }),
    [preset]
  );

  return (
    <div style={{ background: '#0f172a', borderRadius: 10, padding: 14, border: '1px solid #1e293b', color: '#e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 13, color: '#f8fafc' }}>Multi-Layer PCB Stackup Builder</strong>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            Total Board Thickness: {stackup.totalThickness_mm.toFixed(2)} mm · Effective Dk:{' '}
            {stackup.effectiveDk.toFixed(3)} · Effective Df: {stackup.effectiveTanD.toFixed(4)}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <select
            value={selectedPresetId}
            onChange={(e) => setSelectedPresetId(e.target.value)}
            style={{
              background: '#020617',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 12,
            }}
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onApplyStackup({
                h1Um: preset.h1Um,
                h2Um: preset.h2Um,
                dk: Number(stackup.effectiveDk.toFixed(3)),
                tand: Number(stackup.effectiveTanD.toFixed(4)),
                name: preset.name,
              })
            }
            style={{
              background: '#0284c7',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Apply to Solver
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
        {stackup.layers.map((layer) => (
          <div
            key={layer.id}
            style={{
              minWidth: 118,
              background: layer.isCopper ? '#451a03' : '#022c22',
              border: `1px solid ${layer.isCopper ? '#b45309' : '#047857'}`,
              borderRadius: 6,
              padding: '6px 8px',
              fontSize: 11,
            }}
          >
            <div style={{ fontWeight: 600, color: '#f8fafc' }}>{layer.label}</div>
            <div style={{ color: '#94a3b8' }}>
              {(layer.thickness_mm * 1000).toFixed(0)} µm {!layer.isCopper && `· Dk ${layer.dk}`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
