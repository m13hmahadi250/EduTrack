import React from 'react';

export default function BeautifulSkeleton() {
  return (
    <div
      className="min-h-screen bg-transparent p-4 sm:p-6"
      id="beautiful-skeleton-loader"
      role="status"
      aria-label="Loading workspace"
    >
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* Top simulated Header skeleton */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-blue-100/70 dark:border-blue-900/35">
          <div className="space-y-3">
            <div className="h-6 w-52 edutrack-shimmer rounded-full" />
            <div className="h-3.5 w-72 max-w-full edutrack-shimmer rounded-full opacity-80" />
          </div>
          <div className="h-10 w-36 edutrack-shimmer rounded-xl" />
        </div>

        {/* Stat / Bento Card Layout grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="royal-surface p-6 rounded-3xl space-y-4"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 edutrack-shimmer rounded-2xl shrink-0" />
                <div className="space-y-2.5 flex-grow">
                  <div className="h-4 w-1/2 edutrack-shimmer rounded-full" />
                  <div className="h-3 w-1/3 edutrack-shimmer rounded-full opacity-75" />
                </div>
              </div>
              <div className="pt-2 space-y-2.5">
                <div className="h-3 w-full edutrack-shimmer rounded-full opacity-70" />
                <div className="h-3 w-4/5 edutrack-shimmer rounded-full opacity-60" />
              </div>
            </div>
          ))}
        </div>

        {/* Main Workspace Panel Skeleton */}
        <div className="royal-surface p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="h-5 w-44 edutrack-shimmer rounded-full" />
            <div className="h-8 w-28 edutrack-shimmer rounded-xl opacity-80" />
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-4 pt-2">
              {[1, 2, 3, 4].map((j) => (
                <div key={j} className="h-4 edutrack-shimmer rounded-full col-span-1 opacity-85" />
              ))}
            </div>
            <div className="h-px bg-blue-100/70 dark:bg-blue-900/35" />
            {[1, 2, 3].map((row) => (
              <div key={row} className="grid grid-cols-4 gap-4 py-1.5">
                {[1, 2, 3, 4].map((j) => (
                  <div key={j} className="h-3.5 edutrack-shimmer rounded-full col-span-1 opacity-65" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
