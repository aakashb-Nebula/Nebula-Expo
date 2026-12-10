/**
 * A display window plays all its sound through the speaker the admin chose for it (audioRouting.ts). The setting comes
 * with the show state, so a change on the /audio page moves this window's sound at once; the admin's test command plays
 * this display's test sound; a speaker plugged in or out is looked up again.
 */
import { useEffect, useRef } from 'react';
import type { ShowClient } from './showClient';
import { applyRouting, install, screenTone, testTone, type AudioRouting } from './audioRouting';

export function useAudioRouting(client: ShowClient, screen: string, enabled = true) {
  const snapAudio = (client.snap as { audio?: AudioRouting } | null)?.audio ?? null;
  // off (Phase 6 on the laptop page): the page's sound stays on the laptop's own device, like its Phase 0
  const audio = enabled ? snapAudio : null;
  const key = audio ? JSON.stringify(audio) : '';
  const cfg = useRef(audio);
  cfg.current = audio;

  useEffect(() => {
    if (enabled) install(window);
  }, [enabled]);

  useEffect(() => {
    if (!cfg.current) return;
    void applyRouting(cfg.current, screen);
    // a speaker plugged in or out: find the device again (it may have come back)
    const md = navigator.mediaDevices;
    const again = () => void applyRouting(cfg.current, screen);
    md?.addEventListener?.('devicechange', again);
    return () => md?.removeEventListener?.('devicechange', again);
  }, [key, screen]);

  useEffect(
    () =>
      client.onCommand((c) => {
        if (!enabled || c.command !== 'audio-test' || (c.screen !== 'all' && c.screen !== screen)) return;
        const { beeps, freq } = screenTone(screen);
        void testTone(beeps, freq).catch(() => {});
      }),
    [client, screen, enabled],
  );
}
