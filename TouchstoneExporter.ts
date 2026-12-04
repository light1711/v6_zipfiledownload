import { GeometryParams } from '../geometry/GeometryGenerator';
import { Complex } from '../wasm/solverApi';
import { SweepPoint } from './frequencySweep';

const fmtExp = (n: number): string =>
  Math.abs(n) < 1e-15 ? '0.00000000e+00' : n.toExponential(8);

export class TouchstoneExporter {
  static buildContent(
    points: SweepPoint[],
    params: GeometryParams,
    lineLengthMeters: number,
    portZ0 = 50,
    portOrder: '12-34' | '13-24' = '12-34'
  ): { filename: string; content: string } {
    const isDiff = points[0]?.raw.isDifferential ?? false;
    const lines: string[] = [
      `! Touchstone v1.0 ${isDiff ? '4-Port Differential' : '2-Port Single-Ended'} S-Parameter File`,
      `! Generated: ${new Date().toISOString()}`,
      `! Structure: ${params.structure} | W=${params.traceWidthBottom}um, S=${params.traceSpacing}um, T=${params.traceThickness}um, H=${params.substrateHeight}um`,
      `! Dielectric: Dk=${params.substrateEr}, Df=${params.substrateTanD} | Length=${(lineLengthMeters * 100).toFixed(2)} cm`,
      isDiff
        ? portOrder === '12-34'
          ? '! Port Mapping (12-34): Port 1 = Line 1 In, Port 2 = Line 2 In, Port 3 = Line 1 Out, Port 4 = Line 2 Out'
          : '! Port Mapping (13-24): Port 1 = Line 1 In, Port 2 = Line 1 Out, Port 3 = Line 2 In, Port 4 = Line 2 Out'
        : '! Port Mapping: Port 1 = In, Port 2 = Out',
      `# GHZ S RI R ${portZ0.toFixed(1)}`,
    ];

    for (const pt of points) {
      const fGhz = pt.freqGhz.toFixed(9);
      const r = pt.raw;

      if (!isDiff) {
        lines.push(
          `${fGhz} ${fmtExp(r.s11.re)} ${fmtExp(r.s11.im)}  ${fmtExp(r.s21.re)} ${fmtExp(r.s21.im)}  ` +
            `${fmtExp(r.s21.re)} ${fmtExp(r.s21.im)}  ${fmtExp(r.s11.re)} ${fmtExp(r.s11.im)}`
        );
      } else {
        const sSelf: Complex = {
          re: 0.5 * (r.scc11.re + r.sdd11.re),
          im: 0.5 * (r.scc11.im + r.sdd11.im),
        };
        const sNext: Complex = {
          re: 0.5 * (r.scc11.re - r.sdd11.re),
          im: 0.5 * (r.scc11.im - r.sdd11.im),
        };
        const sThru: Complex = {
          re: 0.5 * (r.scc21.re + r.sdd21.re),
          im: 0.5 * (r.scc21.im + r.sdd21.im),
        };
        const sFext: Complex = {
          re: 0.5 * (r.scc21.re - r.sdd21.re),
          im: 0.5 * (r.scc21.im - r.sdd21.im),
        };

        const M: Complex[][] =
          portOrder === '12-34'
            ? [
                [sSelf, sNext, sThru, sFext],
                [sNext, sSelf, sFext, sThru],
                [sThru, sFext, sSelf, sNext],
                [sFext, sThru, sNext, sSelf],
              ]
            : [
                [sSelf, sThru, sNext, sFext],
                [sThru, sSelf, sFext, sNext],
                [sNext, sFext, sSelf, sThru],
                [sFext, sNext, sThru, sSelf],
              ];

        for (let row = 0; row < 4; row++) {
          const prefix = row === 0 ? `${fGhz} ` : '            ';
          const rowStr = M[row].map((c) => `${fmtExp(c.re)} ${fmtExp(c.im)}`).join('  ');
          lines.push(prefix + rowStr);
        }
      }
    }

    const ext = isDiff ? 's4p' : 's2p';
    const filename = `${params.structure}_W${params.traceWidthBottom.toFixed(0)}um.${ext}`;
    return { filename, content: lines.join('\n') + '\n' };
  }

  static buildCsv(points: SweepPoint[]): string {
    const header =
      'Freq_GHz,Z0_Ohm,Zdiff_Ohm,Zodd_Ohm,Zeven_Ohm,S21_dB,S11_dB,SDD21_dB,SDD11_dB,TotalLoss_dB_cm,CondLoss_dB_cm,DielLoss_dB_cm';
    const rows = points.map((p) =>
      [
        p.freqGhz.toFixed(4),
        p.z0Single.toFixed(3),
        p.zDiff.toFixed(3),
        p.zOdd.toFixed(3),
        p.zEven.toFixed(3),
        p.s21Db.toFixed(3),
        p.s11Db.toFixed(3),
        p.sdd21Db.toFixed(3),
        p.sdd11Db.toFixed(3),
        p.lossDbPerCm.toFixed(4),
        p.alphaConductorDbPerCm.toFixed(4),
        p.alphaDielectricDbPerCm.toFixed(4),
      ].join(',')
    );
    return [header, ...rows].join('\n') + '\n';
  }

  static download(
    points: SweepPoint[],
    params: GeometryParams,
    lineLengthMeters: number,
    portZ0 = 50,
    portOrder: '12-34' | '13-24' = '12-34'
  ): void {
    const { filename, content } = this.buildContent(points, params, lineLengthMeters, portZ0, portOrder);
    const blob = new Blob([content], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
