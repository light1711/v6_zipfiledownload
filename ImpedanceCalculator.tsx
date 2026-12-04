'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { GeometryGenerator, GeometryParams } from '../geometry/GeometryGenerator';
import { getMaterialById } from '../materials/materials';
import { runFrequencySweep, SweepPoint } from '../analysis/frequencySweep';
import { runSensitivitySweep, SensitivityPoint, SensitivityVariable } from '../analysis/sensitivitySweep';
import { GoalSeekOptimizer } from '../analysis/GoalSeekOptimizer';
import { TouchstoneExporter } from '../analysis/TouchstoneExporter';
import { RoughnessModel } from '../wasm/solverApi';
import { formatLength, LengthUnit } from '../utils/units';
import { ParameterForm } from './ParameterForm';
import { CrossSectionSvg } from './CrossSectionSvg';
import { ImpedanceCharts } from './ImpedanceCharts';
import { StackupDrawer } from './StackupDrawer';
import { ViaStubChecker } from './ViaStubChecker';

const INITIAL_PARAMS: GeometryParams = {
  structure: 'diff_microstrip',
  traceWidthBottom: 115,
  traceSpacing: 135,
  coplanarGap: 150,
  traceThickness: 35,
  etchFactor: 0.25,
  substrateHeight: 95,
  upperHeight: 95,
  substrateEr: 3.66,
  upperEr: 3.66,
  substrateTanD: 0.0037,
  smThickness: 20,
  smEr: 3.5,
  segmentsPerEdge: 16,
};

export const ImpedanceCalculator: React.FC = () => {
  const [params, setParams] = useState<GeometryParams>(INITIAL_PARAMS);
  const [unit, setUnit] = useState<LengthUnit>('um');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('rogers-4350b');
  const [refFreqHz, setRefFreqHz] = useState<number>(10e9);
  const [lineLengthCm, setLineLengthCm] = useState<number>(8.0);
  const [copperRoughnessUm, setCopperRoughnessUm] = useState<number>(0.3);
  const [roughnessModel, setRoughnessModel] = useState<RoughnessModel>('hammerstad');
  const [targetImpedance, setTargetImpedance] = useState<number>(85.0);
  const [goalSeekStatus, setGoalSeekStatus] = useState<string | null>(null);
  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [sweepPoints, setSweepPoints] = useState<SweepPoint[]>([]);
  const [sensitivityVar, setSensitivityVar] = useState<SensitivityVariable>('traceWidthBottom');
  const [sensitivityPoints, setSensitivityPoints] = useState<SensitivityPoint[]>([]);
  const [showRlgcPanel, setShowRlgcPanel] = useState<boolean>(false);

  const geometry = useMemo(() => GeometryGenerator.generate(params), [params]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pts = await runFrequencySweep({
        params,
        refFreqHz,
        lineLengthMeters: lineLengthCm / 100,
        copperRoughnessMicrons: copperRoughnessUm,
        roughnessModel,
        fStartHz: 100e6,
        fStopHz: 32e9,
        numPoints: 40,
      });
      if (!cancelled) setSweepPoints(pts);
    })();
    return () => {
      cancelled = true;
    };
  }, [params, refFreqHz, lineLengthCm, copperRoughnessUm, roughnessModel]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sPts = await runSensitivitySweep(
        params,
        sensitivityVar,
        15,
        10e9,
        refFreqHz,
        copperRoughnessUm,
        11
      );
      if (!cancelled) setSensitivityPoints(sPts);
    })();
    return () => {
      cancelled = true;
    };
  }, [params, sensitivityVar, refFreqHz, copperRoughnessUm]);

  const handleSelectMaterial = (id: string) => {
    setSelectedMaterialId(id);
    const mat = getMaterialById(id);
    if (mat) {
      setRefFreqHz(mat.refFreq ?? 1e9);
      setParams((prev) => ({
        ...prev,
        substrateEr: mat.dk,
        upperEr: mat.dk,
        substrateTanD: mat.tand,
      }));
    }
  };

  const handleStructureChange = (next: GeometryParams) => {
    if (next.structure !== params.structure) {
      const nextDiff = next.structure.startsWith('diff_');
      setTargetImpedance(nextDiff ? 85 : 50);
      setGoalSeekStatus(null);
    }
    setParams(next);
  };

  const handleRunGoalSeek = async () => {
    setIsSolving(true);
    try {
      const res = await GoalSeekOptimizer.solveTraceWidth({
        baseParams: params,
        targetImpedance,
        targetFreqHz: 10e9,
        refFreqHz,
        copperRoughnessMicrons: copperRoughnessUm,
      });
      setGoalSeekStatus(
        res.converged
          ? `Converged to ${formatLength(res.optimalWidthMicrons, unit)} (${res.achievedImpedance.toFixed(2)} Ω) in ${res.iterations} iterations.`
          : res.message
      );
      if (res.converged) {
        setParams((prev) => ({ ...prev, traceWidthBottom: res.optimalWidthMicrons }));
      }
    } finally {
      setIsSolving(false);
    }
  };

  const handleDownloadTouchstone = () => {
    if (sweepPoints.length === 0) return;
    TouchstoneExporter.download(sweepPoints, params, lineLengthCm / 100, 50, '12-34');
  };

  const handleDownloadCsv = () => {
    if (sweepPoints.length === 0) return;
    const csv = TouchstoneExporter.buildCsv(sweepPoints);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${params.structure}_sweep.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const nominalPoint =
    sweepPoints.find((p) => p.freqGhz >= 10) ?? sweepPoints[Math.floor(sweepPoints.length / 2)];
  const raw = nominalPoint?.raw;

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', padding: '20px 16px', color: '#f8fafc' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
            2D BEM Controlled Impedance &amp; S-Parameter Field Solver
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
            Boundary Element Method + Sub-GHz Filament Solver · Engine:{' '}
            <strong style={{ color: '#38bdf8' }}>
              {raw?.engineMode === 'wasm-bem'
                ? 'C++ WebAssembly 2D BEM'
                : 'JS Analytical Fallback (run npm run build:wasm for C++ BEM)'}
            </strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: '#0f172a', borderRadius: 8, border: '1px solid #1e293b', padding: 2 }}>
            {(['um', 'mil', 'mm'] as LengthUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                style={{
                  background: unit === u ? '#0284c7' : 'transparent',
                  color: unit === u ? '#fff' : '#94a3b8',
                  border: 'none',
                  borderRadius: 6,
                  padding: '5px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {u === 'um' ? 'µm' : u}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRlgcPanel((v) => !v)}
            style={{
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              borderRadius: 8,
              padding: '8px 12px',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {showRlgcPanel ? 'Hide RLGC Table' : 'SPICE RLGC Matrix'}
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            style={{
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              borderRadius: 8,
              padding: '8px 12px',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Export CSV
          </button>

          <button
            type="button"
            onClick={handleDownloadTouchstone}
            style={{
              background: '#10b981',
              color: '#022c22',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Export Touchstone (.{geometry.isDifferential ? 's4p' : 's2p'})
          </button>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, alignItems: 'start' }}>
        <ParameterForm
          params={params}
          unit={unit}
          selectedMaterialId={selectedMaterialId}
          lineLengthCm={lineLengthCm}
          copperRoughnessUm={copperRoughnessUm}
          roughnessModel={roughnessModel}
          targetImpedance={targetImpedance}
          goalSeekStatus={goalSeekStatus}
          isSolving={isSolving}
          onChangeParams={handleStructureChange}
          onSelectMaterial={handleSelectMaterial}
          onChangeLineLengthCm={setLineLengthCm}
          onChangeRoughnessUm={setCopperRoughnessUm}
          onChangeRoughnessModel={setRoughnessModel}
          onChangeTargetImpedance={setTargetImpedance}
          onRunGoalSeek={handleRunGoalSeek}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <MetricCard
              label={geometry.isDifferential ? 'Differential Zdiff (10 GHz)' : 'Characteristic Z0 (10 GHz)'}
              value={raw ? `${(geometry.isDifferential ? raw.zDiff : raw.z0Single).toFixed(2)} Ω` : '—'}
              sub={raw && geometry.isDifferential ? `Zodd ${raw.zOdd.toFixed(2)} Ω · Zeven ${raw.zEven.toFixed(2)} Ω` : 'Single-ended mode'}
              accent="#38bdf8"
            />
            <MetricCard
              label="Effective Dk (Er_eff)"
              value={raw ? raw.erEffOdd.toFixed(3) : '—'}
              sub={raw && geometry.isDifferential ? `Even mode: ${raw.erEffEven.toFixed(3)}` : 'Modal permittivity'}
              accent="#34d399"
            />
            <MetricCard
              label="Propagation Delay"
              value={raw ? `${raw.delayOddPsPerMm.toFixed(2)} ps/mm` : '—'}
              sub={raw ? `${(raw.delayOddPsPerMm * 25.4).toFixed(1)} ps/inch` : ''}
              accent="#a78bfa"
            />
            <MetricCard
              label="Insertion Loss @ 10 GHz"
              value={nominalPoint ? `${nominalPoint.lossDbPerCm.toFixed(3)} dB/cm` : '—'}
              sub={nominalPoint ? `Total (${lineLengthCm} cm): ${(geometry.isDifferential ? nominalPoint.sdd21Db : nominalPoint.s21Db).toFixed(2)} dB` : ''}
              accent="#f59e0b"
            />
          </div>

          {showRlgcPanel && raw && (
            <div style={{ background: '#0f172a', borderRadius: 10, padding: 14, border: '1px solid #334155', fontSize: 12 }}>
              <strong style={{ color: '#38bdf8' }}>Per-Unit-Length SPICE RLGC Extraction @ 10 GHz</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 8, fontFamily: 'monospace' }}>
                <div>R = {raw.rOhmPerM.toFixed(3)} Ω/m</div>
                <div>L = {(raw.lHPerM * 1e9).toFixed(2)} nH/m</div>
                <div>G = {(raw.gSPerM * 1e3).toFixed(3)} mS/m</div>
                <div>C = {(raw.cFPerM * 1e12).toFixed(2)} pF/m</div>
              </div>
            </div>
          )}

          <CrossSectionSvg geometry={geometry} params={params} unit={unit} />

          {sweepPoints.length > 0 && (
            <ImpedanceCharts
              points={sweepPoints}
              isDifferential={geometry.isDifferential}
              lineLengthCm={lineLengthCm}
              targetImpedance={targetImpedance}
              sensitivityPoints={sensitivityPoints}
              sensitivityVar={sensitivityVar}
              onChangeSensitivityVar={setSensitivityVar}
            />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 12 }}>
            <StackupDrawer
              onApplyStackup={({ h1Um, h2Um, dk, tand }) => {
                setParams((prev) => ({
                  ...prev,
                  substrateHeight: h1Um,
                  upperHeight: h2Um,
                  substrateEr: dk,
                  upperEr: dk,
                  substrateTanD: tand,
                }));
              }}
            />
            <ViaStubChecker erEff={raw?.erEffOdd ?? params.substrateEr} />
          </div>
        </div>
      </div>
    </div>
  );
};

const MetricCard: React.FC<{ label: string; value: string; sub: string; accent: string }> = ({
  label,
  value,
  sub,
  accent,
}) => (
  <div style={{ background: '#0f172a', borderRadius: 10, padding: '12px 14px', border: '1px solid #1e293b' }}>
    <div style={{ fontSize: 11, color: '#94a3b8' }}>{label}</div>
    <div style={{ fontSize: 21, fontWeight: 700, color: accent, margin: '4px 0' }}>{value}</div>
    <div style={{ fontSize: 11, color: '#64748b' }}>{sub}</div>
  </div>
);
