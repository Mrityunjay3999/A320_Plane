// Prints FBW FADEC function values (from FBW's own headers) for the parity test.
#include <cstdio>
#include "Polynomials_A32NX.hpp"
#include "Tables1502_A32NX.hpp"
int main() {
  const double idleN2 = 68.2, idleN1 = 19.6, idleFF = 300, idleEGT = 375, amb = 15;
  for (double n2 = 0; n2 <= 70; n2 += 0.5) {
    std::printf("startN2 %.6f %.12g\n", n2, Polynomial_A32NX::startN2(n2, 0, idleN2));
    std::printf("startN1 %.6f %.12g\n", n2, Polynomial_A32NX::startN1(n2, idleN2, idleN1));
    std::printf("startFF %.6f %.12g\n", n2, Polynomial_A32NX::startFF(n2, idleN2, idleFF));
    std::printf("startEGT %.6f %.12g\n", n2, Polynomial_A32NX::startEGT(n2, idleN2, amb, idleEGT));
  }
  for (double v = 0; v <= 100; v += 5) {
    std::printf("shutdownN2 %.6f %.12g\n", v, Polynomial_A32NX::shutdownN2(v, 0.05));
    std::printf("shutdownN1 %.6f %.12g\n", v, Polynomial_A32NX::shutdownN1(v, 0.05));
  }
  for (double e = 0; e <= 900; e += 30) std::printf("shutdownEGT %.6f %.12g\n", e, Polynomial_A32NX::shutdownEGT(e, amb, 0.05));
  for (double alt = 0; alt <= 39000; alt += 3000) {
    std::printf("iCN1 %.6f %.12g\n", alt, Tables1502_A32NX::iCN1(alt, 0.0, amb));
    std::printf("iCN2 %.6f %.12g\n", alt, Tables1502_A32NX::iCN2(alt, 0.0));
    std::printf("cFF %.6f %.12g\n", alt, Polynomial_A32NX::correctedFuelFlow(20, 0.0, alt));
    std::printf("cEGT %.6f %.12g\n", alt, Polynomial_A32NX::correctedEGT(20, 600, 0.0, alt));
  }
}
