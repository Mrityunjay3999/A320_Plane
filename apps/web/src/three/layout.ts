// SPDX-License-Identifier: GPL-3.0-only
// Lays out the panels of one cockpit area on a 3D board using the panel grid of panels.json.
// Units are "slots" (one pushbutton pitch); the board is scaled to real size in metres.
import type { ControlDef, PanelDef } from '../../../../packages/panel-model/src';
import { CONTROLS } from '../sim';

export interface Placed { c: ControlDef; x: number; y: number; size: { w: number; h: number } }
export interface Box { p: PanelDef; x: number; y: number; w: number; h: number; controls: Placed[] }
export interface AreaLayout { w: number; h: number; boxes: Box[] }

const TITLE = 0.55, ROW = 1.5, PAD = 0.35;
export function slotSize(c: ControlDef): { w: number; h: number } {
  switch (c.kind) {
    case 'lever': return { w: 1.4, h: Math.max(1.3, c.positions.length * 0.32) };
    case 'fcuKnob': return { w: 1.7, h: 1.3 };
    case 'display': return { w: 1.5, h: 1 };
    case 'rotary': case 'knob': return { w: 1.5, h: 1.3 };
    case 'toggle': return { w: 1.25, h: 1.2 };
    default: return { w: 1, h: 1 };
  }
}

export function layoutArea(panels: PanelDef[], opts: { compact?: boolean } = {}): AreaLayout {
  // intrinsic size of each panel
  const sizes = panels.map((p) => {
    const rows = p.rows.map((r) => r.map((id) => CONTROLS.get(id)!).filter(Boolean));
    const rowW = rows.map((r) => r.reduce((a, c) => a + slotSize(c).w + 0.18, 0) + PAD * 2);
    const rowH = rows.map((r) => Math.max(...r.map((c) => slotSize(c).h)) + 0.5);
    return { p, rows, rowW, rowH, w: Math.max(2.4, ...rowW), h: TITLE + rowH.reduce((a, b) => a + b, 0) + 0.25 };
  });
  // grid: compact = stack panels in a flow (used for subsets); otherwise follow panel.grid
  if (opts.compact) {
    const width = Math.max(...sizes.map((s) => s.w));
    let y = 0;
    const boxes = sizes.map((s) => { const b = place(s, 0, y, width, s.h); y += s.h; return b; });
    return { w: width, h: y, boxes };
  }
  const nCols = Math.max(...panels.map((p) => p.grid.col + (p.grid.colSpan ?? 1) - 1));
  const nRows = Math.max(...panels.map((p) => p.grid.row + (p.grid.rowSpan ?? 1) - 1));
  const colW = new Array(nCols + 1).fill(0), rowH = new Array(nRows + 1).fill(0);
  const fit = (arr: number[], start: number, span: number, need: number) => {
    const have = arr.slice(start, start + span).reduce((a, b) => a + b, 0);
    if (have < need) arr[start + span - 1] += need - have;
  };
  // single spans first, then wider spans
  for (const pass of [1, 2])
    for (const s of sizes) {
      const cs = s.p.grid.colSpan ?? 1, rs = s.p.grid.rowSpan ?? 1;
      if ((cs === 1) === (pass === 1)) fit(colW, s.p.grid.col, cs, s.w);
      if ((rs === 1) === (pass === 1)) fit(rowH, s.p.grid.row, rs, s.h);
    }
  const cx = (c: number) => colW.slice(1, c).reduce((a, b) => a + b, 0);
  const ry = (r: number) => rowH.slice(1, r).reduce((a, b) => a + b, 0);
  const boxes = sizes.map((s) => {
    const cs = s.p.grid.colSpan ?? 1, rs = s.p.grid.rowSpan ?? 1;
    return place(s, cx(s.p.grid.col), ry(s.p.grid.row), cx(s.p.grid.col + cs) - cx(s.p.grid.col), ry(s.p.grid.row + rs) - ry(s.p.grid.row));
  });
  return { w: cx(nCols + 1), h: ry(nRows + 1), boxes };
}

function place(s: { p: PanelDef; rows: ControlDef[][]; rowW: number[]; rowH: number[] }, x: number, y: number, w: number, h: number): Box {
  const controls: Placed[] = [];
  const total = TITLE + s.rowH.reduce((a, b) => a + b, 0);
  let cy = Math.max(TITLE, (h - total) / 2 + TITLE);
  s.rows.forEach((r, i) => {
    let cx = (w - s.rowW[i]) / 2 + PAD;
    for (const c of r) {
      const sz = slotSize(c);
      controls.push({ c, x: cx + sz.w / 2 + 0.09, y: cy + sz.h / 2, size: sz });
      cx += sz.w + 0.18;
    }
    cy += s.rowH[i];
  });
  return { p: s.p, x, y, w, h, controls };
}
