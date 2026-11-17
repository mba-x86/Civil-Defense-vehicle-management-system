'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useFieldState } from '@/components/FormShell';
import type { Workshop } from '@/lib/types';

function In({ name, label, dir, placeholder, type = 'text' }: { name: string; label: string; dir?: 'ltr'; placeholder?: string; type?: string }) {
  const f = useFieldState(name);
  return (
    <div className="fld">
      <label className="lbl" htmlFor={`f-${name}`}>{label}<span className="req" aria-hidden="true"> *</span></label>
      <input id={`f-${name}`} name={name} type={type} className="in" dir={dir} required defaultValue={f.value ?? ''} placeholder={placeholder} aria-invalid={f.error ? true : undefined} />
      {f.error && <span className="err">{f.error}</span>}
    </div>
  );
}

/** Pick a workshop from the directory or register a new one; a workshop always carries a phone and an address. */
export function WorkshopFields({ workshops, initial = '', label = 'الورشة' }: { workshops: Workshop[]; initial?: string; label?: string }) {
  const field = useFieldState('workshop_id');
  const [sel, setSel] = useState(field.value ?? initial);
  const cur = workshops.find(w => w.id === sel);
  return (
    <>
      <div className="fld">
        <label className="lbl" htmlFor="f-workshop_id">{label} <span className="xs">(اختياري)</span></label>
        {/* Submitted through a hidden input: React resets form controls after an action, the state survives. */}
        <input type="hidden" name="workshop_id" value={sel} />
        <select id="f-workshop_id" className="in" value={sel} onChange={e => setSel(e.target.value)}>
          <option value="">بدون ورشة</option>
          {workshops.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          <option value="new">+ ورشة جديدة…</option>
        </select>
        {field.error && <span className="err">{field.error}</span>}
      </div>
      {cur && (
        <dl className="ws-card">
          <div><dt>الهاتف</dt><dd><a href={`tel:${cur.phone.replace(/\s/g, '')}`} dir="ltr">{cur.phone}</a></dd></div>
          <div><dt>العنوان</dt><dd>{cur.address}</dd></div>
        </dl>
      )}
      {sel === 'new' && (
        <div className="ws-new">
          <In name="ws_name" label="اسم الورشة" placeholder="مثال: ورشة الخليل المركزية" />
          <div className="grid-2">
            <In name="ws_phone" label="رقم الهاتف" dir="ltr" type="tel" placeholder="022 222 2222" />
            <In name="ws_address" label="العنوان" placeholder="المدينة، الشارع، معلم قريب" />
          </div>
          <span className="xs">تُحفظ الورشة في دليل الورشات لاستخدامها لاحقاً. <Link href="/workshops">دليل الورشات</Link></span>
        </div>
      )}
    </>
  );
}
