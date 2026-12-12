import { useEffect, useRef } from 'react';
import { LENGTH, stats } from './pass.js';
import { Icon, SprayMap } from './Graphics.jsx';

function Comparison({ pass, startOver }) {
  const actual = stats(pass.pilot, LENGTH);
  const manual = stats(pass.manual, LENGTH);
  const assisted = stats(pass.assisted, LENGTH);
  const next = pass.assistedDistance < LENGTH / 2;
  return (
    <>
      <p className="af-label">120 m complete</p>
      <h2 id="af-modal-title">Flight report</h2>
      <p>You covered <strong>{actual.coverage.toFixed(1)}%</strong> of the lane with <strong>{actual.drift.toFixed(2)} m</strong> average drift. AdaptFlight was on for {Math.round(pass.assistedDistance)} m.</p>
      <h3>Same inputs, two flight paths</h3>
      <p>Both flights used your steering, speed and spray settings in the same wind. Only assistance changed.</p>
      <SprayMap pass={pass} compare />
      <table>
        <thead><tr><th scope="col">Simulated run</th><th scope="col"><span className="af-key manual"/>Manual</th><th scope="col"><span className="af-key assisted"/>AdaptFlight</th></tr></thead>
        <tbody>
          <tr><th scope="row">Lane covered</th><td>{manual.coverage.toFixed(1)}%</td><td>{assisted.coverage.toFixed(1)}%</td></tr>
          <tr><th scope="row">Average drift</th><td>{manual.drift.toFixed(2)} m</td><td>{assisted.drift.toFixed(2)} m</td></tr>
          <tr><th scope="row">Spray outside lane</th><td>{manual.outside.toFixed(1)} m²</td><td>{assisted.outside.toFixed(1)} m²</td></tr>
        </tbody>
      </table>
      <div className="af-dialog-actions">
        <button className="af-btn" onClick={() => startOver(!next)}>Repeat {next ? 'manual' : 'assisted'} flight</button>
        <button className="af-btn af-primary" onClick={() => startOver(next)}>{next ? 'Fly with AdaptFlight' : 'Fly manually'} <Icon name="right"/></button>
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
        <li><strong>Start in manual mode.</strong> The drone flies forward at a fixed height. Spraying starts automatically. Keep the drone over the white dashed line between the green edges.</li>
        <li><strong>Steer in short bursts.</strong> Hold the left or right button, use the arrow keys or press A and D. Adjust speed with − and + or S and W.</li>
        <li><strong>Try AdaptFlight.</strong> Add a gust, then turn on assistance to feel the drone steer back toward the line. You can still steer. A lighter tank makes the drone more sensitive to wind.</li>
        <li><strong>Check the spray map.</strong> Blue shows where spray landed. Coverage measures how much of the lane you have passed was sprayed. Turning the spray off leaves gaps.</li>
      </ol>
      <p>After 120 m, compare your inputs with assistance off and on. These are simulated results from a simplified controller.</p>
      <div className="af-shortcuts"><span><kbd>T</kbd> AdaptFlight</span><span><kbd>G</kbd> Gust</span><span><kbd>F</kbd> Spray</span><span><kbd>C</kbd> Camera</span><span><kbd>P</kbd> Pause / resume</span></div>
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
      {kind === 'report' && <Comparison pass={pass} startOver={startOver} />}
      {kind === 'help' && <><Guide/><button className="af-btn af-primary" onClick={close}>Got it</button></>}
      {kind === 'reset' && <>
        <h2 id="af-modal-title">Reset this flight?</h2>
        <p>This clears the current spray map and returns the drone to the start with a full tank.</p>
        <div className="af-dialog-actions">
          <button className="af-btn" onClick={close}>Cancel</button>
          <button className="af-btn af-confirm" onClick={() => startOver(pass.assist)}>Reset flight</button>
        </div>
      </>}
    </dialog>
  );
}
