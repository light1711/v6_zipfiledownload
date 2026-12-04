export interface SolverModule {
  ccall: (
    name: string,
    returnType: 'number' | 'string' | 'pointer' | null,
    argTypes: Array<'number' | 'string' | 'pointer'>,
    args: unknown[]
  ) => unknown;
  cwrap: (name: string, ret: string | null, argTypes: string[]) => (...args: unknown[]) => unknown;
  _malloc: (n: number) => number;
  _free: (p: number) => void;
  stringToUTF8: (str: string, ptr: number, maxBytes: number) => void;
  UTF8ToString: (ptr: number) => string;
  lengthBytesUTF8: (s: string) => number;
}

let promise: Promise<SolverModule> | null = null;
let wasmUnavailable = false;

export function isWasmAvailable(): boolean {
  return !wasmUnavailable;
}

export function loadSolver(): Promise<SolverModule> {
  if (wasmUnavailable) {
    return Promise.reject(new Error('WASM solver not compiled; using analytical fallback'));
  }
  if (promise) return promise;
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('loadSolver called on server'));
  }
  promise = (async () => {
    try {
      const factory = (await import(/* webpackIgnore: true */ '/solver.js')) as unknown as {
        default: (cfg?: object) => Promise<SolverModule>;
      };
      const mod = await factory.default({ locateFile: (f: string) => `/${f}` });
      return mod;
    } catch (err) {
      wasmUnavailable = true;
      promise = null;
      throw err;
    }
  })();
  return promise;
}
