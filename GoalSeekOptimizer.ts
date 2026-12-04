import { GeometryParams } from '../geometry/GeometryGenerator';
import { evaluateSinglePoint } from './frequencySweep';

export interface GoalSeekOptions {
  baseParams: GeometryParams;
  targetImpedance: number;
  targetFreqHz: number;
  refFreqHz: number;
  copperRoughnessMicrons: number;
  toleranceOhms?: number;
  maxIterations?: number;
  snapStepMicrons?: number;
}

export interface GoalSeekResult {
  converged: boolean;
  optimalWidthMicrons: number;
  achievedImpedance: number;
  errorOhms: number;
  iterations: number;
  message: string;
}

export class GoalSeekOptimizer {
  static async solveTraceWidth(opts: GoalSeekOptions): Promise<GoalSeekResult> {
    const { baseParams, targetImpedance, targetFreqHz, refFreqHz, copperRoughnessMicrons } = opts;
    const tol = opts.toleranceOhms ?? 0.005;
    const maxIter = opts.maxIterations ?? 28;
    const snapStep = opts.snapStepMicrons ?? 0.1;

    const isDiff =
      baseParams.structure === 'diff_microstrip' ||
      baseParams.structure === 'diff_stripline' ||
      baseParams.structure === 'diff_cpwg';

    let wLow = Math.max(8, 2 * baseParams.traceThickness * baseParams.etchFactor + 4);
    let wHigh = Math.max(1500, baseParams.substrateHeight * 10);

    const evalErr = async (w: number): Promise<number> => {
      const out = await evaluateSinglePoint(
        { ...baseParams, traceWidthBottom: w },
        targetFreqHz,
        refFreqHz,
        0.01,
        copperRoughnessMicrons
      );
      const z = isDiff ? out.zDiff : out.z0Single;
      return z - targetImpedance;
    };

    let fLow = await evalErr(wLow);
    let fHigh = await evalErr(wHigh);

    if (fLow < 0) {
      return {
        converged: false,
        optimalWidthMicrons: wLow,
        achievedImpedance: targetImpedance + fLow,
        errorOhms: fLow,
        iterations: 1,
        message: `Impedance at minimum width (${wLow.toFixed(1)} µm) is already below ${targetImpedance} Ω.`,
      };
    }

    if (fHigh > 0) {
      return {
        converged: false,
        optimalWidthMicrons: wHigh,
        achievedImpedance: targetImpedance + fHigh,
        errorOhms: fHigh,
        iterations: 1,
        message: `Target ${targetImpedance} Ω is too low for this stackup within ${wHigh.toFixed(0)} µm width.`,
      };
    }

    let wCurr = wLow;
    let fCurr = fLow;

    for (let iter = 1; iter <= maxIter; iter++) {
      let wNext = wLow - (fLow * (wHigh - wLow)) / (fHigh - fLow);
      const margin = 0.05 * (wHigh - wLow);
      if (wNext <= wLow + margin || wNext >= wHigh - margin || !Number.isFinite(wNext)) {
        wNext = 0.5 * (wLow + wHigh);
      }

      wCurr = wNext;
      fCurr = await evalErr(wCurr);

      if (Math.abs(fCurr) <= tol || Math.abs(wHigh - wLow) <= 0.01) {
        const finalW = snapStep > 0 ? Math.round(wCurr / snapStep) * snapStep : wCurr;
        const finalErr = await evalErr(finalW);
        return {
          converged: true,
          optimalWidthMicrons: finalW,
          achievedImpedance: targetImpedance + finalErr,
          errorOhms: finalErr,
          iterations: iter,
          message: `Converged to ${finalW.toFixed(1)} µm (${(targetImpedance + finalErr).toFixed(2)} Ω) in ${iter} iterations.`,
        };
      }

      if (fCurr > 0) {
        wLow = wCurr;
        fLow = fCurr;
      } else {
        wHigh = wCurr;
        fHigh = fCurr;
      }
    }

    return {
      converged: false,
      optimalWidthMicrons: wCurr,
      achievedImpedance: targetImpedance + fCurr,
      errorOhms: fCurr,
      iterations: maxIter,
      message: 'Reached max iterations before tolerance threshold.',
    };
  }
}
