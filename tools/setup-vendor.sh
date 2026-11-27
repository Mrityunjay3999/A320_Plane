#!/usr/bin/env bash
# Fetch vendored sources at their pinned SHAs (sparse: only the paths we use).
set -euo pipefail
cd "$(dirname "$0")/.."
git submodule update --init --filter=blob:none --no-recommend-shallow vendor/aircraft || git submodule update --init vendor/aircraft
git -C vendor/aircraft sparse-checkout init --cone
git -C vendor/aircraft sparse-checkout set \
  fbw-common/src/wasm/systems fbw-a32nx/src/wasm/systems fbw-a32nx/src/wasm/fadec_a32nx \
  fbw-a32nx/src/systems/failures fbw-a32nx/src/systems/shared/src \
  fbw-a32nx/src/systems/systems-host/systems/FWC fbw-a32nx/src/systems/systems-host/systems/ECP \
  fbw-a32nx/src/systems/systems-host/systems/DmcSdPageLogic \
  fbw-a32nx/src/systems/instruments/src/EWD fbw-a32nx/src/systems/instruments/src/SD fbw-a32nx/src/behavior
