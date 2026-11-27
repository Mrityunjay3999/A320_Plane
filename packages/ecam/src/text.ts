// SPDX-License-Identifier: GPL-3.0-only
// Parses FBW E/WD formatting codes: ESC<Nm colour, ESC4m underline, ESC)m flash, ESCm reset.
export type EcamColor = 'red' | 'green' | 'amber' | 'cyan' | 'magenta' | 'white';
export interface Span { text: string; color: EcamColor; underline: boolean; flash: boolean }
const COLORS: Record<string, EcamColor> = { '1': 'red', '2': 'red', '3': 'green', '4': 'amber', '5': 'cyan', '6': 'magenta', '7': 'white' };

export function parseEcamText(s: string): Span[] {
  const out: Span[] = [];
  let color: EcamColor = 'white';
  let underline = false;
  let flash = false;
  let buf = '';
  const push = () => { if (buf) out.push({ text: buf, color, underline, flash }); buf = ''; };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\x1b') { buf += s[i]; continue; }
    const rest = s.slice(i + 1);
    let m: RegExpMatchArray | null;
    push();
    if ((m = rest.match(/^<(\d)m/))) { color = COLORS[m[1]] ?? 'white'; i += m[0].length; }
    else if ((m = rest.match(/^4m/))) { underline = true; i += 2; }
    else if ((m = rest.match(/^\)m/))) { flash = true; i += 2; }
    else if ((m = rest.match(/^m/))) { underline = false; flash = false; i += 1; }
    else if ((m = rest.match(/^[^m]*m/))) { i += m[0].length; }
  }
  push();
  return out;
}
