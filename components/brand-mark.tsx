/** Small Smash Orbit mark: a shuttle on a gold orbit, for the header and favicon. */
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <circle cx="20" cy="20" r="19" fill="#0C1A3A" />
      <ellipse cx="20" cy="20" rx="15" ry="6.5" fill="none" stroke="#EAB43C" strokeWidth="2" transform="rotate(-28 20 20)" />
      <path d="M20 11.5 L24.5 22 H15.5 Z" fill="#FFFFFF" />
      <circle cx="20" cy="25" r="3" fill="#FFFFFF" />
      <circle cx="32.6" cy="12.6" r="1.8" fill="#EAB43C" />
    </svg>
  );
}
