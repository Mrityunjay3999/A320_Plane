// Minimal stand-in for fbw-common/src/wasm/fadec_common/src/Fadec.h (which needs the MSFS SDK).
// Only what Tables1502_A32NX.hpp uses.
#pragma once
#include <cmath>
class Fadec {
 public:
  static double interpolate(double x, double x0, double x1, double y0, double y1) {
    if (x0 == x1 || x < x0) return y0;
    if (x > x1) return y1;
    return ((y0 * (x1 - x)) + (y1 * (x - x0))) / (x1 - x0);
  }
};
