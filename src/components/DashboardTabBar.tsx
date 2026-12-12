import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pin } from 'lucide-react';
import { ROYAL_SPRING } from '../lib/motion';

export interface DashboardTabItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tourId?: string;
  buttonId?: string;
  pinned?: boolean;
  badgeCount?: number;
}

interface DashboardTabBarProps {
  tabs: DashboardTabItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  layoutId: string;
  ariaLabel?: string;
  containerId?: string;
}

const DashboardTabBar = memo(function DashboardTabBar({
  tabs,
  activeTab,
  onSelectTab,
  layoutId,
  ariaLabel = 'Dashboard navigation',
  containerId,
}: DashboardTabBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollBounds = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 6);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollBounds();

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    const handleScroll = () => updateScrollBounds();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateScrollBounds()) : null;

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('scroll', handleScroll, { passive: true });
    resizeObserver?.observe(el);
    window.addEventListener('resize', updateScrollBounds);

    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('scroll', handleScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateScrollBounds);
    };
  }, [updateScrollBounds, tabs.length]);

  useEffect(() => {
    const activeBtn = tabRefs.current[activeTab];
    const container = scrollRef.current;
    if (!activeBtn || !container) return;
    if (container.scrollWidth <= container.clientWidth) return;

    activeBtn.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [activeTab]);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -220 : 220,
      behavior: 'smooth',
    });
  };

  return (
    <div
      id={containerId}
      className="relative w-full max-w-full rounded-full liquid-glass-dashboard-dock p-1.5 sm:p-2 transition-colors duration-200 overflow-hidden"
    >
      {canScrollLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 bottom-0 w-12 z-10 rounded-l-full bg-gradient-to-r from-white/95 via-white/75 to-transparent dark:from-[#0C1427]/95 dark:via-[#0C1427]/75 dark:to-transparent"
          />
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label="Scroll navigation left"
            className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full liquid-glass-control border flex items-center justify-center text-[#0B132B] dark:text-slate-100 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-all cursor-pointer active:scale-95"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </>
      )}

      <nav
        ref={scrollRef}
        aria-label={ariaLabel}
        className={`relative flex items-center overflow-x-auto scroll-smooth rounded-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] ${
          canScrollLeft ? 'pl-9' : ''
        } ${canScrollRight ? 'pr-9' : ''}`}
      >
        <div className="flex items-center min-w-full w-max justify-between gap-0.5">
          {tabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const prevIsActive = idx > 0 && tabs[idx - 1].id === activeTab;
            const showDivider = idx > 0 && !isActive && !prevIsActive;

            return (
              <React.Fragment key={tab.id}>
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    className={`h-4 w-px shrink-0 mx-0.5 transition-opacity duration-200 ${
                      showDivider
                        ? 'bg-slate-300/75 dark:bg-slate-600/50 opacity-100'
                        : 'bg-transparent opacity-0'
                    }`}
                  />
                )}
                <button
                  ref={(node) => {
                    tabRefs.current[tab.id] = node;
                  }}
                  type="button"
                  id={tab.buttonId}
                  data-tour-id={tab.tourId}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative min-h-[40px] flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full font-sans font-bold text-xs uppercase not-italic tracking-[0.055em] whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/60 ${
                    isActive
                      ? 'text-white'
                      : 'text-[#0B132B]/90 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-white hover:bg-blue-500/[0.06] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={layoutId}
                      transition={ROYAL_SPRING}
                      className="absolute inset-0 rounded-full liquid-glass-active-tab pointer-events-none"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      strokeWidth={isActive ? 2.25 : 1.9}
                    />
                    <span className="font-sans font-bold text-xs">{tab.label}</span>
                    {tab.pinned && (
                      <Pin
                        className={`w-3 h-3 shrink-0 rotate-[45deg] ${
                          isActive
                            ? 'text-amber-300 fill-amber-300'
                            : 'text-amber-500 fill-amber-500'
                        }`}
                      />
                    )}
                    {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                      <span
                        className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums ${
                          isActive
                            ? 'bg-white/25 text-white'
                            : 'bg-[#0D5BFF] text-white'
                        }`}
                      >
                        {tab.badgeCount}
                      </span>
                    )}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </nav>

      {canScrollRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-12 z-10 rounded-r-full bg-gradient-to-l from-white/95 via-white/75 to-transparent dark:from-[#0C1427]/95 dark:via-[#0C1427]/75 dark:to-transparent"
          />
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label="Scroll navigation right"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full liquid-glass-control border flex items-center justify-center text-[#0B132B] dark:text-slate-100 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-all cursor-pointer active:scale-95"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
});

export default DashboardTabBar;
