'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { AlertGroup } from '@/lib/domain';

/** Bell with a count; opens the list of vehicles whose documents or service need attention. */
export function AlertsMenu({ groups }: { groups: AlertGroup[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const critical = groups.filter(g => g.level === 'expired').length;
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <>
      <button type="button" className={`bell${critical ? ' hot' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog"
        aria-label={groups.length ? `التنبيهات: ${groups.length} مركبة، منها ${critical} حرجة` : 'لا تنبيهات'}>
        <Icon name="bell" size={20} />
        {groups.length > 0 && <span className="bell-n">{groups.length > 99 ? '99+' : groups.length}</span>}
      </button>
      <dialog ref={ref} className="modal apop" aria-labelledby="h-apop" onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div className="msheet-h">
          <span className="msheet-u"><b id="h-apop">التنبيهات</b><span>{groups.length ? `${groups.length} مركبة · ${critical} حرجة` : 'لا شيء يحتاج انتباه'}</span></span>
          <button type="button" className="btn btn-t btn-i" onClick={() => setOpen(false)} aria-label="إغلاق"><Icon name="x" /></button>
        </div>
        {groups.length === 0 ? (
          <p className="empty-s"><Icon name="check" size={18} />كل الوثائق سارية ولا صيانة دورية مستحقة.</p>
        ) : (
          <ul className="apop-l">
            {groups.map(g => (
              <li key={g.vehicleId}>
                <Link href={`/vehicles/${g.vehicleId}`} className={`apop-i lv-${g.level}`}>
                  <bdi className="code">{g.code}</bdi>
                  <span className="apop-t">{g.items.map(i => <span key={i.kind} className={i.level === 'expired' ? 'dt-bad' : 'dt-warn'}>{i.short}</span>)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="apop-f"><Link href="/reports" className="xs">التقارير</Link><Link href="/#alerts" className="xs">عرض في لوحة التحكم</Link></div>
      </dialog>
    </>
  );
}
