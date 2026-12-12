import { useEffect, useRef, useState } from 'react';
import Brand from '../components/Brand.jsx';
import { advance, newPass, newAssistedPass, sendGust, stats, clamp, LENGTH, STEP, steerInput } from './pass.js';
import { createOverhead } from './overhead.js';
import { Icon, SprayMap } from './Graphics.jsx';
import Review from './Review.jsx';
import './simulator.css';

const phaseName = { ready: 'Ready', flying: 'In flight', paused: 'Paused', finished: 'Complete' };
const phaseAction = { flying: 'Pause', paused: 'Resume', finished: 'Flight report' };
const keys = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

function FlightData({ pass }) {
  const { wind, remaining, pilot, distance } = pass;
  const coverage = stats(pilot, distance).coverage;
  const sign = value => Math.abs(value) < 0.05 ? '' : value < 0 ? '←' : '→';
  return (
    <section className="af-panel af-data">
      <h2>Flight data</h2>
      <dl>
        <div><dt><Icon name="wind"/> Crosswind</dt><dd>{Math.abs(wind).toFixed(1)} <small>m/s</small> <b>{sign(wind)}</b></dd></div>
        <div><dt><Icon name="target"/> Off target</dt><dd>{pilot.offTarget.toFixed(1)} <small>m²</small></dd></div>
        <div><dt><Icon name="drop"/> Tank level</dt><dd>{Math.round(remaining * 100)}<small>%</small></dd><meter min="0" max="1" value={remaining} aria-label="Tank level"/></div>
        <div><dt><Icon name="field"/> Coverage</dt><dd>{Math.round(coverage)}<small>%</small></dd><meter min="0" max="100" value={coverage} aria-label="Lane coverage"/></div>
      </dl>
    </section>
  );
}

function MapPanel({ pass }) {
  return (
    <section className="af-panel af-map-panel">
      <div className="af-row"><h2>Spray map</h2><span className="af-dim">5 m wide</span></div>
      <SprayMap pass={pass} />
      <div className="af-legend"><span><i className="af-key assisted"/>Target lane</span><span><i className="af-key sprayed"/>Sprayed</span></div>
    </section>
  );
}

function Guidance({ pass }) {
  const error = pass.pilot.x;
  if (pass.phase !== 'flying') return null;
  let message = 'On course';
  if (Math.abs(error) > 0.55) {
    message = (pass.assist ? 'Correcting ' : 'Steer ') + (error > 0 ? 'left' : 'right');
  }
  return <span className={'af-cue' + (Math.abs(error) > 0.55 && !pass.assist ? ' warn' : '')}>{pass.spray ? message : 'Spray off'}</span>;
}

function PassInfo({ pass }) {
  const done = pass.phase === 'finished';
  const description = pass.assist
    ? (done ? 'Open the report to compare your two flights.' : 'The orange ghost replays your manual flight. You steer with assistance.')
    : (done ? 'Manual flight saved. Open the report to fly with AdaptFlight.' : 'Finish 120 m to unlock AdaptFlight. The cyan ghost follows your inputs with assistance.');
  return (
    <section className={'af-panel af-assist' + (pass.assist ? ' enabled' : '')}>
      <div className="af-row">
        <h2><Icon name="logo" size={22}/>{pass.assist ? 'AdaptFlight on' : 'Manual flight'}</h2>
        <span className="af-pass-count">Pass {pass.assist ? '2' : '1'} of 2</span>
      </div>
      <p>{description}</p>
      <div className="af-drift-pair">
        <span>Drift from center</span>
        <span>You <strong>{Math.abs(pass.pilot.x).toFixed(1)} m</strong></span>
        <span className="af-ghost-value">{pass.assist ? 'Replay' : 'Ghost'} <strong>{Math.abs(pass.ghost.x).toFixed(1)} m</strong></span>
      </div>
    </section>
  );
}

export default function Simulator() {
  const viewport = useRef(null);
  const marker = useRef(null);
  const [sim] = useState(() => ({
    pass: newPass(), steering: steerInput(), overhead: false, mode: 'loading', dialog: '', dirty: true,
  }));
  const [, refresh] = useState(0);
  const pass = sim.pass;
  const flying = pass.phase === 'flying';
  const done = pass.phase === 'finished';
  const loading = sim.mode === 'loading';
  const actionText = phaseAction[pass.phase] ?? (pass.assist ? 'Start assisted flight' : 'Start manual flight');
  const heading = sim.mode === '2d' ? (sim.overhead ? 'Wide view' : 'Close view') : (sim.overhead ? 'Overhead' : 'Chase view');

  function update() {
    sim.dirty = true;
    refresh(n => n + 1);
  }

  function openDialog(kind) {
    sim.steering.clear();
    sim.dialog = kind;
    update();
  }

  function startOver(assist) {
    sim.pass = assist ? newAssistedPass(sim.pass.recording) : newPass();
    if (sim.dialog === 'report') sim.pass.phase = 'flying';
    openDialog('');
  }

  function action(type) {
    const p = sim.pass;
    if (sim.dialog || sim.mode === 'loading') return;
    if (type === 'camera') sim.overhead = !sim.overhead;
    else if (type === 'reset') {
      if (p.phase === 'ready') return startOver(p.assist);
      return openDialog('reset');
    } else if (type === 'play') {
      if (p.phase === 'finished') return openDialog('report');
      p.phase = p.phase === 'flying' ? 'paused' : 'flying';
      sim.steering.clear();
    } else if (!p.assist && p.phase !== 'finished') {
      if (type === 'spray') p.spray = !p.spray;
      if (type === 'gust') sendGust(p);
      if (type === 'faster' || type === 'slower') {
        p.cruise = clamp(p.cruise + (type === 'faster' ? 1 : -1), 3, 8);
        if (p.phase === 'ready') p.speed = p.cruise;
      }
    }
    update();
  }

  useEffect(() => {
    const host = viewport.current;
    let active = true, renderer, canvas, frame, last = 0, elapsed = 0, lastReadout = 0;
    function freshCanvas() {
      canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      host.replaceChildren(canvas);
      return canvas;
    }
    function useMap() {
      renderer?.dispose();
      renderer = createOverhead(freshCanvas());
      sim.mode = '2d';
      update();
    }
    async function load() {
      try {
        const { createScene } = await import('./scene.js');
        if (!active) return;
        renderer = createScene(freshCanvas());
        renderer.draw(sim.pass, sim.overhead);
        canvas.addEventListener('webglcontextlost', useMap, { once: true });
        sim.mode = '3d';
        update();
      } catch {
        if (!active) return;
        useMap();
      }
      frame = requestAnimationFrame(tick);
    }
    function tick(now) {
      const p = sim.pass;
      const dt = last ? Math.min(0.15, (now - last) / 1000) : 0;
      last = now;
      const moving = p.phase === 'flying' && !sim.dialog;
      if (moving) {
        elapsed += dt;
        while (elapsed >= STEP && p.phase === 'flying') {
          advance(p, sim.steering.step());
          elapsed -= STEP;
        }
        if (p.phase === 'finished') openDialog('report');
        if (now - lastReadout >= 80) {
          lastReadout = now;
          refresh(n => n + 1);
        }
      } else elapsed = 0;
      if (moving || sim.dirty) {
        const position = renderer.draw(p, sim.overhead);
        if (position && marker.current) {
          marker.current.style.left = 'clamp(67px, ' + position.x * 100 + '%, calc(100% - 67px))';
          marker.current.style.top = 'max(76px, ' + position.y * 100 + '%)';
        }
        sim.dirty = false;
      }
      frame = requestAnimationFrame(tick);
    }
    function onKey(event) {
      if (sim.dialog || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.code;
      if (keys[key]) {
        if (sim.pass.phase !== 'flying') return;
        event.preventDefault();
        if (!event.repeat) {
          sim.steering.press(key, keys[key]);
          update();
        }
        return;
      }
      const shortcut = { KeyF: 'spray', KeyG: 'gust', KeyC: 'camera', KeyP: 'play',
        ArrowUp: 'faster', ArrowDown: 'slower', KeyW: 'faster', KeyS: 'slower' }[key];
      if (!shortcut) return;
      event.preventDefault();
      if (!event.repeat) action(shortcut);
    }
    function release(event) {
      sim.steering.release(event.code);
    }
    function suspend() {
      sim.steering.clear();
      if (sim.pass.phase === 'flying') sim.pass.phase = 'paused';
      update();
    }
    function visibility() { if (document.hidden) suspend(); }
    const observer = new ResizeObserver(() => { sim.dirty = true; });
    observer.observe(host);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', suspend);
    document.addEventListener('visibilitychange', visibility);
    load();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', suspend);
      document.removeEventListener('visibilitychange', visibility);
      canvas?.removeEventListener('webglcontextlost', useMap);
      renderer?.dispose();
      host.replaceChildren();
    };
  }, [sim]);

  function steer(name, dir, letter) {
    const release = event => sim.steering.release(event.pointerId);
    return (
      <button className="af-control af-steer" aria-label={'Steer ' + name} disabled={!flying}
        data-active={sim.steering.active(dir)}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          sim.steering.press(event.pointerId, dir);
          update();
        }}
        onLostPointerCapture={release} onPointerCancel={release}
        onClick={event => {
          if (event.detail === 0 && !event.pointerType) {
            const id = Symbol();
            sim.steering.press(id, dir);
            sim.steering.release(id);
            update();
          }
        }}>
        <Icon name={name}/><span>{letter}</span>
      </button>
    );
  }
  const gust = pass.time - pass.gustTime < 2;

  return (
    <div className={'af' + (pass.assist ? ' af-assisted' : '')}>
      <header className="af-top">
        <div className="af-wrap af-row">
          <Brand light /><span className="af-divider"/><span className="af-top-name">Flight simulator</span>
          <button className="af-text" onClick={() => openDialog('help')}><Icon name="help"/> How to fly</button>
          <a className="af-btn af-exit" href="#/products"><Icon name="back"/> <span>Back to </span>Products</a>
        </div>
      </header>
      <div className="af-wrap af-workspace">
        <div className="af-intro af-row">
          <div>
            <h1>Crop spraying</h1>
            <p>{pass.assist ? 'Steer with AdaptFlight. Speed, spray and wind repeat from your first pass.' : 'Steer the solid drone along the dashed line. Watch the ghost correct for wind.'}</p>
          </div>
          <div className="af-actions">
            <button className="af-btn af-reset" onClick={() => action('reset')} disabled={loading}><Icon name="reset"/> Reset</button>
            <button className="af-btn af-primary" onClick={() => action('play')} disabled={loading}>
              <Icon name={done ? 'chart' : flying ? 'pause' : 'play'}/>{loading ? 'Loading…' : actionText}
            </button>
          </div>
        </div>
        <div className="af-layout">
          <section className="af-stage" aria-label="Drone camera">
            <div className="af-render" ref={viewport}/>
            <span className="af-ghost-label" ref={marker} hidden={loading}>
              {pass.assist ? 'Manual replay' : 'AdaptFlight ghost'}
            </span>
            {loading && <span className="af-loader" role="status">Preparing field…</span>}
            <div className="af-hud">
              <span className="af-status" role="status"><i className={flying ? 'live' : ''}/>{phaseName[pass.phase]}</span>
              <span className="af-clock">00:{String(Math.floor(pass.time + 1e-9)).padStart(2, '0')}</span>
              <button className="af-camera" title="Switch camera (C)" onClick={() => action('camera')} disabled={loading}>
                <Icon name="camera" /> {heading}
              </button>
            </div>
            <div className="af-progress">
              <div className="af-row">
                <span>{gust ? 'Wind gust' : pass.assist ? 'Assisted' : 'Manual'}</span>
                <Guidance pass={pass}/>
                <span>{Math.floor(pass.distance)} <em>/ {LENGTH} m</em></span>
              </div>
              <div className="af-rail"><div style={{ width: (100 * pass.distance / LENGTH) + '%' }}/></div>
            </div>
          </section>

          <PassInfo pass={pass}/>

          <div className="af-controls af-panel" aria-label="Pilot controls">
            <div className="af-group"><span>Steer</span><div>{steer('left', -1, 'A')}{steer('right', 1, 'D')}</div></div>
            {pass.assist ? <>
              <div className="af-replay-setting"><span>Speed</span><strong>{pass.speed.toFixed(1)} m/s</strong></div>
              <div className="af-replay-setting"><span>Spray</span><strong><Icon name="spray"/>{pass.spray ? 'On' : 'Off'}</strong></div>
              <div className="af-replay-setting"><span>Wind</span><strong><Icon name="wind"/>{gust ? 'Gust' : 'Replay'}</strong></div>
            </> : <>
            <div className="af-group"><span>Speed</span><div>
              <button className="af-control" aria-label="Reduce speed" disabled={loading || done || pass.cruise <= 3} onClick={() => action('slower')}><Icon name="minus"/></button>
              <strong>{pass.cruise} m/s</strong>
              <button className="af-control" aria-label="Increase speed" disabled={loading || done || pass.cruise >= 8} onClick={() => action('faster')}><Icon name="plus"/></button>
            </div></div>
            <div className="af-group"><span>Spray</span>
              <button className="af-control af-nozzle" aria-label="Spray" aria-pressed={pass.spray} disabled={loading || done} onClick={() => action('spray')}><Icon name="spray"/>{pass.spray ? 'On' : 'Off'}</button>
            </div>
            <div className="af-group"><span>Wind</span>
              <button className="af-control" disabled={!flying || gust} onClick={() => action('gust')}><Icon name="wind"/>{gust ? 'Gusting' : 'Add gust'}</button>
            </div>
            </>}
          </div>
          <FlightData pass={pass}/>
          <MapPanel pass={pass}/>
        </div>
        <div className="af-foot">High-fidelity prototype · Simulated flight and spray coverage</div>
      </div>
      {sim.dialog && <Review kind={sim.dialog} pass={pass} close={() => openDialog('')} startOver={startOver}/>}
    </div>
  );
}
