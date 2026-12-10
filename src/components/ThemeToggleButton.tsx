import React, { memo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { ROYAL_EASE } from '../lib/motion';

interface ThemeToggleButtonProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
  className?: string;
  size?: 'sm' | 'md';
  id?: string;
}

/**
 * Refined Theme Toggle Button with smooth Sun/Moon morph rotation.
 * Pairs with html.theme-transitioning for a flicker-free atmosphere shift.
 */
const ThemeToggleButton = memo(function ThemeToggleButton({
  theme,
  onToggle,
  className = '',
  size = 'md',
  id,
}: ThemeToggleButtonProps) {
  const isDark = theme === 'dark';
  const dimClass = size === 'sm' ? 'w-9 h-9 rounded-xl' : 'w-10 h-10 rounded-xl';
  const iconClass = size === 'sm' ? 'w-[17px] h-[17px]' : 'w-[18px] h-[18px]';

  return (
    <motion.button
      id={id}
      type="button"
      onClick={onToggle}
      whileTap={{ scale: 0.92 }}
      transition={{ duration: 0.14, ease: ROYAL_EASE }}
      className={`relative inline-flex items-center justify-center shrink-0 border transition-colors duration-200 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/40 ${dimClass} ${
        isDark
          ? 'bg-[#162240]/90 hover:bg-[#1E2E54] border-blue-400/20 text-amber-300 shadow-[0_2px_10px_-2px_rgba(251,191,36,0.18)]'
          : 'bg-white/85 hover:bg-blue-50/90 border-blue-200/75 text-slate-600 hover:text-[#0D5BFF] shadow-[0_2px_10px_-3px_rgba(13,91,255,0.14)]'
      } ${className}`}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-pressed={isDark}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.span
            key="sun-icon"
            initial={{ opacity: 0, rotate: -70, scale: 0.65 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 70, scale: 0.65 }}
            transition={{ duration: 0.18, ease: ROYAL_EASE }}
            className="flex items-center justify-center"
          >
            <Sun className={iconClass} />
          </motion.span>
        ) : (
          <motion.span
            key="moon-icon"
            initial={{ opacity: 0, rotate: 70, scale: 0.65 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: -70, scale: 0.65 }}
            transition={{ duration: 0.18, ease: ROYAL_EASE }}
            className="flex items-center justify-center"
          >
            <Moon className={iconClass} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
});

export default ThemeToggleButton;
