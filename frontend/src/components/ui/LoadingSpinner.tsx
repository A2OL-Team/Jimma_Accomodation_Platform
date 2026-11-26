import React from 'react';

export function LoadingSpinner({
  label = 'Loading...',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center gap-3 py-8 text-sm text-zinc-600 ${className}`}
    >
      <span
        aria-hidden="true"
        className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-700 border-t-transparent"
      />
      <span>{label}</span>
    </div>
  );
}
