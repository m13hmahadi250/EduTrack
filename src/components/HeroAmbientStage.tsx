import React, { memo } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

interface HeroAmbientStageProps {
  /** Optional ref to the Hero section wrapper */
  containerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * HeroAmbientStage
 *
 * Understated, refined side-lit ambient composition for the EduTrack Bangladesh Hero.
 * - Left side: soft, muted light navy-blue circular aura.
 * - Right side: slightly deeper, darker navy-blue circular aura.
 * - Center: predominantly pearl-white / soft off-white veil so typography stays razor sharp.
 * - Scroll-linked via motion/react (`useScroll` window `scrollY` + `useSpring` + `useTransform`)
 *   using strictly GPU-composited `x`, `y`, `rotate`, and `scale` transforms.
 * - Fully respects `prefers-reduced-motion` (`useReducedMotion`).
 */
const HeroAmbientStage = memo(function HeroAmbientStage(_props: HeroAmbientStageProps) {
  const prefersReducedMotion = useReducedMotion();

  const { scrollY } = useScroll();
  const rawHeroProgress = useTransform(scrollY, [0, 1100], [0, 1]);

  // Smooth damped spring so scroll-linked orbital motion feels effortless and understated
  const smoothProgress = useSpring(rawHeroProgress, {
    stiffness: 60,
    damping: 24,
    mass: 0.6,
  });

  // Left Muted Light Navy Orb: slow clockwise rotation + gentle orbital arc + subtle scale
  const leftRotate = useTransform(smoothProgress, [0, 1], [0, 30]);
  const leftX = useTransform(smoothProgress, [0, 0.5, 1], [0, 22, 6]);
  const leftY = useTransform(smoothProgress, [0, 0.5, 1], [0, 20, 48]);
  const leftScale = useTransform(smoothProgress, [0, 0.5, 1], [1, 1.045, 1.015]);

  // Right Deeper Dark Navy Orb: gentle counter-clockwise rotation + orbital drift
  const rightRotate = useTransform(smoothProgress, [0, 1], [0, -34]);
  const rightX = useTransform(smoothProgress, [0, 0.5, 1], [0, -24, -8]);
  const rightY = useTransform(smoothProgress, [0, 0.5, 1], [0, 24, 52]);
  const rightScale = useTransform(smoothProgress, [0, 0.5, 1], [1, 1.055, 1.02]);

  // Whisper-soft supporting orbital ring
  const ringRotate = useTransform(smoothProgress, [0, 1], [-8, 18]);
  const ringScale = useTransform(smoothProgress, [0, 1], [1, 1.035]);
  const bridgeX = useTransform(smoothProgress, [0, 1], [-10, 14]);
  const bridgeY = useTransform(smoothProgress, [0, 1], [0, 28]);

  return (
    <div
      aria-hidden="true"
      data-testid="hero-ambient-stage"
      className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* LEFT SIDE: Soft, muted light navy-blue orbital ambient light */}
      <motion.div
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotate: leftRotate,
                x: leftX,
                y: leftY,
                scale: leftScale,
              }
        }
        className="absolute -top-32 -left-36 sm:-top-36 sm:-left-32 lg:-left-28 w-[440px] h-[440px] sm:w-[600px] sm:h-[600px] lg:w-[700px] lg:h-[700px] rounded-full opacity-[0.28] dark:opacity-[0.26] blur-[88px] sm:blur-[104px] will-change-transform"
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background:
              'radial-gradient(circle at 38% 38%, rgba(68, 108, 178, 0.56) 0%, rgba(112, 150, 212, 0.34) 30%, rgba(168, 198, 240, 0.14) 56%, rgba(219, 234, 254, 0.04) 76%, transparent 94%), radial-gradient(circle at 68% 66%, rgba(96, 138, 204, 0.26) 0%, rgba(186, 210, 244, 0.08) 44%, transparent 76%)',
          }}
        />
      </motion.div>

      {/* RIGHT SIDE: Slightly deeper, darker navy-blue orbital ambient light */}
      <motion.div
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotate: rightRotate,
                x: rightX,
                y: rightY,
                scale: rightScale,
              }
        }
        className="absolute -top-28 -right-36 sm:-top-32 sm:-right-32 lg:-right-24 w-[460px] h-[460px] sm:w-[620px] sm:h-[620px] lg:w-[740px] lg:h-[740px] rounded-full opacity-[0.26] dark:opacity-[0.34] blur-[90px] sm:blur-[108px] will-change-transform"
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background:
              'radial-gradient(circle at 62% 38%, rgba(14, 30, 68, 0.62) 0%, rgba(20, 43, 96, 0.42) 30%, rgba(36, 68, 136, 0.20) 56%, rgba(118, 150, 206, 0.06) 76%, transparent 94%), radial-gradient(circle at 32% 66%, rgba(25, 52, 114, 0.30) 0%, rgba(68, 104, 174, 0.10) 44%, transparent 76%)',
          }}
        />
      </motion.div>

      {/* FAINT SECONDARY LAYER 1: Subtle cool pearl-mist bridge */}
      <motion.div
        style={
          prefersReducedMotion
            ? undefined
            : {
                x: bridgeX,
                y: bridgeY,
              }
        }
        className="hidden sm:block absolute top-[46%] left-[28%] w-[460px] h-[460px] lg:w-[560px] lg:h-[560px] rounded-full opacity-[0.12] dark:opacity-[0.12] blur-[108px] will-change-transform"
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background:
              'radial-gradient(circle at 48% 48%, rgba(132, 168, 224, 0.36) 0%, rgba(196, 218, 248, 0.14) 48%, transparent 80%)',
          }}
        />
      </motion.div>

      {/* FAINT SECONDARY LAYER 2: Ultra-delicate rotating orbital light arc */}
      <motion.div
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotate: ringRotate,
                scale: ringScale,
              }
        }
        className="hidden md:block absolute -top-16 left-1/2 -translate-x-1/2 w-[940px] h-[940px] lg:w-[1180px] lg:h-[1180px] rounded-full opacity-[0.24] dark:opacity-[0.16] will-change-transform"
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background:
              'conic-gradient(from 210deg at 50% 50%, rgba(74, 114, 184, 0.12) 0deg, transparent 80deg, rgba(20, 43, 96, 0.15) 172deg, transparent 256deg, rgba(112, 150, 212, 0.10) 326deg, rgba(74, 114, 184, 0.12) 360deg)',
            maskImage: 'radial-gradient(closest-side, transparent 70%, black 82%, transparent 95%)',
            WebkitMaskImage:
              'radial-gradient(closest-side, transparent 70%, black 82%, transparent 95%)',
            filter: 'blur(34px)',
          }}
        />
      </motion.div>

      {/* PREDOMINANTLY PEARL-WHITE CENTER VEIL: Guarantees understated serenity & high text contrast */}
      <div
        className="absolute inset-0 dark:opacity-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 56% at 48% 30%, rgba(252, 253, 255, 0.86) 0%, rgba(250, 252, 255, 0.44) 56%, transparent 86%)',
        }}
      />
    </div>
  );
});

export default HeroAmbientStage;
