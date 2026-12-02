const STEPS = ["Date", "Time", "Your details", "Pay"];

export function StepIndicator({ current }: { current: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Booking progress">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                done
                  ? "bg-gold text-navy-950"
                  : active
                    ? "border-2 border-gold text-gold"
                    : "border border-navy-600 text-mist"
              }`}
            >
              {n}
            </span>
            <span className={`hidden sm:inline ${active ? "font-semibold text-chalk" : "text-mist"}`}>{label}</span>
            {n < STEPS.length && <span className="h-px w-4 bg-navy-600 sm:w-8" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
