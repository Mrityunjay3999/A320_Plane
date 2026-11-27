// SPDX-License-Identifier: GPL-3.0-only
import { useState } from 'react';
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
  return (
    <div className="app">
      <header className="top">
        <div className="brand">A320 Procedure Trainer <span>(unofficial)</span></div>
        <nav aria-label="Views">{VIEWS.map((v) => <button key={v.id} className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>)}</nav>
        <div className="tools">
          <button className={explore.mode ? 'on' : ''} onClick={() => explore.setMode(!explore.mode)} aria-pressed={explore.mode} title="Explore mode: tap any control to learn about it">Explore</button>
          <label className="zoom">Zoom <input type="range" min={0.75} max={1.5} step={0.05} value={zoom} onChange={(e) => setZoom(+e.target.value)} aria-label="Zoom" /></label>
          <button onClick={() => { setSound(!sound); setS(!sound); }} aria-pressed={sound}>{sound ? 'Sound on' : 'Sound off'}</button>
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
      <footer>Not for real-world operational use. Always follow your operator's FCOM, QRH and SOP. Systems: FlyByWire A32NX (GPL-3.0). Long-press or right-click any control to explain it; "U" marks unverified behaviour.</footer>
    </div>
  );
}

export function App() {
  return <ExploreProvider><EcamProvider><Shell /></EcamProvider></ExploreProvider>;
}
