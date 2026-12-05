import { useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useI18n } from '../../i18n';
import { useTheme } from '../../theme/ThemeContext';
import './theme-toggle.css';

const RAYS = [
  [12, 1, 12, 3.5],
  [12, 20.5, 12, 23],
  [1, 12, 3.5, 12],
  [20.5, 12, 23, 12],
  [4.2, 4.2, 6, 6],
  [18, 18, 19.8, 19.8],
  [4.2, 19.8, 6, 18],
  [18, 6, 19.8, 4.2],
];

const STARS: [number, number, string, number, number, number, string][] = [
  [1, 2, '.03s', 17, 8, 0.6, '10deg'],
  [4, -2, '.06s', 15, 16, 1.3, '-15deg'],
  [7.5, 4.5, '.09s', 9.5, 2.5, 0.5, '20deg'],
  [2, 9, '.12s', 18, 7, 1.1, '-8deg'],
  [10.5, 1, '.15s', 5.5, 8, 0.7, '15deg'],
  [5, 12, '.18s', 14, -1, 0.45, '-20deg'],
  [0.5, 16, '.21s', 17.5, 1, 1.4, '5deg'],
  [8.5, -1.5, '.24s', 11.5, 7.5, 0.55, '25deg'],
  [15, 0.5, '.27s', 2, 17.5, 0.8, '-12deg'],
  [19.5, -1, '.3s', -0.5, 9, 1, '8deg'],
];

export function ThemeToggle() {
  const { t } = useI18n();
  const { theme, toggle } = useTheme();
  const [showLabel, setShowLabel] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setShowLabel(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShowLabel(false), 1500);

    const rect = event.currentTarget.getBoundingClientRect();
    toggle(rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  return (
    <div className="theme-toggle-wrap">
      <span className={`theme-toggle-label${showLabel ? ' show' : ''}`}>
        {theme === 'dark' ? t('toggle.dark') : t('toggle.light')}
      </span>
      <button
        type="button"
        onClick={onClick}
        aria-label={t('toggle.theme')}
        title={t('toggle.theme')}
        className="theme-toggle-btn"
      >
        <div className={`theme-icon-wrap${theme === 'dark' ? ' is-dark' : ''}`}>
          <svg
            className="theme-icon-svg"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            overflow="visible"
            aria-hidden
          >
            <defs>
              <path
                id="tt-sparkle"
                d="M0,-1.5 C0.12,-0.35 0.35,-0.12 1.5,0 C0.35,0.12 0.12,0.35 0,1.5 C-0.12,0.35 -0.35,0.12 -1.5,0 C-0.35,-0.12 -0.12,-0.35 0,-1.5 Z"
              />
            </defs>
            <g className="crescent-group">
              <circle className="toggle-circle" cx="12" cy="12" r="5.5" />
              <circle className="eclipse-circle" cx="12" cy="12" r="5.5" />
            </g>
            <g className="sun-rays">
              {RAYS.map(([x1, y1, x2, y2], i) => (
                <line
                  key={i}
                  style={{ '--stg': `${i * 0.02}s` } as CSSProperties}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                />
              ))}
            </g>
            {STARS.map(([x, y, sd, dx, dy, fs, frot], i) => (
              <use
                key={i}
                href="#tt-sparkle"
                className="moon-star"
                x={x}
                y={y}
                style={
                  {
                    '--sd': sd,
                    '--dx': dx,
                    '--dy': dy,
                    '--fs': fs,
                    '--frot': frot,
                  } as CSSProperties
                }
              />
            ))}
          </svg>
        </div>
      </button>
    </div>
  );
}
