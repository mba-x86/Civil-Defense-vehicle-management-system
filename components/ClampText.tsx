'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/** Long text clamped to `lines`; shows a toggle only when the text actually overflows. */
export function ClampText({ text, lines = 2 }: { text: string; lines?: number }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check); ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);
  return (
    <div className="clamp">
      <p ref={ref} className={`clamp-t${open ? '' : ' is-clamped'}`} style={{ WebkitLineClamp: open ? undefined : lines }}>{text}</p>
      {(overflows || open) && (
        <button type="button" className="clamp-b" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'عرض أقل' : 'عرض الوصف كاملاً'}</button>
      )}
    </div>
  );
}
