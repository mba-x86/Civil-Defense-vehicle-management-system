import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { AutoSubmit } from '@/components/vehicles/AutoSubmit';
import { STATUS_META, docLevel, formatDate, formatDateTime, plural, stationLabels, todayISO, type VehicleStatus } from '@/lib/domain';
import { getArchivedFleet, getFleet, getStations, getTypes } from '@/lib/queries';
import { toAsciiDigits } from '@/lib/schemas';

export const metadata = { title: 'المركبات' };
const PAGE = 20;
const STATUSES: VehicleStatus[] = ['ready', 'maintenance', 'out_of_service'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
// Arabic-insensitive matching (hamza/alef forms, taa marbuta, alef maqsura, tashkeel, Arabic-Indic digits).
const norm = (s: string) => toAsciiDigits(s.toLowerCase())
  .replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[-\s]/g, '');

/** Date with a one-line state: quiet when valid, coloured only when it needs attention. */
function DocCell({ iso, today, service }: { iso: string | null; today: string; service?: boolean }) {
  const d = docLevel(iso, today);
  if (d.level === 'none') return <span className="dt-none">غير مسجّل</span>;
  const note = d.level === 'expired' ? `${service ? 'متأخرة' : 'منتهٍ'} منذ ${plural(d.days!)}`
    : d.level === 'soon' ? (d.days === 0 ? 'اليوم' : `خلال ${plural(d.days!)}`) : null;
  return (
    <span className={`doc doc-${d.level}`}>
      <bdi className="doc-d">{formatDate(iso)}</bdi>
      {note && <span className="doc-n">{note}</span>}
    </span>
  );
}

export default async function VehiclesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const type = UUID.test(one(sp.type)) ? one(sp.type) : '';
  const station = UUID.test(one(sp.station)) ? one(sp.station) : '';
  const status = STATUSES.includes(one(sp.status) as VehicleStatus) ? (one(sp.status) as VehicleStatus) : '';
  const run = one(sp.run) === '1' ? '1' : one(sp.run) === '0' ? '0' : '';
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const [fleet, types, stations, archivedFleet] = await Promise.all([getFleet(), getTypes(), getStations(), getArchivedFleet()]);
  if (one(sp.archived) === '1') {
    // The archive: vehicles that left the fleet. Nothing about them is deleted; they open read-only with their whole history.
    return (
      <>
        <div className="ph">
          <div><h1>أرشيف المركبات</h1><p className="sub">{archivedFleet.length} مركبة مؤرشفة · كل سجلاتها محفوظة وتفتح للقراءة فقط</p></div>
          <div className="acts"><Link className="btn btn-s" href="/vehicles">المركبات الفعّالة</Link></div>
        </div>
        <section className="card">
          {archivedFleet.length === 0 ? (
            <div className="empty"><Icon name="truck" size={28} /><strong>لا مركبات مؤرشفة</strong></div>
          ) : (
            <div className="dt-wrap">
              <table className="dt">
                <thead><tr><th>المركبة</th><th>النوع</th><th>الوحدة</th><th>تاريخ الأرشفة</th><th>السبب</th><th>بواسطة</th></tr></thead>
                <tbody>
                  {archivedFleet.map(v => (
                    <tr key={v.id}>
                      <td data-l="المركبة"><Link href={`/vehicles/${v.id}`} className="code vt-code">{v.code}</Link><span className="dt-sub"><bdi>{v.plate ?? '—'}</bdi></span></td>
                      <td data-l="النوع">{v.vehicle_types?.name}</td>
                      <td data-l="الوحدة">{v.stations?.name}</td>
                      <td data-l="تاريخ الأرشفة"><bdi>{formatDateTime(v.archived_at ?? null)}</bdi></td>
                      <td data-l="السبب">{v.archive_reason}</td>
                      <td data-l="بواسطة"><bdi dir="ltr">{v.archived_by ?? '—'}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }
  const today = todayISO();
  const label = stationLabels(stations.map(s => s.name));
  // On phones, valid documents are omitted from the card; only what needs attention is shown.
  const quiet = (iso: string | null) => (['ok', 'none'].includes(docLevel(iso, today).level) ? 'is-quiet' : undefined);

  const nq = norm(q);
  const base = fleet.filter(v => (!type || v.type_id === type) && (!station || v.station_id === station)
    && (!run || v.is_running === (run === '1'))
    && (!nq || norm(`${v.code} ${v.plate ?? ''} ${v.vin ?? ''} ${v.make ?? ''} ${v.model ?? ''}`).includes(nq)));
  const rows = status ? base.filter(v => v.status === status) : base;
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * PAGE, cur * PAGE);

  const href = (over: Record<string, string>) => {
    const u = new URLSearchParams();
    const all = { q, type, station, status, run, page: '', ...over };
    for (const [k, v] of Object.entries(all)) if (v && !(k === 'page' && v === '1')) u.set(k, v);
    const s = u.toString();
    return s ? `/vehicles?${s}` : '/vehicles';
  };
  const filtered = !!(q || type || station || run);
  const tabs = [{ k: '', l: 'الكل', n: base.length }, ...STATUSES.map(s => ({ k: s, l: STATUS_META[s].label, n: base.filter(v => v.status === s).length }))];

  return (
    <>
      <div className="ph">
        <div><h1>المركبات</h1><p className="sub">{fleet.length} مركبة · {fleet.filter(v => v.is_running).length} عاملة · {fleet.filter(v => !v.is_running).length} متوقفة</p></div>
        <div className="acts">{archivedFleet.length > 0 && <Link className="btn btn-s" href="/vehicles?archived=1">الأرشيف ({archivedFleet.length})</Link>}<Link className="btn btn-p" href="/vehicles/new"><Icon name="plus" />إضافة مركبة</Link></div>
      </div>

      <section className="card vpage">
        <nav className="vtabs" aria-label="تصفية حسب الحالة">
          {tabs.map(t => (
            <Link key={t.k || 'all'} href={href({ status: t.k })} className={`vtab${status === t.k ? ' on' : ''}${t.k ? ` st-${t.k}` : ''}`} aria-current={status === t.k ? 'page' : undefined}>
              {t.k && <i aria-hidden="true" />}{t.l}<span>{t.n}</span>
            </Link>
          ))}
        </nav>

        <AutoSubmit className="vtools" label="بحث وتصفية المركبات">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="vsearch"><Icon name="search" size={16} /><span className="sr-only">بحث</span>
            <input name="q" defaultValue={q} placeholder="ابحث برقم المركبة أو اللوحة أو الشاصي أو الماركة" enterKeyHint="search" /></label>
          <label className="vsel"><span className="sr-only">النوع</span>
            <select name="type" defaultValue={type}><option value="">كل الأنواع</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          {stations.length > 1 && <label className="vsel"><span className="sr-only">الوحدة</span>
            <select name="station" defaultValue={station}><option value="">كل الوحدات</option>{stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
          <label className="vsel"><span className="sr-only">التشغيل</span>
            <select name="run" defaultValue={run}><option value="">عاملة ومتوقفة</option><option value="1">العاملة فقط</option><option value="0">المتوقفة فقط</option></select></label>
          <noscript><button className="btn btn-s btn-sm" type="submit">تطبيق</button></noscript>
          {filtered && <Link className="vclear" href={href({ q: '', type: '', station: '', run: '' })}><Icon name="x" size={14} />مسح</Link>}
        </AutoSubmit>

        {shown.length === 0 ? (
          <div className="empty">
            <Icon name="truck" size={28} />
            <strong>{fleet.length === 0 ? 'لم تُضف مركبات بعد' : 'لا مركبات مطابقة'}</strong>
            {fleet.length === 0 ? <Link className="btn btn-p" href="/vehicles/new">إضافة أول مركبة</Link> : <Link className="btn btn-s" href="/vehicles">عرض كل المركبات</Link>}
          </div>
        ) : (
          <div className="dt-wrap">
            <table className="dt vt">
              <thead><tr><th>المركبة</th><th>النوع</th><th>الوحدة</th><th>الحالة</th><th>التأمين</th><th>الترخيص</th><th>الصيانة القادمة</th><th aria-label="فتح" /></tr></thead>
              <tbody>
                {shown.map(v => (
                  <tr key={v.id}>
                    <td data-l="المركبة"><Link href={`/vehicles/${v.id}`} className="code vt-code">{v.code}</Link><span className="dt-sub"><bdi>{v.plate ?? '—'}</bdi>{v.make ? ` · ${v.make}` : ''}{v.year ? ` ${v.year}` : ''}</span><span className="dt-sub m-only">{v.vehicle_types?.name} · {label.get(v.stations?.name ?? '') ?? v.stations?.name}</span></td>
                    <td data-l="النوع">{v.vehicle_types?.name}</td>
                    <td data-l="الوحدة" title={v.stations?.name}>{label.get(v.stations?.name ?? '') ?? v.stations?.name}</td>
                    <td data-l="الحالة">
                      <span className="vst"><Badge cls={STATUS_META[v.status].badge}>{STATUS_META[v.status].label}</Badge>
                        <span className={`vrun ${v.is_running ? 'on' : 'off'}`}>{v.is_running ? 'عاملة' : 'متوقفة'}</span></span>
                    </td>
                    <td data-l="التأمين" className={quiet(v.insurance_expiry)}><DocCell iso={v.insurance_expiry} today={today} /></td>
                    <td data-l="الترخيص" className={quiet(v.license_expiry)}><DocCell iso={v.license_expiry} today={today} /></td>
                    <td data-l="الصيانة القادمة" className={v.status === 'maintenance' ? 'is-quiet' : quiet(v.next_service_date)}>{v.status === 'maintenance' ? <span className="dt-none">في الصيانة الآن</span> : <DocCell iso={v.next_service_date} today={today} service />}</td>
                    <td className="vt-go"><Link href={`/vehicles/${v.id}`} aria-label={`فتح ${v.code}`}><Icon name="chevron" size={18} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE && (
          <nav className="pager" aria-label="الصفحات">
            <span className="sub">{(cur - 1) * PAGE + 1}–{Math.min(cur * PAGE, total)} من {total}</span>
            <span className="acts">
              {cur > 1 ? <Link className="btn btn-s btn-sm" href={href({ page: String(cur - 1) })}>السابقة</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">السابقة</span>}
              {cur < pages ? <Link className="btn btn-s btn-sm" href={href({ page: String(cur + 1) })}>التالية</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">التالية</span>}
            </span>
          </nav>
        )}
      </section>
    </>
  );
}
