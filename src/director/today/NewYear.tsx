import { todayStr } from '../utils';
import './newYear.css';

/** Happy New Year on staff Today: a midnight banner with fireworks and gold
 *  confetti. It retires itself after this day, with the Auld Lang Syne season;
 *  delete this file and its css any time after. */
const LAST_DAY = '2027-01-07';

const COLORS = ['#f2c14e', '#ffffff', '#8fb8ff', '#ff9ec4'];

const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37 + 5) % 100}%`,
  background: COLORS[i % COLORS.length],
  animationDuration: `${3.5 + (i % 5) * 0.7}s`,
  animationDelay: `-${(i * 0.53).toFixed(2)}s`,
}));

const BURSTS = [
  { left: '10%', top: '38%', color: '#f2c14e', animationDelay: '0s' },
  { left: '88%', top: '34%', color: '#8fb8ff', animationDelay: '-1.1s' },
  { left: '24%', top: '72%', color: '#ff9ec4', animationDelay: '-2.1s' },
  { left: '76%', top: '74%', color: '#f2c14e', animationDelay: '-2.8s' },
];

export function NewYear() {
  if (todayStr() > LAST_DAY) return null;
  return (
    <div className="ny-banner">
      <div aria-hidden="true">
        {BURSTS.map((style, i) => (
          <svg key={i} className="ny-burst" style={style} viewBox="-20 -20 40 40">
            {Array.from({ length: 12 }, (_, r) => (
              <path key={r} d="M0-8V-17" transform={`rotate(${r * 30})`} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ))}
          </svg>
        ))}
        {CONFETTI.map((style, i) => <span key={i} className="ny-confetti" style={style} />)}
      </div>
      <div className="ny-words">🎆 Happy New Year 🎆</div>
    </div>
  );
}
