import { GeometryParams } from '../../geometry/GeometryGenerator';
import { GoalSeekOptimizer } from '../GoalSeekOptimizer';
import { runFrequencySweep } from '../frequencySweep';
import { runSensitivitySweep } from '../sensitivitySweep';
import { TouchstoneExporter } from '../TouchstoneExporter';
import { computeRoughnessFactor } from '../../wasm/solverApi';
import { fromMicrons, toMicrons } from '../../utils/units';

const diffParams: GeometryParams = {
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
};

describe('Solver, Units, Roughness & Exports', () => {
  test('unit conversions between um, mil, and mm round-trip accurately', () => {
    const um = 127; // exactly 5 mil
    expect(fromMicrons(um, 'mil')).toBeCloseTo(5.0, 5);
    expect(toMicrons(5.0, 'mil')).toBeCloseTo(127.0, 5);
    expect(fromMicrons(1000, 'mm')).toBeCloseTo(1.0, 5);
  });

  test('Cannonball-Huray and Hammerstad roughness factors exceed 1.0 when roughness > 0', () => {
    const kHam = computeRoughnessFactor(0.5e-6, 0.66e-6, 'hammerstad');
    const kHur = computeRoughnessFactor(3.2e-6, 0.66e-6, 'huray');
    expect(kHam).toBeGreaterThan(1.1);
    expect(kHur).toBeGreaterThan(1.2);
  });

  test('GoalSeekOptimizer converges on 85-ohm differential target', async () => {
    const res = await GoalSeekOptimizer.solveTraceWidth({
      baseParams: diffParams,
      targetImpedance: 85.0,
      targetFreqHz: 10e9,
      refFreqHz: 10e9,
      copperRoughnessMicrons: 0.3,
    });
    expect(res.converged).toBe(true);
    expect(Math.abs(res.achievedImpedance - 85.0)).toBeLessThan(0.15);
  });

  test('frequency sweep & Touchstone 4-port export produce valid .s4p output', async () => {
    const pts = await runFrequencySweep({
      params: diffParams,
      refFreqHz: 10e9,
      lineLengthMeters: 0.05,
      copperRoughnessMicrons: 0.3,
      fStartHz: 1e9,
      fStopHz: 20e9,
      numPoints: 5,
    });
    expect(pts.length).toBe(5);
    const ts = TouchstoneExporter.buildContent(pts, diffParams, 0.05, 50, '12-34');
    expect(ts.filename.endsWith('.s4p')).toBe(true);
    expect(ts.content).toContain('# GHZ S RI R 50.0');
  });

  test('sensitivity sweep produces monotonic impedance change across width tolerance', async () => {
    const sens = await runSensitivitySweep(diffParams, 'traceWidthBottom', 15, 10e9, 10e9, 0.3, 5);
    expect(sens.length).toBe(5);
    expect(sens[0].zTargetMetric).toBeGreaterThan(sens[4].zTargetMetric);
  });
});
