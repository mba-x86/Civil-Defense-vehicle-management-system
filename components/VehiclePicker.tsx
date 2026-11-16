'use client';

import { useEffect, useMemo, useState } from 'react';
import { useFieldState } from '@/components/FormShell';
import { Icon } from '@/components/Icon';
import { toAsciiDigits } from '@/lib/schemas';

export type PickVehicle = { id: string; code: string; plate: string | null; type: string; station: string; stationId: string; status: 'ready' | 'out_of_service' };

// Arabic-insensitive matching: hamza/alef forms, taa marbuta, alef maqsura, tashkeel, Arabic-Indic digits.
const norm = (s: string) => toAsciiDigits(s.toLowerCase())
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064A').replace(/[-\s]/g, '');
const short = (station: string) => station.replace(/^مركز\s+/, '');

/** Searchable, station-filtered single vehicle choice. Submits `name` as a hidden input. */
export function VehiclePicker({ name, vehicles, initial, busy, onChange }: { name: string; vehicles: PickVehicle[]; initial?: string; busy: number; onChange?: (id: string) => void }) {
  const field = useFieldState(name);
  const [selected, setSelected] = useState<string>(field.value ?? (vehicles.some(v => v.id === initial) ? initial! : ''));
  useEffect(() => { onChange?.(selected); }, [selected, onChange]);
  const [q, setQ] = useState('');
  const [station, setStation] = useState('');

  const stations = useMemo(() => {
    const m = new Map<string, { id: string; name: string; n: number }>();
    for (const v of vehicles) {
      const s = m.get(v.stationId) ?? { id: v.stationId, name: short(v.station), n: 0 };
      s.n++; m.set(v.stationId, s);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [vehicles]);

  const shown = useMemo(() => {
    const t = norm(q.trim());
    return vehicles.filter(v => (!station || v.stationId === station)
      && (!t || norm(`${v.code} ${v.plate ?? ''} ${v.type} ${v.station}`).includes(t)));
  }, [vehicles, q, station]);

  const cur = vehicles.find(v => v.id === selected);

  return (
    <div className="fld">
      <span className="lbl" id={`${name}-l`}>المركبة<span className="req" aria-hidden="true"> *</span></span>
      <input type="hidden" name={name} value={selected} />
      {cur ? (
        <div className="vp-sel">
          <span className="vp-ic"><Icon name="truck" size={20} /></span>
          <span className="vp-m">
            <bdi className="vp-code">{cur.code}</bdi>
            <span className="xs">{cur.type} · {cur.station}{cur.plate ? <> · <bdi>{cur.plate}</bdi></> : null}</span>
          </span>
          <button type="button" className="btn btn-s btn-sm" onClick={() => setSelected('')}>تغيير</button>
        </div>
      ) : (
        <div className={`vp${field.error ? ' vp-err' : ''}`}>
          <div className="vp-search">
            <Icon name="search" size={18} />
            <input className="vp-q" type="search" value={q} onChange={e => setQ(e.target.value)} autoComplete="off"
              placeholder="ابحث برقم المركبة أو اللوحة أو النوع" aria-label="بحث عن مركبة" />
          </div>
          {stations.length > 1 && (
            <div className="vp-chips" role="group" aria-label="تصفية حسب المركز">
              <button type="button" className={`vp-chip${station === '' ? ' on' : ''}`} aria-pressed={station === ''} onClick={() => setStation('')}>الكل <span>{vehicles.length}</span></button>
              {stations.map(s => (
                <button key={s.id} type="button" className={`vp-chip${station === s.id ? ' on' : ''}`} aria-pressed={station === s.id} onClick={() => setStation(s.id)}>{s.name} <span>{s.n}</span></button>
              ))}
            </div>
          )}
          <div className="vp-list" role="radiogroup" aria-labelledby={`${name}-l`}>
            {shown.length === 0 ? (
              <p className="empty-s"><Icon name="search" size={18} />لا مركبات مطابقة.</p>
            ) : shown.map(v => (
              <label key={v.id} className="vp-opt">
                <input type="radio" name={`${name}-pick`} value={v.id} onChange={() => { setSelected(v.id); setQ(''); }} />
                <bdi className="vp-code">{v.code}</bdi>
                <span className="vp-meta"><span>{v.type}</span><span className="xs">{v.station}{v.plate ? <> · <bdi>{v.plate}</bdi></> : null}</span></span>
                {v.status === 'out_of_service' && <span className="badge b-bad">خارج الخدمة</span>}
              </label>
            ))}
          </div>
          {busy > 0 && <p className="vp-note xs">{busy} {busy === 1 ? 'مركبة في الصيانة حالياً ولا تظهر هنا' : 'مركبات في الصيانة حالياً ولا تظهر هنا'}.</p>}
        </div>
      )}
      {field.error && <span className="err">{field.error}</span>}
    </div>
  );
}
