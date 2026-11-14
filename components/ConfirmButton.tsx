'use client';

import { useState } from 'react';

/** Two-step button: the first click asks for confirmation, the second submits the surrounding form. */
export function ConfirmButton({ label, confirmText, confirmLabel, className = 'btn btn-s' }: {
  label: string; confirmText: string; confirmLabel: string; className?: string;
}) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" className={className} onClick={() => setAsk(true)}>{label}</button>;
  return (
    <span className="jact" role="group" aria-label={confirmText}>
      <span className="sub">{confirmText}</span>
      <button type="submit" className="btn btn-d">{confirmLabel}</button>
      <button type="button" className="btn btn-s" onClick={() => setAsk(false)}>تراجع</button>
    </span>
  );
}
