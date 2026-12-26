import { createPortal } from 'react-dom';
import { todayStr } from '../utils';
import './christmas.css';

/** Christmas on staff Today: a snowy banner and a fiddling Santa. It retires
 *  itself after this day; delete this file and its css any time after. */
const LAST_DAY = '2026-12-31';

const FLAKES = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 37 + 5) % 100}%`,
  animationDuration: `${3 + (i % 5) * 0.7}s`,
  animationDelay: `-${(i * 0.53).toFixed(2)}s`,
  fontSize: `${8 + (i % 3) * 3}px`,
}));

export function Christmas() {
  if (todayStr() > LAST_DAY) return null;
  return (
    <>
      <div className="xmas-banner">
        <div className="xmas-snow" aria-hidden="true">
          {FLAKES.map((style, i) => <span key={i} style={style}>❄</span>)}
        </div>
        <div className="xmas-words">🎄 Merry Christmas 🎄</div>
      </div>
      {/* On <body>: a fixed box inside a glass card would not stay in the corner. */}
      {createPortal(<Santa />, document.body)}
    </>
  );
}

function Santa() {
  return (
    <svg className="xmas-santa" viewBox="0 0 120 150" aria-hidden="true">
      {/* boots, legs, coat, belt */}
      <path d="M40 130h16v12H34q0-10 6-12zM68 130h16q6 2 6 12H68z" fill="#1f2937" />
      <path d="M42 112h14v22H42zM68 112h14v22H68z" fill="#991b1b" />
      <path d="M36 66q26-14 52 0l8 52H28z" fill="#c81e1e" />
      <path d="M28 112h68v8H28zM58 66h8v48h-8z" fill="#fff" />
      <path d="M31 94h62v8H31z" fill="#1f2937" />
      <rect x="55" y="93" width="14" height="10" rx="2" fill="none" stroke="#f5c542" strokeWidth="2.5" />
      {/* head, beard, hat */}
      <g className="xmas-head">
        <circle cx="62" cy="42" r="18" fill="#f2c4a0" />
        <path d="M44 44q0 34 18 36 18-2 18-36-8 10-18 10t-18-10z" fill="#fff" />
        <path d="M51 50q6-6 11 0 5-6 11 0-5 5-11 1-6 4-11-1z" fill="#eee" />
        <path d="M53 39q3-3 6 0M66 39q3-3 6 0" stroke="#1f2937" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="62.5" cy="46" r="3.5" fill="#e58a7a" />
        <path d="M43 30q4-28 30-26 18 3 22 26-12-10-15-4z" fill="#c81e1e" />
        <rect x="42" y="25" width="41" height="9" rx="4.5" fill="#fff" />
        <circle cx="95" cy="31" r="6" fill="#fff" />
      </g>
      {/* violin under the chin, left hand on the neck */}
      <g transform="translate(76 68) rotate(-16)">
        <path d="M0-9q10-4 14 3 4-2 9 0 9 1 9 7t-9 8q-5 2-9 0-4 6-14 2-6-10 0-20z" fill="#a0521d" stroke="#5b2c0e" strokeWidth="1.5" />
        <path d="M14 0h30" stroke="#2b1608" strokeWidth="4" />
        <circle cx="45" cy="0" r="3.5" fill="#5b2c0e" />
        <path d="M5 1h38" stroke="#eee" strokeWidth="0.8" />
      </g>
      <path d="M88 76q18 8 22-10" stroke="#c81e1e" strokeWidth="10" fill="none" strokeLinecap="round" />
      <circle cx="110" cy="62" r="6" fill="#166534" />
      {/* bowing arm, hand and bow move together */}
      <g className="xmas-bow">
        <path d="M40 76q-6 26 20 16" stroke="#a31515" strokeWidth="11" fill="none" strokeLinecap="round" />
        <path d="M58 95L100 55" stroke="#3f1d0b" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M61 97L102 57" stroke="#f5f5f4" strokeWidth="1.2" />
        <circle cx="61" cy="92" r="6.5" fill="#166534" />
      </g>
      <text className="xmas-note" x="6" y="52">♪</text>
      <text className="xmas-note xmas-note-2" x="104" y="34">♫</text>
    </svg>
  );
}
