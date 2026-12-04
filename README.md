# 2D BEM Controlled Impedance & S-Parameter Field Solver (v3.1)

Full-stack Next.js 14 + C++/WebAssembly 2D Boundary Element Method (BEM) and sub-GHz filament transmission-line field solver.

## Deploy Online to a Shareable Link (Zero-Config)

This project runs out of the box on Vercel, Netlify, Render, StackBlitz, and CodeSandbox without requiring Emscripten installed on your cloud host (it uses the built-in TypeScript analytical field solver automatically when WASM binaries are absent, and upgrades to the C++ 2D BEM engine if `npm run build:wasm` is run).

### Option 1: Vercel (Fastest — ~45 seconds)
1. Extract this ZIP file so you have the `bem-transmission-line-solver` folder.
2. Run `npx vercel --prod` inside `bem-transmission-line-solver` (or push the folder to GitHub and import it at `vercel.com/new`).
3. Vercel automatically detects Next.js and gives you a live `https://*.vercel.app` link.

### Option 2: Netlify / StackBlitz / CodeSandbox
- **Netlify**: Push to GitHub and import at `app.netlify.com` (`netlify.toml` is already configured).
- **StackBlitz / CodeSandbox**: Drag and drop the extracted `bem-transmission-line-solver` folder to get an instant live preview link.

## Local Development & Tests

```bash
npm install
npm test
npm run dev
```

## Optional: Compiling the C++ WebAssembly Solver

Requires Emscripten SDK (`emsdk`) in `PATH` (automatically clones Eigen 3.4.0 headers if not installed):

```bash
npm run build:wasm
```
