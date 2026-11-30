import { ECI } from '../../content/nebulaContent';

/**
 * The official ECI film as ONE video element for the whole session. The homepage starts loading it; Discover ECI
 * moves this same element into its page, so the film is downloaded and decoded once, its first frame is ready, and
 * a remount (React StrictMode, leaving and coming back) never creates a second player or a second download.
 */
let el: HTMLVideoElement | null = null;
let pendingPause: number | null = null;

export function eciFilm(): HTMLVideoElement {
  if (!el) {
    el = document.createElement('video');
    el.preload = 'auto';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.src = ECI.assets.video; // with preload=auto this starts buffering at once, attached or not
  }
  return el;
}

/** start buffering the film's opening (homepage); harmless if it is already loaded */
export function warmEciFilm() {
  eciFilm();
}

/** attach to a page: cancels a pause scheduled by an immediate unmount (StrictMode), so playback is not restarted */
export function claimEciFilm(host: HTMLElement): HTMLVideoElement {
  const v = eciFilm();
  if (pendingPause !== null) {
    window.clearTimeout(pendingPause);
    pendingPause = null;
  }
  if (v.parentElement !== host) host.appendChild(v);
  return v;
}

/** detach: paused only if the page has really gone (not remounted within the same tick) */
export function releaseEciFilm(host: HTMLElement) {
  const v = el;
  if (!v) return;
  pendingPause = window.setTimeout(() => {
    pendingPause = null;
    if (v.parentElement === host) {
      v.pause();
      host.removeChild(v);
    }
  }, 0);
}
