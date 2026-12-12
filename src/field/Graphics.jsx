import { LENGTH, SWATH } from './pass.js';

const symbols = {
  play: <path fill="currentColor" d="m6 4 13 8-13 8z" />,
  pause: <path strokeWidth="4" d="M8 5v14m8-14v14" />,
  back: <path d="M20 12H4m7-7-7 7 7 7" />,
  reset: <path d="M3 10a9 9 0 1 1 1.4 7M3 4v6h6" />,
  help: <><circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 0 1 6 0c0 2.5-3 2.1-3 5m0 3v.1" /></>,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  camera: <path d="M5 7h2l2-3h6l2 3h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z" />,
  wind: <path d="M3 8h9a3 3 0 1 0-3-3M2 12h17a2.6 2.6 0 1 0-2.6-2.6M4 16h10a2.5 2.5 0 1 1-2.5 2.5" />,
  target: <><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></>,
  drop: <path d="M12 2C9 7 5 10.7 5 14a7 7 0 0 0 14 0c0-3.3-4-7-7-12Z M8.5 14a3.5 3.5 0 0 0 3.5 3.5" />,
  field: <path d="M4 4h16v16H4Z M4 12l8-8m-8 15L19 4m-7 16 8-8" />,
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  left: <path d="M20 12H4m7-7-7 7 7 7" />,
  right: <path d="M4 12h16m-7-7 7 7-7 7" />,
  spray: <path d="M3 4h18M9 4v4h6V4m-8 8-1 2m-2 4-1 2m9-8v2m0 4v2m5-8 1 2m2 4 1 2" />,
  chart: <path d="M3 4v16h18M7 15v-4m5 4V6m5 9V9" />,
  logo: <path fill="currentColor" stroke="none" d="M1 19 12 1l11 18h-7l-4-7-4 7H1Zm8 2h6v2H9z" />,
};

export function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{symbols[name]}</svg>;
}

// The horizontal axis is distance along the pass. Exaggerate the lateral
// axis so small gaps between the spray and the lane stay visible on a phone.
export function SprayMap({ pass, compare = false }) {
  const x = d => d * 360 / LENGTH;
  const y = offset => 54 + offset * 4.5;
  const width = SWATH * 4.5;
  const route = craft => 'M0 54' + craft.track.map(t => 'L' + x(t.d).toFixed(2) + ' ' + y(t.x).toFixed(2)).join('');
  const { track } = pass.pilot;
  const id = compare ? 'review-rows' : 'spray-rows';
  return (
    <svg className="af-map" viewBox="0 0 360 108" preserveAspectRatio={compare ? 'xMidYMid meet' : 'none'} role="img" aria-label={compare ? 'Manual and assisted flight paths relative to the centerline' : 'Spray deposited along the target lane, from left to right'}>
      <defs>
        <pattern id={id} width="36" height="9" patternUnits="userSpaceOnUse">
          <rect width="36" height="9" fill="#1d3026" />
          <path d="M0 7h36" stroke="#2b4434" strokeWidth="2.5"/>
        </pattern>
      </defs>
      <rect width="360" height="108" fill={'url(#' + id + ')'} />
      {[90, 180, 270].map(pos => <path key={pos} d={'M' + pos + ' 0v108'} stroke="#bcd3b6" strokeOpacity=".25" strokeDasharray="3 4"/>)}
      <rect y={54 - width / 2} width="360" height={width} fill="#b6ef85" fillOpacity=".16" />
      {!compare && <path fill="#61dbea" fillOpacity=".79" d={track.map((s, index) => {
        if (!s.spray) return '';
        const start = x(track[index - 1]?.d ?? 0);
        return 'M' + start.toFixed(2) + ' ' + (y(s.offset) - width / 2).toFixed(2) + 'H' + x(s.d).toFixed(2) + 'v' + width + 'H' + start.toFixed(2) + 'Z';
      }).join('')} />}
      <path d="M0 42.75h360M0 65.25h360" stroke="#cefa89" strokeWidth="1.5" />
      <path d="M0 54h360" stroke="white" strokeDasharray="6 6" opacity=".72" />
      {compare ? <>
        <path d={route(pass.recording.pilot)} stroke="#ffa27e" strokeWidth="2.6" fill="none"/>
        <path d={route(pass.pilot)} stroke="#c7f36b" strokeWidth="2.6" fill="none"/>
      </> : (
        <g transform={'translate(' + Math.min(350, Math.max(10, x(pass.distance))) + ' ' + y(pass.pilot.x) + ')'}>
          <path d="M-7-8 9 0-7 8l3-8Z" fill="#fff" stroke="#12241d" strokeWidth="1.6" strokeLinejoin="round"/>
        </g>
      )}
    </svg>
  );
}
