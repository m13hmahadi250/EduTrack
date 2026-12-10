import React, { memo, useEffect, useRef } from 'react';

interface AmbientBackgroundProps {
  /**
   * 'default'   — Full-depth asymmetric left-navy / right-mist-blue orbital lighting for landing & public pages.
   * 'dashboard' — Calmer atmospheric glow for dense Student, Tutor, and Admin workspaces.
   * 'auth'      — Elevated spotlight framing for Login, Signup, and Reset Password pages.
   */
  variant?: 'default' | 'dashboard' | 'auth';
}

/**
 * AmbientBackground
 *
 * High-performance, scroll-linked orbital ambient lighting system.
 * - Left side: deeper dark navy & royal blue circular light fields.
 * - Right side: softer sky, mist, and ice blue circular light fields.
 * - Uses passive scroll listeners + requestAnimationFrame updating CSS custom properties
 *   directly on the DOM container (zero React re-renders during scroll).
 * - Drives subtle circular orbital paths (`cos`/`sin`), slow rotation (`rotate`), and
 *   gentle scale breathing exclusively via GPU-composited transforms.
 * - Automatically pauses when the browser tab is hidden (`visibilitychange`), scales
 *   motion on low-power devices (`hardwareConcurrency <= 4`), and disables motion under
 *   `prefers-reduced-motion: reduce`.
 */
const AmbientBackground = memo(function AmbientBackground({
  variant = 'default',
}: AmbientBackgroundProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined') return;

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const isLowPowerDevice =
      typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency <= 4;

    let rafId: number | null = null;
    let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;

    const applyStaticNeutral = () => {
      el.style.setProperty('--ambient-p', '0');
      el.style.setProperty('--ambient-lx', '0px');
      el.style.setProperty('--ambient-ly', '0px');
      el.style.setProperty('--ambient-lrot', '0deg');
      el.style.setProperty('--ambient-lscale', '1');
      el.style.setProperty('--ambient-mlx', '0px');
      el.style.setProperty('--ambient-mly', '0px');
      el.style.setProperty('--ambient-mlrot', '0deg');
      el.style.setProperty('--ambient-mlscale', '1');
      el.style.setProperty('--ambient-rx', '0px');
      el.style.setProperty('--ambient-ry', '0px');
      el.style.setProperty('--ambient-rrot', '0deg');
      el.style.setProperty('--ambient-rscale', '1');
      el.style.setProperty('--ambient-mx', '0px');
      el.style.setProperty('--ambient-my', '0px');
      el.style.setProperty('--ambient-mrot', '0deg');
      el.style.setProperty('--ambient-mscale', '1');
      el.style.setProperty('--ambient-by', '0px');
    };

    const updateScrollVars = () => {
      rafId = null;
      if (isTabHidden) return;

      if (motionQuery?.matches) {
        applyStaticNeutral();
        return;
      }

      const rawScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);
      const maxScroll = Math.max(
        1,
        (document.documentElement?.scrollHeight || 0) - window.innerHeight
      );
      const p = Math.min(1, rawScrollY / maxScroll);
      const isMobile = window.innerWidth < 768;
      const damping = isMobile ? 0.48 : isLowPowerDevice ? 0.68 : 1;

      // Subtle orbital arc angles driven smoothly by scroll progress
      const angleL = p * Math.PI * 1.4;
      const angleR = p * Math.PI * 1.55 + 0.45;
      const angleML = p * Math.PI * 1.2 + 0.8;
      const angleMR = p * Math.PI * 1.3 + 1.25;

      // Left dark-navy orb: clockwise orbital arc + slow rotation + soft scale breath
      const lx = Math.sin(angleL) * 44 * damping;
      const ly = ((1 - Math.cos(angleL)) * 22 - p * 54) * damping;
      const lrot = p * 44 * damping;
      const lscale = 1 + Math.sin(p * Math.PI) * 0.065 * damping;

      // Mid-left supporting royal-navy orb: counter-orbital drift + gentle rotation
      const mlx = Math.cos(angleML) * 34 * damping;
      const mly = (Math.sin(angleML) * 26 - p * 82) * damping;
      const mlrot = p * -36 * damping;
      const mlscale = 1 + Math.sin(p * Math.PI * 1.1) * 0.055 * damping;

      // Right soft light/mist-blue orb: counter-clockwise orbital arc + slow rotation
      const rx = Math.sin(angleR) * -46 * damping;
      const ry = ((1 - Math.cos(angleR)) * 24 - p * 60) * damping;
      const rrot = p * -48 * damping;
      const rscale = 1 + Math.sin(p * Math.PI * 0.95) * 0.075 * damping;

      // Mid-right supporting mist/ice-blue orb: harmonic circular drift + slow rotation
      const mx = Math.cos(angleMR) * -36 * damping;
      const my = (Math.sin(angleMR) * 24 - p * 88) * damping;
      const mrot = p * 40 * damping;
      const mscale = 1 + Math.sin(p * Math.PI * 1.05) * 0.06 * damping;

      const by = p * -36 * damping;

      el.style.setProperty('--ambient-p', p.toFixed(4));
      el.style.setProperty('--ambient-lx', `${lx.toFixed(1)}px`);
      el.style.setProperty('--ambient-ly', `${ly.toFixed(1)}px`);
      el.style.setProperty('--ambient-lrot', `${lrot.toFixed(2)}deg`);
      el.style.setProperty('--ambient-lscale', lscale.toFixed(4));

      el.style.setProperty('--ambient-mlx', `${mlx.toFixed(1)}px`);
      el.style.setProperty('--ambient-mly', `${mly.toFixed(1)}px`);
      el.style.setProperty('--ambient-mlrot', `${mlrot.toFixed(2)}deg`);
      el.style.setProperty('--ambient-mlscale', mlscale.toFixed(4));

      el.style.setProperty('--ambient-rx', `${rx.toFixed(1)}px`);
      el.style.setProperty('--ambient-ry', `${ry.toFixed(1)}px`);
      el.style.setProperty('--ambient-rrot', `${rrot.toFixed(2)}deg`);
      el.style.setProperty('--ambient-rscale', rscale.toFixed(4));

      el.style.setProperty('--ambient-mx', `${mx.toFixed(1)}px`);
      el.style.setProperty('--ambient-my', `${my.toFixed(1)}px`);
      el.style.setProperty('--ambient-mrot', `${mrot.toFixed(2)}deg`);
      el.style.setProperty('--ambient-mscale', mscale.toFixed(4));

      el.style.setProperty('--ambient-by', `${by.toFixed(1)}px`);
    };

    const scheduleUpdate = () => {
      if (isTabHidden || rafId !== null) return;
      rafId = window.requestAnimationFrame(updateScrollVars);
    };

    const handleVisibilityChange = () => {
      isTabHidden = document.hidden;
      if (isTabHidden && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!isTabHidden) {
        scheduleUpdate();
      }
    };

    updateScrollVars();

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleMotionChange = () => updateScrollVars();
    if (motionQuery) {
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', handleMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(handleMotionChange);
      }
    }

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === 'function') {
          motionQuery.removeEventListener('change', handleMotionChange);
        } else if (typeof motionQuery.removeListener === 'function') {
          motionQuery.removeListener(handleMotionChange);
        }
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-ambient-variant={variant}
      className="edutrack-ambient-bg fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Center pearl clarity veil & subtle architectural depth */}
      <div className="ambient-mesh-backdrop absolute inset-0" />
      <div className="ambient-dot-grid absolute inset-0" />

      {/* LEFT SIDE: Deeper Dark Navy / Royal Blue circular orbital glow */}
      <div className="ambient-glow-left absolute -top-[14%] -left-[16%] w-[68vw] max-w-[820px] h-[68vw] max-h-[820px] rounded-full" />

      {/* MID-LEFT SUPPORTING: Secondary Royal Navy & Sapphire orbital aura */}
      <div className="ambient-glow-mid-left absolute top-[40%] -left-[18%] w-[60vw] max-w-[740px] h-[60vw] max-h-[740px] rounded-full" />

      {/* RIGHT SIDE: Softer Light Blue / Sky / Mist Blue circular orbital glow */}
      <div className="ambient-glow-right absolute -top-[12%] -right-[15%] w-[70vw] max-w-[860px] h-[70vw] max-h-[860px] rounded-full" />

      {/* MID-RIGHT SUPPORTING: Delicate Mist Blue & Ice Blue orbital aura */}
      <div className="ambient-glow-mid-right absolute top-[46%] -right-[16%] w-[62vw] max-w-[760px] h-[62vw] max-h-[760px] rounded-full" />

      {/* Lower scroll-reactive asymmetric horizon whisper */}
      <div className="ambient-glow-lower absolute inset-x-0 bottom-[-10%] h-[50vh]" />
    </div>
  );
});

export default AmbientBackground;
