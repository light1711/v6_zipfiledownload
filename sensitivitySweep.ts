import { GeometryParams } from '../geometry/GeometryGenerator';
import { evaluateSinglePoint } from './frequencySweep';

export type SensitivityVariable = 'traceWidthBottom' | 'substrateHeight' | 'traceSpacing' | 'substrateEr';

export interface SensitivityPoint {
  deltaPercent: number;
  parameterValue: number;
  zTargetMetric: number;
  zOdd: number;
  zEven: number;
}

export async function runSensitivitySweep(
  baseParams: GeometryParams,
  variable: SensitivityVariable,
  tolerancePercent = 15,
  freqHz = 10e9,
  refFreqHz = 10e9,
  copperRoughnessMicrons = 0.3,
  steps = 11
): Promise<SensitivityPoint[]> {
  const n = Math.max(3, steps);
  const baseVal = baseParams[variable];
  const results: SensitivityPoint[] = [];

  for (let i = 0; i < n; i++) {
    const frac = -1 + (2 * i) / (n - 1);
    const deltaPercent = frac * tolerancePercent;
    const val = Math.max(1.05, baseVal * (1 + deltaPercent / 100));
    const nextParams: GeometryParams = { ...baseParams, [variable]: val };
    const out = await evaluateSinglePoint(nextParams, freqHz, refFreqHz, 0.01, copperRoughnessMicrons);

    results.push({
      deltaPercent,
      parameterValue: val,
      zTargetMetric: out.isDifferential ? out.zDiff : out.z0Single,
      zOdd: out.zOdd,
      zEven: out.zEven,
    });
  }
  return results;
}
