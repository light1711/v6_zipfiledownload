'use client';

import React, { useState } from 'react';
import { GeneratedGeometry, GeometryParams, SvgPolygon } from '../geometry/GeometryGenerator';
import { formatLength, LengthUnit } from '../utils/units';

interface CrossSectionSvgProps {
  geometry: GeneratedGeometry;
  params: GeometryParams;
  unit: LengthUnit;
}

const ROLE_STYLES: Record<SvgPolygon['role'], { fill: string; stroke: string; opacity?: number }> = {
  ground: { fill: '#b45309', stroke: '#78350f' },
  coplanar_ground: { fill: '#b45309', stroke: '#78350f' },
  signal: { fill: '#f59e0b', stroke: '#92400e' },
  dielectric: { fill: '#10b981', stroke: '#047857', opacity: 0.28 },
  upper_dielectric: { fill: '#06b6d4', stroke: '#0e7490', opacity: 0.24 },
  soldermask: { fill: '#16a34a', stroke: '#15803d', opacity: 0.45 },
};

export const CrossSectionSvg: React.FC<CrossSectionSvgProps> = ({ geometry, params, unit }) => {
  const [showFieldLines, setShowFieldLines] = useState<boolean>(true);
  const { viewBox, svgPolygons, topWidthMicrons, isDifferential } = geometry;
  const flippedMinY = -(viewBox.minY + viewBox.height);

  const yBase = params.substrateHeight;
  const yTop = yBase + params.traceThickness;
  const sw = viewBox.width * 0.0022;
  const fontSize = Math.max(8, viewBox.width * 0.021);

  const traceCenters = isDifferential
    ? [
        -(params.traceSpacing / 2 + params.traceWidthBottom / 2),
        params.traceSpacing / 2 + params.traceWidthBottom / 2,
      ]
    : [0];

  return (
    <div style={{ background: '#0f172a', borderRadius: 10, padding: 14, border: '1px solid #1e293b' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12, color: '#94a3b8', flexWrap: 'wrap', gap: 8 }}>
        <span>2D Cross-Section Geometry &amp; Electrostatic Field View</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 11 }}>
            <input
              type="checkbox"
              checked={showFieldLines}
              onChange={(e) => setShowFieldLines(e.target.checked)}
            />
            Equipotential Contours
          </label>
          <span>
            W1 = <strong style={{ color: '#f8fafc' }}>{formatLength(params.traceWidthBottom, unit)}</strong> · W2 ={' '}
            <strong style={{ color: '#f8fafc' }}>{formatLength(topWidthMicrons, unit)}</strong>
            {isDifferential && (
              <>
                {' '}
                · S = <strong style={{ color: '#f8fafc' }}>{formatLength(params.traceSpacing, unit)}</strong>
              </>
            )}
          </span>
        </div>
      </div>

      <svg
        viewBox={`${viewBox.minX} ${flippedMinY} ${viewBox.width} ${viewBox.height}`}
        style={{ width: '100%', height: 250, display: 'block', background: '#020617', borderRadius: 6 }}
        preserveAspectRatio="xMidYMid meet"
      >
        <g transform="scale(1, -1)">
          {svgPolygons.map((poly, idx) => {
            const st = ROLE_STYLES[poly.role];
            const pts = poly.points.map((pt) => `${pt.x},${pt.y}`).join(' ');
            return (
              <polygon
                key={idx}
                points={pts}
                fill={st.fill}
                fillOpacity={st.opacity ?? 0.92}
                stroke={st.stroke}
                strokeWidth={sw}
              />
            );
          })}

          {showFieldLines &&
            traceCenters.map((cx, idx) =>
              [1.35, 1.85, 2.5].map((scale, ringIdx) => (
                <ellipse
                  key={`${idx}-${ringIdx}`}
                  cx={cx}
                  cy={yBase + params.traceThickness * 0.5}
                  rx={(params.traceWidthBottom * 0.65) * scale}
                  ry={Math.min(yBase * 0.88, params.traceThickness * 0.85 * scale)}
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity={0.38 - ringIdx * 0.1}
                  strokeDasharray={`${sw * 3} ${sw * 2}`}
                  strokeWidth={sw * 0.85}
                />
              ))
            )}

          {/* H1 height dimension guide */}
          <line
            x1={viewBox.minX + viewBox.width * 0.08}
            y1={0}
            x2={viewBox.minX + viewBox.width * 0.08}
            y2={yBase}
            stroke="#e2e8f0"
            strokeWidth={sw * 0.9}
          />
        </g>

        <text
          x={viewBox.minX + viewBox.width * 0.095}
          y={-(yBase * 0.45)}
          fill="#e2e8f0"
          fontSize={fontSize}
          fontFamily="monospace"
        >
          H1={formatLength(params.substrateHeight, unit)}
        </text>
        <text
          x={0}
          y={-(yTop + (params.smThickness > 0 ? params.smThickness : 0) + fontSize * 0.7)}
          fill="#fbbf24"
          fontSize={fontSize}
          textAnchor="middle"
          fontFamily="monospace"
        >
          W1={formatLength(params.traceWidthBottom, unit)} | T={formatLength(params.traceThickness, unit)}
        </text>
      </svg>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10, fontSize: 11, color: '#cbd5e1' }}>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, background: '#f59e0b', marginRight: 5 }} />Signal Trace (T = {formatLength(params.traceThickness, unit)})</span>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, background: '#b45309', marginRight: 5 }} />GND Reference</span>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, background: '#10b981', opacity: 0.6, marginRight: 5 }} />Core H1 = {formatLength(params.substrateHeight, unit)} (Dk {params.substrateEr})</span>
        {params.smThickness > 0 && !params.structure.includes('stripline') && (
          <span><i style={{ display: 'inline-block', width: 10, height: 10, background: '#16a34a', opacity: 0.7, marginRight: 5 }} />Solder Mask {formatLength(params.smThickness, unit)} (Dk {params.smEr})</span>
        )}
      </div>
    </div>
  );
};
