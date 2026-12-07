"use client";

import { useState } from "react";
import { CourtArt } from "@/components/court-art";
import { ErrorBanner, Spinner } from "@/components/ui";
import { friendlyError } from "@/lib/errors";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Sport } from "@/lib/types";

export function SportsManager({ initial }: { initial: Sport[] }) {
  const [sports, setSports] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);

  async function toggle(sport: Sport) {
    setBusyId(sport.id);
    setError(null);
    const { error } = await getBrowserClient().from("sports").update({ is_active: !sport.is_active }).eq("id", sport.id);
    setBusyId(null);
    if (error) setError(friendlyError(error));
    else setSports((list) => list.map((s) => (s.id === sport.id ? { ...s, is_active: !s.is_active } : s)));
  }

  async function saveDescription(sport: Sport) {
    const description = (drafts[sport.id] ?? sport.description ?? "").trim() || null;
    setBusyId(sport.id);
    setError(null);
    const { error } = await getBrowserClient().from("sports").update({ description }).eq("id", sport.id);
    setBusyId(null);
    if (error) return setError(friendlyError(error));
    setSports((list) => list.map((s) => (s.id === sport.id ? { ...s, description } : s)));
    setDrafts(({ [sport.id]: _, ...rest }) => rest);
    setSaved(sport.id);
    window.setTimeout(() => setSaved(null), 2500);
  }

  return (
    <div className="mt-6 space-y-4">
      {error && <ErrorBanner message={error} />}
      {sports.map((sport) => {
        const draft = drafts[sport.id];
        const dirty = draft !== undefined && draft.trim() !== (sport.description ?? "");
        return (
          <div key={sport.id} className="panel flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
            <CourtArt slug={sport.slug} className={`h-16 w-28 shrink-0 ${sport.is_active ? "text-gold" : "text-navy-600"}`} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-3xl font-bold">{sport.name}</h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    sport.is_active ? "border-gold/50 text-gold" : "border-navy-600 text-mist"
                  }`}
                >
                  {sport.is_active ? "Taking bookings" : "Disabled"}
                </span>
              </div>
              <label htmlFor={`desc-${sport.id}`} className="sr-only">
                {sport.name} description
              </label>
              <div className="mt-3 flex gap-2">
                <input
                  id={`desc-${sport.id}`}
                  className="input py-2 text-sm"
                  maxLength={160}
                  placeholder="Short description shown on the home page"
                  value={draft ?? sport.description ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [sport.id]: e.target.value }))}
                />
                {dirty && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => saveDescription(sport)}>
                    Save
                  </button>
                )}
                {saved === sport.id && !dirty && <span className="self-center text-sm text-gold">Saved</span>}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={sport.is_active}
              onClick={() => toggle(sport)}
              disabled={busyId === sport.id}
              className={`btn ${sport.is_active ? "btn-secondary" : "btn-primary"} shrink-0`}
            >
              {busyId === sport.id && <Spinner />}
              {sport.is_active ? "Disable bookings" : "Enable bookings"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
