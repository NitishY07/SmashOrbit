/**
 * Top-down court markings, drawn to real proportions.
 * Football: 105 × 68 m. Badminton: 13.4 × 6.1 m. Pickleball: 44 × 20 ft.
 */

type Props = { slug: string; className?: string; animate?: boolean; delayMs?: number };

// Line thickness stays 1.5px at any size. "vector-effect" isn't inherited,
// so it's applied to every line through the court-lines class in globals.css.
const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  className: "court-lines",
};

function Football() {
  return (
    <svg viewBox="-3 -3 111 74" className="block h-full w-full max-h-full max-w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g {...stroke}>
        <rect x="0" y="0" width="105" height="68" />
        <line x1="52.5" y1="0" x2="52.5" y2="68" />
        <circle cx="52.5" cy="34" r="9.15" />
        <rect x="0" y="13.84" width="16.5" height="40.32" />
        <rect x="88.5" y="13.84" width="16.5" height="40.32" />
        <rect x="0" y="24.84" width="5.5" height="18.32" />
        <rect x="99.5" y="24.84" width="5.5" height="18.32" />
        <path d="M16.5 26.7 A9.15 9.15 0 0 1 16.5 41.3" />
        <path d="M88.5 26.7 A9.15 9.15 0 0 0 88.5 41.3" />
      </g>
      <g fill="currentColor">
        <circle cx="52.5" cy="34" r="0.7" />
        <circle cx="11" cy="34" r="0.6" />
        <circle cx="94" cy="34" r="0.6" />
      </g>
    </svg>
  );
}

function Badminton() {
  return (
    <svg viewBox="-0.4 -0.4 14.2 6.9" className="block h-full w-full max-h-full max-w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g {...stroke}>
        <rect x="0" y="0" width="13.4" height="6.1" />
        <line x1="0" y1="0.46" x2="13.4" y2="0.46" />
        <line x1="0" y1="5.64" x2="13.4" y2="5.64" />
        <line x1="4.72" y1="0" x2="4.72" y2="6.1" />
        <line x1="8.68" y1="0" x2="8.68" y2="6.1" />
        <line x1="0.76" y1="0" x2="0.76" y2="6.1" />
        <line x1="12.64" y1="0" x2="12.64" y2="6.1" />
        <line x1="0" y1="3.05" x2="4.72" y2="3.05" />
        <line x1="8.68" y1="3.05" x2="13.4" y2="3.05" />
        <line x1="6.7" y1="-0.3" x2="6.7" y2="6.4" strokeDasharray="3 3" />
      </g>
    </svg>
  );
}

function Pickleball() {
  return (
    <svg viewBox="-1.5 -1.5 47 23" className="block h-full w-full max-h-full max-w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g {...stroke}>
        <rect x="0" y="0" width="44" height="20" />
        <line x1="15" y1="0" x2="15" y2="20" />
        <line x1="29" y1="0" x2="29" y2="20" />
        <line x1="0" y1="10" x2="15" y2="10" />
        <line x1="29" y1="10" x2="44" y2="10" />
        <line x1="22" y1="-1" x2="22" y2="21" strokeDasharray="3 3" />
      </g>
    </svg>
  );
}

function Generic() {
  return (
    <svg viewBox="-2 -2 64 34" className="block h-full w-full max-h-full max-w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g {...stroke}>
        <rect x="0" y="0" width="60" height="30" />
        <line x1="30" y1="0" x2="30" y2="30" />
        <circle cx="30" cy="15" r="5" />
      </g>
    </svg>
  );
}

export function CourtArt({ slug, className = "", animate = false, delayMs = 0 }: Props) {
  const Art = slug === "football" ? Football : slug === "badminton" ? Badminton : slug === "pickleball" ? Pickleball : Generic;
  return (
    <div
      className={`${animate ? "court-sweep" : ""} ${className}`}
      style={animate ? { animationDelay: `${delayMs}ms` } : undefined}
    >
      <Art />
    </div>
  );
}
