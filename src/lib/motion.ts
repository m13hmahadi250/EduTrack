import type { Transition, Variants } from 'motion/react';

/**
 * EduTrack Bangladesh — Unified Royal Motion Design System
 *
 * Timing Philosophy (inspired by Apple, Linear, Stripe, Vercel):
 * - Micro-interactions (button taps, icon swaps, dropdowns): 120–180ms
 * - Standard UI transitions (tabs, modals, panels, route entrance): 180–320ms
 * - Section reveals on scroll: 340–420ms with subtle GPU-only transform + opacity
 * - Zero sluggish animations, zero scroll hijacking, strict `prefers-reduced-motion` support
 */

export const ROYAL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const CRISP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const ROYAL_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

export const SOFT_SPRING: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 28,
  mass: 0.9,
};

export const MICRO_TRANSITION: Transition = {
  duration: 0.16,
  ease: ROYAL_EASE,
};

export const STANDARD_TRANSITION: Transition = {
  duration: 0.24,
  ease: ROYAL_EASE,
};

export const SECTION_TRANSITION: Transition = {
  duration: 0.38,
  ease: ROYAL_EASE,
};

export const VIEWPORT_REVEAL = {
  once: true,
  amount: 0.12 as const,
};

export const pageEnterVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.26, ease: ROYAL_EASE },
  },
};

export const tabPanelVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: ROYAL_EASE },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: CRISP_EASE },
  },
};

export const dropdownVariants: Variants = {
  hidden: { opacity: 0, y: 6, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.17, ease: ROYAL_EASE },
  },
  exit: {
    opacity: 0,
    y: 4,
    scale: 0.98,
    transition: { duration: 0.13, ease: CRISP_EASE },
  },
};

export const modalBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } },
};

export const modalDialogVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 12 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.22, ease: ROYAL_EASE },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 8,
    transition: { duration: 0.15, ease: CRISP_EASE },
  },
};

export const sectionRevealVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SECTION_TRANSITION,
  },
};

export const staggerListVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.03,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: ROYAL_EASE },
  },
};
