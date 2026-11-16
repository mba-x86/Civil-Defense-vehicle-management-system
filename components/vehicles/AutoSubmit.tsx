'use client';

import { useRef } from 'react';

/** GET filter form that applies a select change immediately; the search box applies on Enter. */
export function AutoSubmit({ children, className, label }: { children: React.ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} method="get" role="search" aria-label={label} className={className}
      onChange={e => { if ((e.target as HTMLElement).tagName === 'SELECT') ref.current?.requestSubmit(); }}>
      {children}
    </form>
  );
}
