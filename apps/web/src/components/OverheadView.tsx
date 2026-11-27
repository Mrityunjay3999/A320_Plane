// SPDX-License-Identifier: GPL-3.0-only
import { CONTROLS, DATA } from '../sim';
import { Control } from './Controls';

export function OverheadView({ area = 'ovhd-fwd', label = 'Overhead panel, forward', only, exclude, flow }: { area?: string; label?: string; only?: string[]; exclude?: string[]; flow?: boolean }) {
  const panels = DATA.panels.filter((p) => p.area === area && (!only || only.includes(p.id)) && !exclude?.includes(p.id));
  return (
    <div className={`${area === 'ovhd-fwd' ? 'overhead' : area === 'glareshield' ? 'glareshield' : 'pedestal'}${flow ? ' p3d-flow' : ''}`} aria-label={label}>
      {panels.map((p) => (
        <section key={p.id} className="panel" aria-label={p.title} style={{ gridColumn: `${p.grid.col} / span ${p.grid.colSpan ?? 1}`, gridRow: `${p.grid.row} / span ${p.grid.rowSpan ?? 1}` }}>
          <h3>{p.title}</h3>
          {p.rows.map((row, i) => (
            <div className="row" key={i}>{row.map((id) => <Control key={id} c={CONTROLS.get(id)!} />)}</div>
          ))}
        </section>
      ))}
    </div>
  );
}
