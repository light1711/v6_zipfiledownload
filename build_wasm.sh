#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/../public"
mkdir -p "${OUT_DIR}"

if ! command -v emcc >/dev/null 2>&1; then
  if [[ -n "${EMSDK:-}" ]]; then
    # shellcheck disable=SC1091
    source "${EMSDK}/emsdk_env.sh"
  else
    echo "[build_wasm] emcc not found. Install emsdk: https://emscripten.org/"
    exit 1
  fi
fi

if [[ -d "${SCRIPT_DIR}/eigen" ]]; then
  EIGEN_INCLUDE="${SCRIPT_DIR}/eigen"
elif [[ -n "${EIGEN_HOME:-}" ]]; then
  EIGEN_INCLUDE="${EIGEN_HOME}"
elif [[ -d "/usr/include/eigen3" ]]; then
  EIGEN_INCLUDE="/usr/include/eigen3"
else
  echo "[build_wasm] Vendoring Eigen 3.4.0..."
  git clone --depth=1 --branch 3.4.0 https://gitlab.com/libeigen/eigen.git "${SCRIPT_DIR}/eigen"
  EIGEN_INCLUDE="${SCRIPT_DIR}/eigen"
fi

SOURCES=(
  "${SCRIPT_DIR}/BEMEngine.cpp"
  "${SCRIPT_DIR}/solver.cpp"
  "${SCRIPT_DIR}/filament_solver.cpp"
  "${SCRIPT_DIR}/wasm_additions.cpp"
)

emcc "${SOURCES[@]}" \
  -I"${SCRIPT_DIR}" -I"${EIGEN_INCLUDE}" \
  -std=c++17 -O3 -flto \
  -s WASM=1 \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s EXPORT_NAME=createSolverModule \
  -s ENVIRONMENT=web,node \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s INITIAL_MEMORY=33554432 \
  -s FILESYSTEM=0 \
  -s 'EXPORTED_FUNCTIONS=["_solve_json","_filament_internal_inductance","_filament_dielectric_loss","_malloc","_free"]' \
  -s 'EXPORTED_RUNTIME_METHODS=["ccall","cwrap","UTF8ToString","stringToUTF8","lengthBytesUTF8"]' \
  -o "${OUT_DIR}/solver.js"

echo "[build_wasm] Output: ${OUT_DIR}/solver.js and ${OUT_DIR}/solver.wasm"
