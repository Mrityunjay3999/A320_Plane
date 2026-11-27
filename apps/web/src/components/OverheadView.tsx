// SPDX-License-Identifier: GPL-3.0-only
import { CONTROLS, DATA } from '../sim';
import { Control } from './Controls';

export function OverheadView() {
  const panels = DATA.panels.filter((p) => p.area === 'ovhd-fwd');
  return (
    <div className="overhead" aria-label="Overhead panel, forward">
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
