#!/bin/sh
# One command for the safety net: frozen engine files + 206 golden replays, then the tx() coverage gate.
set -e
cd "$(dirname "$0")/.."
node tools/sim.mjs
node tools/tx-gate.mjs
