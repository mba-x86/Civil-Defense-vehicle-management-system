import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { LEVEL_BADGE, STATUS_META, runMeta, statusMeta, docLevel, docNote, todayISO, type VehicleStatus } from '@/lib/domain';
import { getStations, getTypes } from '@/lib/queries';
import { createClient } from '@/lib/supabase/server';
import type { VehicleRow } from '@/lib/types';

export const metadata = { title: 'المركبات' };
const PAGE = 15;
const STATUSES: VehicleStatus[] = ['ready', 'maintenance', 'out_of_service'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function VehiclesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  // Strip characters that have meaning inside a PostgREST or() filter or an ILIKE pattern.
  const q = one(sp.q).replace(/[,()%*_\\]/g, ' ').trim().slice(0, 60);
  const type = UUID.test(one(sp.type)) ? one(sp.type) : '';
  const station = UUID.test(one(sp.station)) ? one(sp.station) : '';
  const status = STATUSES.includes(one(sp.status) as VehicleStatus) ? (one(sp.status) as VehicleStatus) : '';
  const run = one(sp.run) === '1' ? '1' : one(sp.run) === '0' ? '0' : '';
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const supabase = await createClient();
  let query = supabase.from('vehicles').select('*, vehicle_types(name), stations(name)', { count: 'exact' }).order('code').range((page - 1) * PAGE, page * PAGE - 1);
  if (q) query = query.or(`code.ilike.%${q}%,plate.ilike.%${q}%,make.ilike.%${q}%,model.ilike.%${q}%`);
  if (type) query = query.eq('type_id', type);
  if (station) query = query.eq('station_id', station);
  if (status) query = query.eq('status', status);
  if (run) query = query.eq('is_running', run === '1');

  const [{ data, count, error }, types, stations] = await Promise.all([query, getTypes(), getStations()]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as VehicleRow[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const today = todayISO();
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set('q', q); if (type) u.set('type', type); if (station) u.set('station', station); if (status) u.set('status', status); if (run) u.set('run', run);
    if (p > 1) u.set('page', String(p));
    const s = u.toString();
    return s ? `/vehicles?${s}` : '/vehicles';
  };
  const filtered = !!(q || type || station || status || run);

  return (
    <>
      <div className="ph">
        <div><h1>المركبات</h1><p className="sub">{total} مركبة{filtered ? ' مطابقة' : ''}</p></div>
        <div className="acts"><Link className="btn btn-p" href="/vehicles/new"><Icon name="plus" />إضافة مركبة</Link></div>
      </div>

      <section className="card">
        <form className="fbar" method="get" role="search" aria-label="بحث وتصفية المركبات">
          <div className="fld" style={{ flex: '2 1 220px' }}>
            <label className="lbl" htmlFor="q">بحث</label>
            <input id="q" name="q" className="in" defaultValue={q} placeholder="رقم المركبة، اللوحة، الماركة…" />
          </div>
          <div className="fld" style={{ flex: '1 1 160px' }}>
            <label className="lbl" htmlFor="type">النوع</label>
            <select id="type" name="type" className="in" defaultValue={type}><option value="">الكل</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </div>
          <div className="fld" style={{ flex: '1 1 160px' }}>
            <label className="lbl" htmlFor="station">المركز</label>
            <select id="station" name="station" className="in" defaultValue={station}><option value="">الكل</option>{stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
          <div className="fld" style={{ flex: '1 1 140px' }}>
            <label className="lbl" htmlFor="status">الحالة</label>
            <select id="status" name="status" className="in" defaultValue={status}><option value="">الكل</option>{STATUSES.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</select>
          </div>
          <div className="fld" style={{ flex: '1 1 130px' }}>
            <label className="lbl" htmlFor="run">التشغيل</label>
            <select id="run" name="run" className="in" defaultValue={run}><option value="">الكل</option><option value="1">عاملة</option><option value="0">متوقفة</option></select>
          </div>
          <div className="acts"><button className="btn btn-p" type="submit"><Icon name="search" />تطبيق</button>{filtered && <Link className="btn btn-s" href="/vehicles">مسح</Link>}</div>
        </form>

        {rows.length === 0 ? (
          <div className="empty">
            <Icon name="truck" size={28} />
            <strong>{filtered ? 'لا نتائج مطابقة' : 'لم تُضف مركبات بعد'}</strong>
            {filtered ? <Link className="btn btn-s" href="/vehicles">مسح التصفية</Link> : <Link className="btn btn-p" href="/vehicles/new">إضافة أول مركبة</Link>}
          </div>
        ) : (
          <div className="vlist" role="list" aria-label="قائمة المركبات">
            <div className="vrow vhead" aria-hidden="true">{['المركبة', 'النوع / المركز', 'الحالة', 'التأمين', 'الترخيص', 'الصيانة القادمة', ''].map((h, i) => <span key={i}>{h}</span>)}</div>
            {rows.map(v => {
              const ins = docLevel(v.insurance_expiry, today), lic = docLevel(v.license_expiry, today), svc = docLevel(v.next_service_date, today);
              const svcNote = svc.level === 'expired' ? 'متأخرة' : docNote(svc.level, svc.days).replace('ينتهي خلال', 'بعد').replace('ينتهي اليوم', 'اليوم').replace('ساري', 'غير قريبة');
              return (
                <div key={v.id} className="vrow" role="listitem">
                  <span className="v-id"><Link className="vid" href={`/vehicles/${v.id}`}><bdi>{v.code}</bdi></Link><br /><span className="xs"><bdi>{v.plate ?? '—'}</bdi></span></span>
                  <span className="v-meta"><span>{v.vehicle_types?.name}</span><span className="xs">{v.stations?.name}</span></span>
                  <span className="v-status"><Badge cls={statusMeta(v.status, v.is_running).badge}>{statusMeta(v.status, v.is_running).label}</Badge><span className={`run run-${v.is_running ? 'on' : 'off'}`}>{runMeta(v.is_running).label}</span></span>
                  <span className="v-docs">
                    <Badge cls={`${LEVEL_BADGE[ins.level]} dchip${ins.level === 'ok' ? ' ok' : ''}`}><span className="dl">التأمين: </span>{docNote(ins.level, ins.days)}</Badge>
                    <Badge cls={`${LEVEL_BADGE[lic.level]} dchip${lic.level === 'ok' ? ' ok' : ''}`}><span className="dl">الترخيص: </span>{docNote(lic.level, lic.days)}</Badge>
                    <Badge cls={`${LEVEL_BADGE[svc.level]} dchip${svc.level === 'ok' ? ' ok' : ''}`}><span className="dl">الصيانة: </span>{svcNote}</Badge>
                  </span>
                  <span className="v-act"><Link className="btn btn-t" href={`/vehicles/${v.id}`}>عرض</Link></span>
                </div>
              );
            })}
          </div>
        )}

        {total > PAGE && (
          <nav className="pager" aria-label="الصفحات">
            <span className="sub">صفحة {page} من {pages}</span>
            <span className="acts">
              {page > 1 ? <Link className="btn btn-s" href={href(page - 1)}>السابقة</Link> : <span className="btn btn-s" aria-disabled="true">السابقة</span>}
              {page < pages ? <Link className="btn btn-s" href={href(page + 1)}>التالية</Link> : <span className="btn btn-s" aria-disabled="true">التالية</span>}
            </span>
          </nav>
        )}
      </section>
    </>
  );
}
