import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef } from 'react';

import type { Clock } from '@/lib/clock';

/** A clip that hasn't loaded after this long counts as failed. */
const LOAD_TIMEOUT_MS = 15_000;

/**
 * One 30 s preview for a turn. It starts loading on mount, so mounting it with the
 * ready card preloads the clip. `onFail` fires once if it errors or never loads.
 * Audio pauses whenever the turn clock isn't running (pause button, app in background).
 * The player is released when the component unmounts.
 * With `autoplay`, the clip starts by itself once it has loaded and the clock is running
 * (a party round, where the clock starts for everyone at once).
 */
export function useClip(url: string | null, clock: Clock, onFail: () => void, autoplay = false) {
  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const failRef = useRef(onFail);
  const failed = useRef(false);

  useEffect(() => {
    failRef.current = onFail;
  });

  useEffect(() => {
    const fail = () => {
      if (failed.current) return;
      failed.current = true;
      failRef.current();
    };
    if (status.error) {
      fail();
      return;
    }
    if (status.isLoaded) return;
    const t = setTimeout(fail, LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [status.error, status.isLoaded]);

  useEffect(() => {
    if (clock.status !== 'running') player.pause();
  }, [clock.status, player]);

  const autoplayed = useRef(false);
  const ready = status.isLoaded && !status.error;
  useEffect(() => {
    if (!autoplay || autoplayed.current || !ready || clock.status !== 'running') return;
    autoplayed.current = true;
    player.play();
  }, [autoplay, ready, clock.status, player]);

  /** Play from where it stopped, or from the top once it has finished. */
  const play = () => {
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.25)) {
      player.seekTo(0).catch(() => {});
    }
    player.play();
  };
  const toggle = () => (status.playing ? player.pause() : play());

  return { player, status, play, toggle, ready };
}
