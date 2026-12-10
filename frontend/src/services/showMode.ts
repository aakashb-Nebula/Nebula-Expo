/**
 * Whether the show runs on the sector decks (the default of start/Nebula.bat): every phase is the visitor's sector deck,
 * not a film made for the visitor's organisation, so the visitor-facing text speaks of the industry. Asked once per page
 * load (the mode only changes when the backend is restarted); false until known or when the backend is unreachable.
 */
import { useEffect, useState } from 'react';
import { backendApiUrl } from './backendUrl';

let known: boolean | null = null;
let asking: Promise<boolean> | null = null;

function ask(): Promise<boolean> {
  if (!asking) {
    asking = fetch(backendApiUrl('/api/v1/show/state'))
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => (known = !!s?.decks?.sector))
      .catch(() => {
        asking = null; // try again on the next page that asks
        return false;
      });
  }
  return asking;
}

export function useSectorDecks(): boolean {
  const [on, setOn] = useState<boolean>(known ?? false);
  useEffect(() => {
    let live = true;
    void ask().then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  return on;
}
