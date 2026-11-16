'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { VehiclePicker, type PickVehicle } from '@/components/VehiclePicker';
import { KIND_META, LETTER_META, letterKind, formatDate } from '@/lib/domain';
import type { SendLetter } from '@/lib/queries';

/** Vehicle choice plus the letters of that vehicle that are not yet attached to a maintenance order. */
export function SendFields({ vehicles, letters, initialVehicle, initialLetter, busy }: {
  vehicles: PickVehicle[]; letters: SendLetter[]; initialVehicle?: string; initialLetter?: string; busy: number;
}) {
  const [vehicle, setVehicle] = useState(initialVehicle ?? '');
  const [letter, setLetter] = useState(initialLetter ?? '');
  const onVehicle = useCallback((id: string) => { setVehicle(id); setLetter(cur => (letters.some(l => l.id === cur && l.vehicle_id === id) ? cur : '')); }, [letters]);
  const mine = useMemo(() => letters.filter(l => l.vehicle_id === vehicle), [letters, vehicle]);
  const chosen = mine.find(l => l.id === letter);
  return (
    <>
      <VehiclePicker name="vehicle_id" vehicles={vehicles} initial={initialVehicle} busy={busy} onChange={onVehicle} />
      {vehicle && (
        <div className="fld">
          <label className="lbl" htmlFor="f-letter_id">الكتاب المرتبط <span className="xs">(اختياري)</span></label>
          <select id="f-letter_id" name="letter_id" className="in" value={letter} onChange={e => setLetter(e.target.value)}>
            <option value="">بدون كتاب</option>
            {mine.map(l => (
              <option key={l.id} value={l.id}>{KIND_META[letterKind(l)].short} · {l.number ? `رقم ${l.number} · ` : ''}{l.subject} ({LETTER_META[l.status].label} · {formatDate(l.letter_date)})</option>
            ))}
          </select>
          {mine.length === 0 && <span className="xs">لا كتب لهذه المركبة بعد. <Link href={`/letters/new?vehicle=${vehicle}`}>إضافة كتاب</Link></span>}
          {chosen?.status === 'pending' && <span className="err" role="status">لم يُرد على هذا الكتاب بعد. يمكنك المتابعة، لكن الأصل انتظار الرد قبل الإرسال.</span>}
        </div>
      )}
    </>
  );
}
