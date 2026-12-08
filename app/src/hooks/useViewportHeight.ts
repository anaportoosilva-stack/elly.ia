import { useEffect, useRef, useState } from 'react';

/**
 * Tracks mobile virtual keyboard visibility and updates `--elly-dvh` + `--elly-vv-top`
 * cleanly without triggering scroll/resize oscillation loops on iOS Safari / PWA.
 *
 * CRITICAL iOS PWA Rules:
 * - On scrollable screens (`lockViewport = false`, e.g. Perfil, Histórias, Personagens),
 *   NEVER call `window.scrollTo(0, 0)` and NEVER listen to `visualViewport.scroll`,
 *   otherwise iOS Safari fights the forced scroll while bringing focused inputs into view,
 *   causing violent screen shaking/trembling.
 * - Inside locked full-height chat views (`lockViewport = true`), iOS Safari opens the
 *   keyboard by BOTH shrinking `visualViewport.height` AND shifting `visualViewport.offsetTop`.
 *   Updating `--elly-dvh` AND `--elly-vv-top` on a `position: fixed` chat shell keeps the
 *   header and composer pinned cleanly above the virtual keyboard with zero black void.
 */
export function useViewportHeight(lockViewport = false): { isKeyboardOpen: boolean } {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastHeightRef = useRef<number>(-1);
  const lastTopRef = useRef<number>(-1);

  useEffect(() => {
    const applyViewportMetrics = () => {
      rafRef.current = null;
      const vv = window.visualViewport;
      const innerH = Math.max(window.innerHeight, 1);

      if (vv) {
        const roundedHeight = Math.max(200, Math.round(vv.height));
        const roundedTop = Math.max(0, Math.round(vv.offsetTop));
        const heightDiff = innerH - roundedHeight;
        const ratio = roundedHeight / innerH;
        const keyboardLikelyOpen =
          window.innerWidth < 1024 && heightDiff > 130 && ratio < 0.84;

        setIsKeyboardOpen((prev) => (prev === keyboardLikelyOpen ? prev : keyboardLikelyOpen));

        if (lockViewport) {
          if (Math.abs(roundedHeight - lastHeightRef.current) >= 1) {
            lastHeightRef.current = roundedHeight;
            document.documentElement.style.setProperty('--elly-dvh', `${roundedHeight}px`);
          }
          if (Math.abs(roundedTop - lastTopRef.current) >= 1) {
            lastTopRef.current = roundedTop;
            document.documentElement.style.setProperty('--elly-vv-top', `${roundedTop}px`);
          }
        } else {
          if (lastHeightRef.current !== -1) {
            lastHeightRef.current = -1;
            document.documentElement.style.setProperty('--elly-dvh', '100dvh');
          }
          if (lastTopRef.current !== 0) {
            lastTopRef.current = 0;
            document.documentElement.style.setProperty('--elly-vv-top', '0px');
          }
        }
      } else {
        document.documentElement.style.setProperty('--elly-dvh', '100dvh');
        document.documentElement.style.setProperty('--elly-vv-top', '0px');
        setIsKeyboardOpen(false);
      }
    };

    const scheduleUpdate = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(applyViewportMetrics);
    };

    const preventGestureZoom = (e: Event) => {
      e.preventDefault();
    };

    applyViewportMetrics();
    window.visualViewport?.addEventListener('resize', scheduleUpdate);
    if (lockViewport) {
      window.visualViewport?.addEventListener('scroll', scheduleUpdate);
    }
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('orientationchange', scheduleUpdate);
    document.addEventListener('gesturestart', preventGestureZoom, { passive: false });

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      if (lockViewport) {
        window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
      }
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      document.removeEventListener('gesturestart', preventGestureZoom);
    };
  }, [lockViewport]);

  return { isKeyboardOpen };
}
