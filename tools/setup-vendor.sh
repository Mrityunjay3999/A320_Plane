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
  fbw-a32nx/src/systems/instruments/src/EWD fbw-a32nx/src/systems/instruments/src/SD fbw-a32nx/src/behavior fbw-common/src/wasm/fadec_common
git submodule update --init --filter=blob:none vendor/fbw-docs || git submodule update --init vendor/fbw-docs
git -C vendor/fbw-docs sparse-checkout init --cone
git -C vendor/fbw-docs sparse-checkout set docs/pilots-corner/a32nx/a32nx-briefing/flight-deck docs/pilots-corner/a32nx/a32nx-briefing/ecam docs/aircraft/a32nx/a32nx-api
git -C vendor/aircraft sparse-checkout add fbw-a32nx/src/base/flybywire-aircraft-a320-neo/ModelBehaviorDefs
# Interior model XML is read for light logic only (no MSFS assets are used):
git -C vendor/aircraft show HEAD:fbw-a32nx/src/base/flybywire-aircraft-a320-neo/SimObjects/AirPlanes/FlyByWire_A320_NEO/model/A320_NEO_INTERIOR.xml > vendor/A320_NEO_INTERIOR.xml
python3 tools/xml-lights.py vendor/aircraft/fbw-a32nx/src/behavior/src data/fbw-xml-controls.json
mkdir -p vendor/interior-xml && mv vendor/A320_NEO_INTERIOR.xml vendor/interior-xml/ && python3 tools/xml-lights.py vendor/interior-xml data/fbw-xml-interior.json
