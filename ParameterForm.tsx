'use client';

import React from 'react';
import { GeometryParams, TransmissionLineType } from '../geometry/GeometryGenerator';
import { getDielectricMaterials } from '../materials/materials';
import { RoughnessModel } from '../wasm/solverApi';
import { fromMicrons, LengthUnit, toMicrons, unitLabel } from '../utils/units';

interface ParameterFormProps {
  params: GeometryParams;
  unit: LengthUnit;
  selectedMaterialId: string;
  lineLengthCm: number;
  copperRoughnessUm: number;
  roughnessModel: RoughnessModel;
  targetImpedance: number;
  goalSeekStatus: string | null;
  isSolving: boolean;
  onChangeParams: (next: GeometryParams) => void;
  onSelectMaterial: (id: string) => void;
  onChangeLineLengthCm: (cm: number) => void;
  onChangeRoughnessUm: (um: number) => void;
  onChangeRoughnessModel: (m: RoughnessModel) => void;
  onChangeTargetImpedance: (z: number) => void;
  onRunGoalSeek: () => void;
}

const STRUCTURES: Array<{ value: TransmissionLineType; label: string }> = [
  { value: 'diff_microstrip', label: 'Edge-Coupled Differential Microstrip' },
  { value: 'microstrip', label: 'Surface / Coated Microstrip (Single-Ended)' },
  { value: 'diff_stripline', label: 'Edge-Coupled Differential Stripline' },
  { value: 'stripline', label: 'Offset / Symmetric Stripline (Single-Ended)' },
  { value: 'diff_cpwg', label: 'Differential Coplanar Waveguide w/ Ground (CPWG)' },
  { value: 'cpwg', label: 'Coplanar Waveguide w/ Ground (CPWG)' },
];

export const ParameterForm: React.FC<ParameterFormProps> = ({
  params,
  unit,
  selectedMaterialId,
  lineLengthCm,
  copperRoughnessUm,
  roughnessModel,
  targetImpedance,
  goalSeekStatus,
  isSolving,
  onChangeParams,
  onSelectMaterial,
  onChangeLineLengthCm,
  onChangeRoughnessUm,
  onChangeRoughnessModel,
  onChangeTargetImpedance,
  onRunGoalSeek,
}) => {
  const materials = getDielectricMaterials();
  const isDiff = params.structure.startsWith('diff_');
  const isStripline = params.structure.includes('stripline');
  const isCpwg = params.structure.includes('cpwg');
  const uStr = unitLabel(unit);

  const dispLen = (um: number) => Number(fromMicrons(um, unit).toFixed(unit === 'um' ? 2 : 3));
  const updateLen = (key: keyof GeometryParams, displayVal: number) => {
    if (!Number.isFinite(displayVal)) return;
    onChangeParams({ ...params, [key]: toMicrons(displayVal, unit) });
  };
  const updateRaw = (key: keyof GeometryParams, val: number) => {
    if (!Number.isFinite(val)) return;
    onChangeParams({ ...params, [key]: val });
  };

  const stepLen = unit === 'um' ? 1 : unit === 'mil' ? 0.1 : 0.005;

  return (
    <div style={{ background: '#0f172a', borderRadius: 10, padding: 16, border: '1px solid #1e293b', color: '#e2e8f0' }}>
      <h3 style={{ margin: '0 0 12px', fontSize: 15, color: '#f8fafc' }}>Stackup &amp; Trace Parameters</h3>

      <label style={labelStyle}>
        <span>Transmission Line Structure</span>
        <select
          value={params.structure}
          onChange={(e) => onChangeParams({ ...params, structure: e.target.value as TransmissionLineType })}
          style={inputStyle}
        >
          {STRUCTURES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </label>

      <label style={labelStyle}>
        <span>Laminate Material Preset</span>
        <select
          value={selectedMaterialId}
          onChange={(e) => onSelectMaterial(e.target.value)}
          style={inputStyle}
        >
          {materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} (Dk {m.dk}, Df {m.tand})
            </option>
          ))}
        </select>
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label style={labelStyle}>
          <span>Bottom Width W1 ({uStr})</span>
          <input
            type="number"
            step={stepLen}
            value={dispLen(params.traceWidthBottom)}
            onChange={(e) => updateLen('traceWidthBottom', parseFloat(e.target.value))}
            style={inputStyle}
          />
        </label>

        {isDiff ? (
          <label style={labelStyle}>
            <span>Pair Spacing S ({uStr})</span>
            <input
              type="number"
              step={stepLen}
              value={dispLen(params.traceSpacing)}
              onChange={(e) => updateLen('traceSpacing', parseFloat(e.target.value))}
              style={inputStyle}
            />
          </label>
        ) : (
          <label style={labelStyle}>
            <span>Etch Factor (W1-W2)/2T</span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={params.etchFactor}
              onChange={(e) => updateRaw('etchFactor', parseFloat(e.target.value))}
              style={inputStyle}
            />
          </label>
        )}

        <label style={labelStyle}>
          <span>Dielectric H1 ({uStr})</span>
          <input
            type="number"
            step={stepLen}
            value={dispLen(params.substrateHeight)}
            onChange={(e) => updateLen('substrateHeight', parseFloat(e.target.value))}
            style={inputStyle}
          />
        </label>

        {isStripline ? (
          <label style={labelStyle}>
            <span>Upper Prepreg H2 ({uStr})</span>
            <input
              type="number"
              step={stepLen}
              value={dispLen(params.upperHeight)}
              onChange={(e) => updateLen('upperHeight', parseFloat(e.target.value))}
              style={inputStyle}
            />
          </label>
        ) : (
          <label style={labelStyle}>
            <span>Copper Thick T ({uStr})</span>
            <input
              type="number"
              step={stepLen}
              value={dispLen(params.traceThickness)}
              onChange={(e) => updateLen('traceThickness', parseFloat(e.target.value))}
              style={inputStyle}
            />
          </label>
        )}

        <label style={labelStyle}>
          <span>Substrate Dk (Er)</span>
          <input
            type="number"
            step="0.05"
            min="1.5"
            max="15"
            value={params.substrateEr}
            onChange={(e) => updateRaw('substrateEr', parseFloat(e.target.value))}
            style={inputStyle}
          />
        </label>

        <label style={labelStyle}>
          <span>Loss Tangent (Df)</span>
          <input
            type="number"
            step="0.0005"
            min="0"
            max="0.1"
            value={params.substrateTanD}
            onChange={(e) => updateRaw('substrateTanD', parseFloat(e.target.value))}
            style={inputStyle}
          />
        </label>

        {!isStripline && (
          <>
            <label style={labelStyle}>
              <span>Solder Mask ({uStr})</span>
              <input
                type="number"
                step={stepLen}
                value={dispLen(params.smThickness)}
                onChange={(e) => updateLen('smThickness', parseFloat(e.target.value))}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>Mask Dk (Er)</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="6"
                value={params.smEr}
                onChange={(e) => updateRaw('smEr', parseFloat(e.target.value))}
                style={inputStyle}
              />
            </label>
          </>
        )}

        {isCpwg && (
          <label style={labelStyle}>
            <span>CPW GND Gap G ({uStr})</span>
            <input
              type="number"
              step={stepLen}
              value={dispLen(params.coplanarGap)}
              onChange={(e) => updateLen('coplanarGap', parseFloat(e.target.value))}
              style={inputStyle}
            />
          </label>
        )}

        <label style={labelStyle}>
          <span>Channel Length (cm)</span>
          <input
            type="number"
            step="0.5"
            min="0.1"
            max="200"
            value={lineLengthCm}
            onChange={(e) => onChangeLineLengthCm(parseFloat(e.target.value) || 5)}
            style={inputStyle}
          />
        </label>

        <label style={labelStyle}>
          <span>Roughness Model</span>
          <select
            value={roughnessModel}
            onChange={(e) => onChangeRoughnessModel(e.target.value as RoughnessModel)}
            style={inputStyle}
          >
            <option value="hammerstad">Hammerstad (Rq)</option>
            <option value="huray">Cannonball-Huray (Rz)</option>
          </select>
        </label>

        <label style={labelStyle}>
          <span>{roughnessModel === 'huray' ? 'Foil Rz (µm)' : 'Foil Rq (µm)'}</span>
          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            value={copperRoughnessUm}
            onChange={(e) => onChangeRoughnessUm(parseFloat(e.target.value) || 0)}
            style={inputStyle}
          />
        </label>
      </div>

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #1e293b' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: '#38bdf8', marginBottom: 6 }}>
          Goal Seek Trace Width (Solve W for Target {isDiff ? 'Zdiff' : 'Z0'})
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="number"
            step="1"
            min="10"
            max="200"
            value={targetImpedance}
            onChange={(e) => onChangeTargetImpedance(parseFloat(e.target.value) || (isDiff ? 85 : 50))}
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            type="button"
            onClick={onRunGoalSeek}
            disabled={isSolving}
            style={{
              background: '#0284c7',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '0 14px',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {isSolving ? 'Solving...' : 'Solve W'}
          </button>
        </div>
        {goalSeekStatus && (
          <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>{goalSeekStatus}</div>
        )}
      </div>
    </div>
  );
};

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 11,
  color: '#94a3b8',
  marginBottom: 8,
};

const inputStyle: React.CSSProperties = {
  background: '#020617',
  color: '#f8fafc',
  border: '1px solid #334155',
  borderRadius: 6,
  padding: '6px 8px',
  fontSize: 13,
};
