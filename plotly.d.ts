declare module 'plotly.js-dist-min' {
  export interface PlotlyTrace {
    x: number[];
    y: number[];
    type?: 'scatter' | 'bar';
    mode?: 'lines' | 'markers' | 'lines+markers';
    name?: string;
    line?: {
      color?: string;
      width?: number;
      dash?: 'solid' | 'dot' | 'dash' | 'dashdot';
    };
  }

  export interface PlotlyLayout {
    title?: { text?: string; font?: { size?: number; color?: string } };
    paper_bgcolor?: string;
    plot_bgcolor?: string;
    font?: { color?: string; size?: number };
    margin?: { l?: number; r?: number; t?: number; b?: number };
    xaxis?: { title?: string | { text?: string }; gridcolor?: string };
    yaxis?: { title?: string | { text?: string }; gridcolor?: string };
    legend?: { orientation?: 'h' | 'v'; y?: number; x?: number };
    height?: number;
    autosize?: boolean;
  }

  export interface PlotlyConfig {
    displayModeBar?: boolean;
    responsive?: boolean;
  }

  interface PlotlyStatic {
    react: (
      root: HTMLElement,
      data: PlotlyTrace[],
      layout?: PlotlyLayout,
      config?: PlotlyConfig
    ) => Promise<HTMLElement>;
    purge: (root: HTMLElement) => void;
    Plots: {
      resize: (root: HTMLElement) => void;
    };
  }

  const Plotly: PlotlyStatic;
  export default Plotly;
}
