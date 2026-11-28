// SPDX-License-Identifier: GPL-3.0-only
// In-app manual (SPEC 7B.9, 9.5): start screen with disclaimer, tutorial, controls guide,
// keyboard shortcuts, glossary, what is simulated (coverage + unverified list), sources and credits.
import { useState } from 'react';
import { DATA } from '../sim';
import { Markdown } from './Markdown';
import { ALERTS } from '../../../../packages/ecam/src';
import { ALL_TRAINING } from '../../../../packages/training/src';
import failuresJson from '../../../../data/failures.json';
import credits from '../../../../CREDITS.md?raw';
import unverified from '../../../../docs/UNVERIFIED.md?raw';

const TABS = ['Start', 'Tutorial', 'Controls', 'Keyboard', 'Glossary', 'What is simulated', 'Sources & credits'] as const;
type Tab = (typeof TABS)[number];

export const SHORTCUTS: [string, string][] = [
  ['1 … 8', 'Views: Overhead + ECAM, Overhead, Overhead aft, ECAM, Glareshield + Main, Pedestal, 3D flight deck, Walk-around'],
  ['C F O A G M D X', '3D flight deck quick views: captain, F/O, overhead, overhead aft, glareshield, main panel, pedestal, outside'],
  ['T', 'Training drawer'], ['I', 'Instructor station'], ['E', 'Explore mode (tap a control to learn about it)'], ['H or ?', 'This manual'],
  ['P', 'Pause / resume the simulation'], ['+ / −', 'Sim speed up / down (1×, 2×, 4×, 8×)'], ['Esc', 'Close drawers and dialogs'],
  ['Tab / Shift+Tab', 'Move between controls; Enter or Space operates a pushbutton; arrow keys move levers'],
];

const GLOSSARY: [string, string][] = [
  ['A/THR', 'Autothrust'], ['ACP', 'Audio control panel'], ['ADIRS / ADIRU', 'Air data and inertial reference system / unit'], ['ADR', 'Air data reference'], ['AP', 'Autopilot'],
  ['APU', 'Auxiliary power unit'], ['BAT', 'Battery'], ['BCL', 'Battery charge limiter'], ['C/B', 'Circuit breaker'], ['CPC', 'Cabin pressure controller'], ['CRC', 'Continuous repetitive chime (warning aural)'],
  ['DMC', 'Display management computer'], ['E/WD', 'Engine and warning display (upper ECAM)'], ['ECAM', 'Electronic centralised aircraft monitoring'], ['ECP', 'ECAM control panel'],
  ['EFIS', 'Electronic flight instrument system'], ['EGT', 'Exhaust gas temperature'], ['ELAC', 'Elevator aileron computer'], ['EMER CANC', 'Emergency cancel'], ['EXT PWR', 'External (ground) power'],
  ['FAC', 'Flight augmentation computer'], ['FADEC', 'Full authority digital engine control'], ['FCU', 'Flight control unit (glareshield autopilot panel)'], ['FD', 'Flight director'], ['FF', 'Fuel flow'],
  ['FLX', 'Flexible (reduced) take-off thrust'], ['FMA', 'Flight mode annunciator'], ['FMGS / FMGC', 'Flight management and guidance system / computer'], ['FWC', 'Flight warning computer'],
  ['GEN', 'Generator'], ['GPU', 'Ground power unit'], ['HYD', 'Hydraulics (green, blue, yellow systems)'], ['IDG', 'Integrated drive generator'], ['IR', 'Inertial reference'], ['ISIS', 'Integrated standby instrument system'],
  ['LGCIU', 'Landing gear control and interface unit'], ['LSK', 'Line select key (MCDU)'], ['MCDU', 'Multipurpose control and display unit'], ['MCT', 'Maximum continuous thrust'],
  ['N1 / N2', 'Fan speed / core speed (%)'], ['ND', 'Navigation display'], ['PF / PM', 'Pilot flying / pilot monitoring'], ['PFD', 'Primary flight display'], ['PTU', 'Power transfer unit (green ↔ yellow)'],
  ['QNH', 'Altimeter setting giving altitude above sea level'], ['RA', 'Radio altimeter / resolution advisory (TCAS)'], ['RAT', 'Ram air turbine'], ['RCL', 'Recall (ECAM)'], ['RMP', 'Radio management panel'],
  ['SD', 'System display (lower ECAM)'], ['SDAC', 'System data acquisition concentrator'], ['SEC', 'Spoiler elevator computer'], ['SFCC', 'Slat flap control computer'], ['STS', 'Status (ECAM page)'],
  ['TCAS', 'Traffic collision avoidance system'], ['THS', 'Trimmable horizontal stabiliser'], ['TLA', 'Thrust lever angle'], ['TO / T.O', 'Take-off'], ['TR', 'Transformer rectifier'],
  ['V1 / VR / V2', 'Decision speed / rotation speed / take-off safety speed'], ['XPDR', 'Transponder'],
];

const TUTORIAL: { title: string; body: string }[] = [
  { title: 'Pushbuttons', body: 'Tap to press. Legends light up like the real ones: a white OFF or blue ON means a selection, amber FAULT a failure. Some pushbuttons are momentary (TEST, AGENT): hold for the test duration.' },
  { title: 'Guards', body: 'Red-hatched controls are guarded (for example ENG FIRE, RAT MAN ON). The first tap lifts the guard; the second operates the control. Tap the guard again to close it.' },
  { title: 'Rotary selectors and toggles', body: 'Tap the position label you want. Spring-loaded positions (for example cockpit door UNLOCK) return when you let go.' },
  { title: 'Levers', body: 'Thrust, flaps, speed brake and gear levers move one detent at a time: tap the next detent, or use the arrow keys. ENG MASTER levers must be lifted before they move (LIFT TO MOVE).' },
  { title: 'FCU and EFIS knobs', body: 'Turn with the − / + buttons or the mouse wheel, push for managed (dot) and pull for selected. The ALT knob step follows the 100/1000 selector.' },
  { title: 'ECAM', body: 'Warnings and cautions appear on the E/WD with their actions in blue; lines disappear when you complete them. Use CLR to acknowledge, RCL to recall, STS for the status page and the page keys for system pages.' },
  { title: 'Learn any control', body: 'Long-press or right-click a control (or turn on Explore) to see what it does, its normal position, its source and anything unverified (the small U badge).' },
  { title: 'Train', body: 'Open Training, pick Guided, Practice or Exam, and start a flow, checklist or failure drill. The banner shows the step; the debrief shows your score and timeline. The Instructor station has failures, sim speed, snapshots and the flight profile.' },
];

function coverage() {
  const by = (k: string) => DATA.controls.filter((c) => c.impl === k).length;
  const f = (failuresJson as { failures: { injectable: boolean }[] }).failures;
  return [
    ['Panels built', String(DATA.panels.length)],
    ['Controls built', String(DATA.controls.length)],
    ['… driven by FlyByWire Rust systems', String(by('fbw-rust'))],
    ['… trainer logic from a cited source', String(by('aux-sourced'))],
    ['… trainer logic, unverified', String(by('aux-unverified'))],
    ['… stored only (no system effect yet)', String(by('stored-only'))],
    ['ECAM warnings/cautions implemented', String(ALERTS.length)],
    ['Failures injectable', `${f.filter((x) => x.injectable).length} of ${f.length} (FBW list) + trainer fires`],
    ['Training flows, checklists and drills', String(ALL_TRAINING.length)],
  ];
}

export function Manual({ onClose, firstRun }: { onClose(): void; firstRun?: boolean }) {
  const [tab, setTab] = useState<Tab>('Start');
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Manual">
      <div className="modal manual">
        <header className="manual-head">
          <h2>Manual</h2>
          <button className="close" onClick={onClose} aria-label="Close manual">✕</button>
        </header>
        <nav className="manual-tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>
        <div className="manual-body" role="tabpanel">
          {tab === 'Start' && (
            <>
              <p className="disclaimer"><strong>Unofficial trainer.</strong> Not affiliated with or endorsed by Airbus or FlyByWire Simulations. Not for real-world operational use, not a certified training device. Always follow your operator's FCOM, QRH and SOP.</p>
              <p>This is an A320neo flight deck procedure trainer. The aircraft systems (electrical, hydraulic, pneumatic, fuel, APU, ADIRS, landing gear, brakes and more) are the <strong>FlyByWire A32NX</strong> Rust systems compiled to WebAssembly, running in your browser. ECAM logic is ported from FlyByWire's flight warning code. Everything else is documented in <em>What is simulated</em>.</p>
              <h3>Quick start</h3>
              <ul>
                <li>Cold and dark: on the overhead, set BAT 1 and BAT 2 to OFF then AUTO (voltage check), open the Instructor station and connect the ground power unit, then press EXT PWR.</li>
                <li>Prefer a guided start? Open <strong>Training</strong>, choose <em>Guided</em> and start <em>Preliminary cockpit preparation</em>.</li>
                <li>Works offline after the first visit and can be installed as an app.</li>
              </ul>
              {firstRun && <button className="primary" onClick={onClose}>I understand, start</button>}
            </>
          )}
          {tab === 'Tutorial' && <ol className="tutorial">{TUTORIAL.map((s) => <li key={s.title}><strong>{s.title}.</strong> {s.body}</li>)}</ol>}
          {tab === 'Controls' && (
            <>
              <p>Each control follows a behaviour specification (what it writes, its lights, timing, normal position and source). The small amber <strong>U</strong> marks controls with unverified parts. Long-press any control for its card.</p>
              <div className="md-table"><table><thead><tr><th>Area</th><th>Panels</th><th>Controls</th></tr></thead><tbody>
                {[...new Set(DATA.panels.map((p) => p.area))].map((a) => <tr key={a}><td>{a}</td><td>{DATA.panels.filter((p) => p.area === a).map((p) => p.title).join(', ')}</td><td>{DATA.panels.filter((p) => p.area === a).reduce((n, p) => n + p.rows.flat().length, 0)}</td></tr>)}
              </tbody></table></div>
            </>
          )}
          {tab === 'Keyboard' && <div className="md-table"><table><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}</tbody></table></div>}
          {tab === 'Glossary' && <dl className="glossary">{GLOSSARY.map(([a, d]) => <div key={a}><dt>{a}</dt><dd>{d}</dd></div>)}</dl>}
          {tab === 'What is simulated' && (
            <>
              <div className="md-table"><table><tbody>{coverage().map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table></div>
              <Markdown text={unverified} />
            </>
          )}
          {tab === 'Sources & credits' && <Markdown text={credits} />}
        </div>
      </div>
    </div>
  );
}
