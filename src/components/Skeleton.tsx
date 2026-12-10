import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => {
  return (
    <div
      className={`edutrack-shimmer rounded ${className}`}
      aria-hidden="true"
    />
  );
};

export const TutorSkeleton = () => (
  <div className="royal-surface rounded-3xl p-6 sm:p-7 space-y-5">
    <div className="flex items-center space-x-4">
      <Skeleton className="w-16 h-16 rounded-2xl shrink-0" />
      <div className="space-y-2.5 flex-grow">
        <Skeleton className="h-5 w-3/4 rounded-lg" />
        <Skeleton className="h-3.5 w-1/2 rounded-lg opacity-75" />
      </div>
    </div>
    <div className="flex gap-2">
      <Skeleton className="h-7 w-20 rounded-full" />
      <Skeleton className="h-7 w-20 rounded-full" />
      <Skeleton className="h-7 w-16 rounded-full" />
    </div>
    <div className="pt-4 border-t border-blue-100/70 dark:border-blue-900/35 flex justify-between items-center">
      <Skeleton className="h-4 w-24 rounded-lg" />
      <Skeleton className="h-9 w-28 rounded-xl" />
    </div>
  </div>
);
