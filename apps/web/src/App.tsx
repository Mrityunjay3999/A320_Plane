// SPDX-License-Identifier: GPL-3.0-only
import { lazy, Suspense, useEffect, useState } from 'react';
import { Manual } from './components/Manual';
import { PmPanel, useVirtualPm } from './components/Pm';
const load3d = () => import('./three/Cockpit3D');
const Cockpit3D = lazy(load3d);
// Preload the 3D flight deck code in the background once the trainer is idle, so opening it is quick.
if (typeof window !== 'undefined') {
  const idle = (window as Window & { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 3000));
  window.addEventListener('load', () => idle(() => { void load3d(); }));
}
const WalkAround = lazy(() => import('./three/WalkAround'));
import { client } from './sim';
import { save } from './store';
import { ExploreProvider, useExplore } from './components/Explore';
import { Instructor } from './components/Instructor';
import { OverheadView } from './components/OverheadView';
import { EcamProvider, EcamView, Ewd, Sd, WarningPanel } from './components/Ecam';
import { Clock, Isis, Nd, Pfd } from './components/Instruments';
import { Mcdu } from './components/Mcdu';
import { Debrief, TrainingBanner, TrainingDrawer, useTraining } from './components/Training';
import { useReady } from './sim';
import { setSound } from './sound';

const VIEWS = [
  { id: 'split', label: 'Overhead + ECAM' },
  { id: 'ovhd', label: 'Overhead' },
  { id: 'aft', label: 'Overhead aft' },
  { id: 'ecam', label: 'ECAM' },
  { id: 'glare', label: 'Glareshield + Main', phase: 5 },
  { id: 'ped', label: 'Pedestal' },
  { id: '3d', label: '3D flight deck' },
  { id: 'walk', label: 'Walk-around' },
] as const;

function Shell() {
  const { ready, error } = useReady();
  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('split');
  const [instr, setInstr] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [sound, setS] = useState(true);
  const explore = useExplore();
  const training = useTraining();
  const [train, setTrain] = useState(false);
  const firstRun = (() => { try { return !localStorage.getItem('a320pt.seenStart'); } catch { return false; } })();
  const [help, setHelp] = useState(firstRun);
  const [pmOn, setPmOn] = useState(false);
  const pm = useVirtualPm(pmOn);
  const closeHelp = () => { setHelp(false); save('a320pt.seenStart', '1'); };
  useEffect(() => {
    const speeds = [1, 2, 4, 8];
    let speed = 1, paused = false;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      const k = e.key;
      if (k >= '1' && k <= String(VIEWS.length)) setView(VIEWS[+k - 1].id);
      else if (k === 't' || k === 'T') { setTrain((x) => !x); setInstr(false); }
      else if (k === 'i' || k === 'I') { setInstr((x) => !x); setTrain(false); }
      else if (k === 'e' || k === 'E') explore.setMode(!explore.mode);
      else if (k === 'h' || k === 'H' || k === '?') setHelp((x) => !x);
      else if (k === 'p' || k === 'P') { paused = !paused; client.setSpeed(paused ? 0 : speed); }
      else if (k === '+' || k === '=') { speed = speeds[Math.min(3, speeds.indexOf(speed) + 1)]; paused = false; client.setSpeed(speed); }
      else if (k === '-' || k === '_') { speed = speeds[Math.max(0, speeds.indexOf(speed) - 1)]; paused = false; client.setSpeed(speed); }
      else if (k === 'Escape') { setTrain(false); setInstr(false); setHelp(false); }
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [explore]);
  return (
    <div className="app">
      <header className="top">
        <div className="brand">A320 Procedure Trainer <span>(unofficial)</span></div>
        <nav aria-label="Views">{VIEWS.map((v) => <button key={v.id} className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>)}</nav>
        <div className="tools">
          <button className={explore.mode ? 'on' : ''} onClick={() => explore.setMode(!explore.mode)} aria-pressed={explore.mode} title="Explore mode: tap any control to learn about it">Explore</button>
          <label className="zoom">Zoom <input type="range" min={0.75} max={1.5} step={0.05} value={zoom} onChange={(e) => setZoom(+e.target.value)} aria-label="Zoom" /></label>
          <button onClick={() => { setSound(!sound); setS(!sound); }} aria-pressed={sound}>{sound ? 'Sound on' : 'Sound off'}</button>
          <button className={pmOn ? 'on' : ''} aria-pressed={pmOn} onClick={() => setPmOn(!pmOn)} title="Virtual pilot monitoring">PM</button>
          <button onClick={() => setHelp(true)} aria-label="Manual (H)">Help</button>
          <button className={train ? 'on' : ''} onClick={() => { setTrain(!train); setInstr(false); }}>Training</button>
          <button className={instr ? 'on' : ''} onClick={() => { setInstr(!instr); setTrain(false); }}>Instructor</button>
        </div>
      </header>
      <TrainingBanner t={training} />
      <main style={{ zoom }}>
        {!ready && !error && <div className="loading">Loading FlyByWire systems…</div>}
        {error && <div className="loading error" role="alert">The simulator could not start: {error}</div>}
        {ready && view === 'split' && <div className="split"><div className="split-ovhd"><OverheadView /></div><div className="split-ecam"><EcamView compact /><OverheadView area="main" label="Main panel: gear, autobrake, brakes" /><OverheadView area="pedestal" label="Pedestal" /></div></div>}
        {ready && view === 'ovhd' && <OverheadView />}
        {ready && view === '3d' && <Suspense fallback={<div className="loading">Building the 3D flight deck… (first time only takes a few seconds)</div>}><Cockpit3D /></Suspense>}
        {ready && view === 'walk' && <Suspense fallback={<div className="loading">Loading walk-around…</div>}><WalkAround /></Suspense>}
        {ready && view === 'aft' && <OverheadView area="ovhd-aft" label="Overhead panel, aft" />}
        {ready && view === 'ecam' && <EcamView />}
        {ready && view === 'ped' && <><div className="pedestal-mcdus"><Mcdu side={1} /><Mcdu side={2} /></div><OverheadView area="pedestal" label="Pedestal" /></>}
        {ready && view === 'glare' && (
          <div className="mainview">
            <OverheadView area="glareshield" label="Glareshield" />
            <WarningPanel />
            <div className="main-instruments">
              <Pfd side={1} /><Nd side={1} />
              <div className="main-ecam"><Ewd /><Sd /></div>
              <Nd side={2} /><Pfd side={2} />
            </div>
            <div className="main-lower"><Isis /><Clock /><OverheadView area="main" label="Main panel: gear, autobrake, brakes" /></div>
          </div>
        )}
      </main>
      {instr && <Instructor onClose={() => setInstr(false)} />}
      {train && <TrainingDrawer t={training} onClose={() => setTrain(false)} />}
      <Debrief t={training} />
      {pmOn && <PmPanel pm={pm} onClose={() => setPmOn(false)} />}
      {help && <Manual onClose={closeHelp} firstRun={firstRun} />}
      <footer>Not for real-world operational use. Always follow your operator's FCOM, QRH and SOP. Systems: FlyByWire A32NX (GPL-3.0). Long-press or right-click any control to explain it; "U" marks unverified behaviour.</footer>
    </div>
  );
}

export function App() {
  return <ExploreProvider><EcamProvider><Shell /></EcamProvider></ExploreProvider>;
}
