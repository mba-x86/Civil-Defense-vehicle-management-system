'use client';

import { useState } from 'react';

const fmt = new Intl.DateTimeFormat('ar-PS-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Native date input (value stays ISO yyyy-mm-dd) plus an unambiguous Arabic readout,
 * because the browser renders the field in the OS locale (often mm/dd/yyyy).
 */
export function DateInput({ id, name, defaultValue, className = 'in', invalid, describedBy, min }: {
  id: string; name: string; defaultValue?: string; className?: string; invalid?: boolean; describedBy?: string; min?: string;
}) {
  const [v, setV] = useState(defaultValue ?? '');
  const readout = v ? fmt.format(new Date(v + 'T00:00:00Z')) : '';
  return (
    <span className="date-w">
      <input id={id} name={name} type="date" dir="ltr" className={`${className} in-date`} defaultValue={defaultValue} min={min}
        aria-invalid={invalid || undefined} aria-describedby={[describedBy, readout && `${id}-r`].filter(Boolean).join(' ') || undefined}
        onChange={e => setV(e.target.value)}
        onClick={e => { try { (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { /* picker unsupported */ } }} />
      {readout && <span id={`${id}-r`} className="date-r">{readout}</span>}
    </span>
  );
}
