// SPDX-License-Identifier: GPL-3.0-only
// Decode FBW ARINC 429 encoded variables (fbw-common/.../shared/arinc429.rs):
// low 32 bits = f32 value, high bits = SSM (3 = normal operation).
const buf = new DataView(new ArrayBuffer(4));
export function decodeArinc(raw: number): number | null {
  const lo = raw % 2 ** 32;
  const ssm = Math.floor(raw / 2 ** 32);
  buf.setUint32(0, lo);
  return ssm === 3 ? buf.getFloat32(0) : null;
}
