// SPDX-License-Identifier: GPL-3.0-only
// Training UI (SPEC 9): picker, live step banner, highlights, exam timer, debrief, progress.
import { useEffect, useRef, useState } from 'react';
import { setOperateListener } from '../../../../packages/panel-model/src';
import { ALL_TRAINING, best, emptyProgress, exportProgress, importProgress, record, setupOps, Session, type Flow, type Mode, type Progress, type Score } from '../../../../packages/training/src';
import { client, coldAndDark, io } from '../sim';
import { mcdu1 } from '../fmgs';
import { fws } from './Ecam';
import { save } from '../store';

const KEY = 'a320pt.progress';
const loadProgress = (): Progress => { try { return importProgress(localStorage.getItem(KEY) ?? ''); } catch { return emptyProgress(); } };
const saveProgress = (p: Progress) => save(KEY, exportProgress(p));

const fmgsProbe = () => {
  const s = mcdu1.state;
  return { fromTo: !!(s.from && s.to), fpln: !!s.depRwy || s.enroute.length > 0, perfTo: !!(s.v1 && s.vr && s.v2), initB: !!(s.zfw && s.block) };
};

async function runSetup(flow: Flow) {
  await client.reset();
  await coldAndDark();
  fws.reset();
  for (const op of setupOps(flow)) {
    if ('set' in op) client.set(op.set[0], op.set[1]);
    else if ('run' in op) client.step(op.run);
    else client.fail(op.fail);
  }
  await client.snapshot(); // barrier: the worker has processed every queued op
}

type Running = { s: Session; v: number };
/** Controls the training engine wants highlighted (read by the 3D views). */
export const trainingHighlights: { ids: string[] } = { ids: [] };

/** Live session state shared by the picker drawer and the banner. */
export function useTraining() {
  const [run, setRun] = useState<Running | null>(null);
  const [debrief, setDebrief] = useState<{ flow: Flow; mode: Mode; score: Score; s: Session } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(loadProgress);
  const ref = useRef<Running | null>(null);
  ref.current = run;

  const finish = (s: Session) => {
    const score = s.score(client.simTime);
    const p = record(progress, { flowId: s.flow.id, mode: s.mode, at: new Date().toISOString(), score });
    setProgress(p); saveProgress(p);
    setDebrief({ flow: s.flow, mode: s.mode, score, s });
    setRun(null);
  };

  useEffect(() => {
    if (!run) { setOperateListener(null); return; }
    setOperateListener((c) => { const r = ref.current; if (r) { r.s.onOperate(c, client.simTime); setRun({ ...r, v: r.v + 1 }); } });
    const off = client.onFrame(() => {
      const r = ref.current; if (!r) return;
      const before = r.s.index;
      r.s.tick(io.get, fmgsProbe(), client.simTime);
      if (r.s.finished) finish(r.s); else if (r.s.index !== before) setRun({ ...r, v: r.v + 1 });
    });
    return () => { off(); setOperateListener(null); };
  }, [run !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Highlight controls of the open step(s) (guided, or practice after repeated deviation).
  const hl = run ? run.s.highlightControls().join(',') : '';
  trainingHighlights.ids = hl ? hl.split(',') : [];
  useEffect(() => {
    const els = hl ? hl.split(',').flatMap((id) => Array.from(document.querySelectorAll(`[data-control="${CSS.escape(id)}"]`))) : [];
    els.forEach((e) => e.classList.add('train-hl'));
    return () => els.forEach((e) => e.classList.remove('train-hl'));
  });

  const start = async (flow: Flow, mode: Mode) => {
    setDebrief(null); setBusy(flow.title);
    await runSetup(flow);
    setBusy(null);
    setRun({ s: new Session(flow, mode, client.simTime), v: 0 });
  };
  const bump = () => { const r = ref.current; if (r) setRun({ ...r, v: r.v + 1 }); };
  return { run, debrief, busy, progress, setProgress: (p: Progress) => { setProgress(p); saveProgress(p); }, start, stop: () => { if (ref.current) finish(ref.current.s); }, bump, closeDebrief: () => setDebrief(null) };
}
export type TrainingApi = ReturnType<typeof useTraining>;

const KINDS: { kind: Flow['kind']; label: string }[] = [{ kind: 'flow', label: 'Normal flows' }, { kind: 'checklist', label: 'Checklists' }, { kind: 'drill', label: 'Failure drills' }];

export function TrainingDrawer({ t, onClose }: { t: TrainingApi; onClose(): void }) {
  const [mode, setMode] = useState<Mode>('guided');
  const fileRef = useRef<HTMLInputElement>(null);
  const exp = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportProgress(t.progress)], { type: 'application/json' }));
    a.download = 'a320-trainer-progress.json'; a.click();
  };
  return (
    <aside className="instructor training" aria-label="Training">
      <header><h2>Training</h2><button className="close" onClick={onClose} aria-label="Close">✕</button></header>
      <section>
        <h3>Mode</h3>
        <div className="seg-btns" role="radiogroup" aria-label="Mode">
          {(['guided', 'practice', 'exam'] as Mode[]).map((m) => <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m[0].toUpperCase() + m.slice(1)}</button>)}
        </div>
        <p className="hint">{mode === 'guided' ? 'Each step is shown and its controls glow.' : mode === 'practice' ? 'No prompts; a hint appears after a mistake, a highlight after two.' : 'No help, timed, scored. A critical error fails the run.'}</p>
      </section>
      {t.busy && <p className="hint" role="status">Setting up “{t.busy}”…</p>}
      {KINDS.map(({ kind, label }) => (
        <section key={kind}>
          <h3>{label}</h3>
          <ul className="flows">
            {ALL_TRAINING.filter((f) => f.kind === kind).map((f) => {
              const b = best(t.progress, f.id, mode);
              return (
                <li key={f.id}>
                  <button disabled={!!t.busy} onClick={() => { void t.start(f, mode); onClose(); }} data-flow={f.id}>
                    <strong>{f.title}</strong><small>{f.summary}</small>
                  </button>
                  {b && <span className={`best ${b.passed ? 'pass' : 'fail'}`} title="Best score in this mode">{b.total}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <section>
        <h3>Progress</h3>
        <p className="hint">{t.progress.attempts.length} attempts stored in this browser.</p>
        <div className="seg-btns">
          <button onClick={exp}>Export</button>
          <button onClick={() => fileRef.current?.click()}>Import</button>
          <button onClick={() => { if (confirm('Clear all training progress?')) t.setProgress(emptyProgress()); }}>Clear</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { t.setProgress(importProgress(await f.text())); } catch (err) { alert(String(err)); } }} />
      </section>
      <p className="hint">Wording is the trainer's own, after general Airbus SOP structure. Operator-variable steps are marked ◇. Not an operator procedure.</p>
    </aside>
  );
}

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function TrainingBanner({ t }: { t: TrainingApi }) {
  const [, force] = useState(0);
  useEffect(() => { if (!t.run) return; const id = setInterval(() => force((x) => x + 1), 500); return () => clearInterval(id); }, [t.run !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t.run) return null;
  const s = t.run.s;
  const cur = s.current;
  const hint = s.hintText();
  const lastDone = s.events.reduce((m, e) => (e.type === 'step-done' ? e.t : m), -1);
  const lastBad = [...s.events].reverse().find((e) => e.t >= lastDone && (e.type === 'critical' || e.type === 'order-error' || e.type === 'wrong-control'));
  return (
    <div className={`train-banner mode-${s.mode}`} role="region" aria-label="Training step" aria-live="polite">
      <div className="tb-head">
        <strong>{s.flow.title}</strong>
        <span>{s.mode.toUpperCase()}</span>
        <span>Step {Math.min(s.index + 1, s.flow.steps.length)} / {s.flow.steps.length}</span>
        <span className="tb-time">{fmtT(s.score(client.simTime).timeS)}</span>
      </div>
      <div className="tb-step">
        {hint ? <>{cur?.operatorVariable && <span title="Operator-variable step">◇ </span>}{cur?.dangerous && <span className="danger">CONFIRM · </span>}{hint}</> : <em>{s.mode === 'exam' ? 'Exam: complete the procedure from memory.' : 'Practice: what is the next action?'}</em>}
      </div>
      {lastBad && s.mode !== 'exam' && <div className={`tb-warn ${lastBad.type}`}>{lastBad.type === 'critical' ? `Critical: ${lastBad.detail}` : lastBad.type === 'order-error' ? 'Out of order' : 'Not part of this step'}{lastBad.control ? ` (${lastBad.control})` : ''}</div>}
      <div className="tb-btns">
        {cur && 'manual' in cur.expect && <button onClick={() => { s.confirmManual(); t.bump(); }}>Confirm</button>}
        {s.flow.kind === 'checklist' && cur && !('manual' in cur.expect) && <span className="hint">Response is checked against the aircraft.</span>}
        <button onClick={() => { s.skip(client.simTime); t.bump(); if (s.finished) t.stop(); }}>Skip step</button>
        <button onClick={t.stop}>End</button>
      </div>
    </div>
  );
}

export function Debrief({ t }: { t: TrainingApi }) {
  const d = t.debrief;
  if (!d) return null;
  const { score: sc, s } = d;
  const label = (e: (typeof s.events)[number]) => {
    const st = e.stepId ? s.flow.steps.find((x) => x.id === e.stepId)?.text : undefined;
    switch (e.type) {
      case 'start': return `Started ${e.detail}`;
      case 'step-done': return `✓ ${st}`;
      case 'order-error': return `Out of order: ${e.control} used ${e.detail}`;
      case 'wrong-control': return `Wrong control: ${e.control}`;
      case 'hint': return `Hint shown (${e.detail})`;
      case 'critical': return `CRITICAL: ${e.detail}`;
      case 'omission': return `Skipped: ${st}`;
      case 'finish': return 'Finished';
    }
  };
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Debrief">
      <div className="modal debrief">
        <h2>{d.flow.title} · {d.mode}</h2>
        <div className={`big-score ${sc.passed ? 'pass' : 'fail'}`}>{sc.total}<small>{sc.passed ? 'PASS' : 'NOT PASSED'}</small></div>
        <table>
          <tbody>
            <tr><td>Steps completed</td><td>{sc.accuracy}%</td></tr>
            <tr><td>Order errors (−5 each)</td><td>{sc.orderErrors}</td></tr>
            <tr><td>Wrong controls (−3 each)</td><td>{sc.wrongControls}</td></tr>
            <tr><td>Hints (−2 each, not in exam)</td><td>{sc.hints}</td></tr>
            <tr><td>Critical errors</td><td>{sc.critical}</td></tr>
            <tr><td>Time (sim)</td><td>{fmtT(sc.timeS)}</td></tr>
          </tbody>
        </table>
        <h3>Timeline</h3>
        <ol className="timeline">{s.events.map((e, i) => <li key={i} className={e.type}><span>{fmtT(e.t)}</span> {label(e)}</li>)}</ol>
        <div className="seg-btns"><button onClick={() => void t.start(d.flow, d.mode)}>Retry</button><button onClick={t.closeDebrief}>Close</button></div>
      </div>
    </div>
  );
}
