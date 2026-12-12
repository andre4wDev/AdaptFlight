import { useEffect, useRef } from 'react';
import { LENGTH, comparison, stats } from './pass.js';
import { Icon, SprayMap } from './Graphics.jsx';

function ManualSummary({ pass, startOver }) {
  const actual = stats(pass.recording.pilot, LENGTH);
  return (
    <>
      <p className="af-label">Pass 1 of 2 · 120 m</p>
      <h2 id="af-modal-title">Manual flight complete</h2>
      <p>Your flight is recorded for this comparison. Only your drone counted toward these results.</p>
      <SprayMap pass={pass} />
      <table aria-label="Your manual results">
        <tbody>
          <tr><th scope="row">Lane covered</th><td>{actual.coverage.toFixed(1)}%</td></tr>
          <tr><th scope="row">Average drift</th><td>{actual.drift.toFixed(2)} m</td></tr>
          <tr><th scope="row">Spray outside lane</th><td>{actual.outside.toFixed(1)} m²</td></tr>
        </tbody>
      </table>
      <h3>Now try AdaptFlight</h3>
      <p>Steer again with assistance. The orange drone replays your manual flight. Speed, spray and wind repeat automatically so you can feel the difference.</p>
      <div className="af-dialog-actions">
        <button className="af-btn" onClick={() => startOver(false)}>Redo manual</button>
        <button className="af-btn af-primary" onClick={() => startOver(true)}>Fly with AdaptFlight <Icon name="right"/></button>
      </div>
    </>
  );
}

function Comparison({ pass, startOver }) {
  const results = comparison(pass);
  if (!results) return null;
  const { manual, assisted } = results;
  const difference = Number(assisted.coverage.toFixed(1)) - Number(manual.coverage.toFixed(1));
  const change = Math.abs(difference).toFixed(1);
  return (
    <>
      <p className="af-label">Both passes complete</p>
      <h2 id="af-modal-title">Your flight comparison</h2>
      <p>{difference === 0 ? 'You covered the same percentage of the lane on both passes.' :
        <>Your coverage was <strong>{change} percentage {change === '1.0' ? 'point' : 'points'} {difference > 0 ? 'higher' : 'lower'}</strong> with AdaptFlight.</>}</p>
      <SprayMap pass={pass} compare />
      <table>
        <thead><tr><th scope="col">Your flights</th><th scope="col"><span className="af-key manual"/>Manual</th><th scope="col"><span className="af-key assisted"/>AdaptFlight</th></tr></thead>
        <tbody>
          <tr><th scope="row">Lane covered</th><td>{manual.coverage.toFixed(1)}%</td><td>{assisted.coverage.toFixed(1)}%</td></tr>
          <tr><th scope="row">Average drift</th><td>{manual.drift.toFixed(2)} m</td><td>{assisted.drift.toFixed(2)} m</td></tr>
          <tr><th scope="row">Spray outside lane</th><td>{manual.outside.toFixed(1)} m²</td><td>{assisted.outside.toFixed(1)} m²</td></tr>
        </tbody>
      </table>
      <p className="af-report-note">Both paths come from your flights. The second pass repeated your speed, spray and wind conditions. You steered each pass separately.</p>
      <div className="af-dialog-actions">
        <button className="af-btn" onClick={() => startOver(false)}>New manual flight</button>
        <button className="af-btn af-primary" onClick={() => startOver(true)}>Retry assisted <Icon name="right"/></button>
      </div>
    </>
  );
}

function Guide() {
  return (
    <>
      <p className="af-label">Operator guide</p>
      <h2 id="af-modal-title">How to fly</h2>
      <ol>
        <li><strong>Fly manually first.</strong> Steer the solid drone down the dashed line for 120 m. Use A and D, the arrow keys or the on-screen buttons. Hold to keep steering.</li>
        <li><strong>Watch the cyan ghost.</strong> It shows how AdaptFlight would respond to your steering and the same wind. Ghosts appear slightly ahead to stay visible. Both drones are at the same point in the flight.</li>
        <li><strong>Check your coverage.</strong> The blue strip shows where your spray landed. Turning spray off leaves gaps. Try a gust to see the ghost correct its drift.</li>
        <li><strong>Fly with AdaptFlight.</strong> After the manual pass, steer again with assistance. The orange ghost follows your recorded manual path. Speed, spray and gusts repeat from the first pass.</li>
      </ol>
      <p>Only your two completed passes count. Retrying the assisted pass keeps your manual flight. Leaving the simulator or reloading starts a new pair.</p>
      <div className="af-shortcuts"><span><kbd>C</kbd> Camera</span><span><kbd>P</kbd> Pause / resume</span></div>
      <p>Manual controls</p>
      <div className="af-shortcuts"><span><kbd>W</kbd><kbd>S</kbd> Speed</span><span><kbd>G</kbd> Gust</span><span><kbd>F</kbd> Spray</span></div>
    </>
  );
}

export default function Review({ kind, pass, close, startOver }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className="af-dialog" onCancel={close} aria-labelledby="af-modal-title">
      <button className="af-icon af-close" onClick={close} aria-label="Close"><Icon name="close" size={21}/></button>
      {kind === 'report' && (pass.assist
        ? <Comparison pass={pass} startOver={startOver} />
        : <ManualSummary pass={pass} startOver={startOver} />)}
      {kind === 'help' && <><Guide/><button className="af-btn af-primary" onClick={close}>Got it</button></>}
      {kind === 'reset' && <>
        <h2 id="af-modal-title">Reset this flight?</h2>
        <p>{pass.assist ? 'This restarts the assisted pass and keeps your manual recording.' : 'This clears your manual pass and returns the drone to the start with a full tank.'}</p>
        <div className="af-dialog-actions">
          <button className="af-btn" onClick={close}>Cancel</button>
          <button className="af-btn af-confirm" onClick={() => startOver(pass.assist)}>Reset flight</button>
        </div>
      </>}
    </dialog>
  );
}
