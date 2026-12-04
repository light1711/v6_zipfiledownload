'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { PlotlyConfig, PlotlyLayout, PlotlyTrace } from 'plotly.js-dist-min';
import { SweepPoint } from '../analysis/frequencySweep';
import { SensitivityPoint, SensitivityVariable } from '../analysis/sensitivitySweep';

interface PlotlyChartProps {
  data: PlotlyTrace[];
  layout: PlotlyLayout;
  config?: PlotlyConfig;
}

const PlotlyChart: React.FC<PlotlyChartProps> = ({ data, layout, config }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    let observer: ResizeObserver | null = null;
    let plotlyRef: { purge: (el: HTMLElement) => void } | null = null;
    const el = containerRef.current;
    if (!el) return;

    (async () => {
      const Plotly = (await import('plotly.js-dist-min')).default;
      plotlyRef = Plotly;
      if (!active || !containerRef.current) return;
      await Plotly.react(containerRef.current, data, layout, {
        displayModeBar: false,
        responsive: true,
        ...config,
      });
      if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
        observer = new ResizeObserver(() => {
          if (containerRef.current) {
            Plotly.Plots.resize(containerRef.current);
          }
        });
        observer.observe(containerRef.current);
      }
    })();

    return () => {
      active = false;
      observer?.disconnect();
      if (plotlyRef && el) {
        plotlyRef.purge(el);
      }
    };
  }, [data, layout, config]);

  return <div ref={containerRef} style={{ width: '100%', minHeight: 280 }} />;
};

interface ImpedanceChartsProps {
  points: SweepPoint[];
  isDifferential: boolean;
  lineLengthCm: number;
  targetImpedance: number;
  sensitivityPoints: SensitivityPoint[];
  sensitivityVar: SensitivityVariable;
  onChangeSensitivityVar: (v: SensitivityVariable) => void;
}

export const ImpedanceCharts: React.FC<ImpedanceChartsProps> = ({
  points,
  isDifferential,
  lineLengthCm,
  targetImpedance,
  sensitivityPoints,
  sensitivityVar,
  onChangeSensitivityVar,
}) => {
  const [activeTab, setActiveTab] = useState<'sparam' | 'all-losses' | 'sensitivity'>('sparam');
  const freqs = points.map((p) => p.freqGhz);

  const zTraces: PlotlyTrace[] = isDifferential
    ? [
        {
          x: freqs,
          y: points.map((p) => p.zDiff),
          type: 'scatter',
          mode: 'lines',
          name: 'Zdiff (Ω)',
          line: { color: '#38bdf8', width: 2.5 },
        },
        {
          x: freqs,
          y: points.map((p) => p.zEven),
          type: 'scatter',
          mode: 'lines',
          name: 'Zeven (Ω)',
          line: { color: '#a78bfa', width: 1.8, dash: 'dot' },
        },
        {
          x: freqs,
          y: points.map((p) => p.zOdd),
          type: 'scatter',
          mode: 'lines',
          name: 'Zodd (Ω)',
          line: { color: '#34d399', width: 1.8, dash: 'dash' },
        },
      ]
    : [
        {
          x: freqs,
          y: points.map((p) => p.z0Single),
          type: 'scatter',
          mode: 'lines',
          name: 'Z0 (Ω)',
          line: { color: '#38bdf8', width: 2.5 },
        },
      ];

  const sparamTraces: PlotlyTrace[] = [
    {
      x: freqs,
      y: points.map((p) => (isDifferential ? p.sdd21Db : p.s21Db)),
      type: 'scatter',
      mode: 'lines',
      name: isDifferential ? `SDD21 (${lineLengthCm} cm) [dB]` : `S21 (${lineLengthCm} cm) [dB]`,
      line: { color: '#f59e0b', width: 2.5 },
    },
    {
      x: freqs,
      y: points.map((p) => (isDifferential ? p.sdd11Db : p.s11Db)),
      type: 'scatter',
      mode: 'lines',
      name: isDifferential ? 'SDD11 Return Loss [dB]' : 'S11 Return Loss [dB]',
      line: { color: '#f43f5e', width: 1.6, dash: 'dot' },
    },
    ...(isDifferential
      ? [
          {
            x: freqs,
            y: points.map((p) => p.scc21Db),
            type: 'scatter' as const,
            mode: 'lines' as const,
            name: 'SCC21 Common [dB]',
            line: { color: '#818cf8', width: 1.5, dash: 'dash' as const },
          },
        ]
      : []),
  ];

  const allLossTraces: PlotlyTrace[] = [
    {
      x: freqs,
      y: points.map((p) => p.lossDbPerCm),
      type: 'scatter',
      mode: 'lines',
      name: 'Total Attenuation (dB/cm)',
      line: { color: '#f59e0b', width: 2.5 },
    },
    {
      x: freqs,
      y: points.map((p) => p.alphaConductorDbPerCm),
      type: 'scatter',
      mode: 'lines',
      name: 'Conductor w/ Roughness (dB/cm)',
      line: { color: '#38bdf8', width: 2 },
    },
    {
      x: freqs,
      y: points.map((p) => p.alphaConductorSmoothDbPerCm),
      type: 'scatter',
      mode: 'lines',
      name: 'Smooth Conductor (dB/cm)',
      line: { color: '#94a3b8', width: 1.6, dash: 'dot' },
    },
    {
      x: freqs,
      y: points.map((p) => p.alphaDielectricDbPerCm),
      type: 'scatter',
      mode: 'lines',
      name: 'Dielectric Loss (dB/cm)',
      line: { color: '#34d399', width: 2, dash: 'dash' },
    },
  ];

  const sensX = sensitivityPoints.map((s) => s.deltaPercent);
  const sensTraces: PlotlyTrace[] = [
    {
      x: sensX,
      y: sensitivityPoints.map((s) => s.zTargetMetric),
      type: 'scatter',
      mode: 'lines+markers',
      name: isDifferential ? 'Zdiff (Ω)' : 'Z0 (Ω)',
      line: { color: '#38bdf8', width: 2.5 },
    },
    {
      x: sensX,
      y: sensX.map(() => targetImpedance * 1.1),
      type: 'scatter',
      mode: 'lines',
      name: '+10% Fab Limit',
      line: { color: '#f43f5e', width: 1.3, dash: 'dot' },
    },
    {
      x: sensX,
      y: sensX.map(() => targetImpedance * 0.9),
      type: 'scatter',
      mode: 'lines',
      name: '-10% Fab Limit',
      line: { color: '#f43f5e', width: 1.3, dash: 'dot' },
    },
  ];

  const commonLayout: PlotlyLayout = {
    paper_bgcolor: '#0f172a',
    plot_bgcolor: '#020617',
    font: { color: '#cbd5e1', size: 11 },
    margin: { l: 52, r: 18, t: 38, b: 42 },
    xaxis: { title: 'Frequency (GHz)', gridcolor: '#1e293b' },
    legend: { orientation: 'h', y: 1.18 },
    height: 280,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {(
            [
              ['sparam', 'S-Parameters (S11 / S21)'],
              ['all-losses', 'All-Losses Breakdown'],
              ['sensitivity', 'Tolerance Sensitivity'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              style={{
                background: activeTab === id ? '#0284c7' : '#0f172a',
                color: activeTab === id ? '#fff' : '#94a3b8',
                border: '1px solid #1e293b',
                borderRadius: 6,
                padding: '6px 12px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'sensitivity' && (
          <select
            value={sensitivityVar}
            onChange={(e) => onChangeSensitivityVar(e.target.value as SensitivityVariable)}
            style={{
              background: '#0f172a',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: 6,
              padding: '5px 10px',
              fontSize: 12,
            }}
          >
            <option value="traceWidthBottom">Sweep Trace Width W1 (±15%)</option>
            <option value="substrateHeight">Sweep Dielectric H1 (±15%)</option>
            <option value="traceSpacing">Sweep Pair Spacing S (±15%)</option>
            <option value="substrateEr">Sweep Substrate Dk (±15%)</option>
          </select>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={{ background: '#0f172a', borderRadius: 10, padding: 8, border: '1px solid #1e293b' }}>
          <PlotlyChart
            data={zTraces}
            layout={{
              ...commonLayout,
              title: { text: 'Impedance vs. Frequency', font: { size: 13 } },
              yaxis: { title: 'Impedance (Ω)', gridcolor: '#1e293b' },
            }}
          />
        </div>

        <div style={{ background: '#0f172a', borderRadius: 10, padding: 8, border: '1px solid #1e293b' }}>
          {activeTab === 'sparam' && (
            <PlotlyChart
              data={sparamTraces}
              layout={{
                ...commonLayout,
                title: { text: 'Insertion & Return Loss (S-Parameters)', font: { size: 13 } },
                yaxis: { title: 'Magnitude (dB)', gridcolor: '#1e293b' },
              }}
            />
          )}

          {activeTab === 'all-losses' && (
            <PlotlyChart
              data={allLossTraces}
              layout={{
                ...commonLayout,
                title: { text: 'All-Losses Breakdown (Conductor vs. Dielectric)', font: { size: 13 } },
                yaxis: { title: 'Attenuation (dB/cm)', gridcolor: '#1e293b' },
              }}
            />
          )}

          {activeTab === 'sensitivity' && (
            <PlotlyChart
              data={sensTraces}
              layout={{
                ...commonLayout,
                title: { text: 'Manufacturing Tolerance Sensitivity @ 10 GHz', font: { size: 13 } },
                xaxis: { title: 'Parameter Variation (%)', gridcolor: '#1e293b' },
                yaxis: { title: 'Impedance (Ω)', gridcolor: '#1e293b' },
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
