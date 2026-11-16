import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { AutoSubmit } from '@/components/vehicles/AutoSubmit';
import { buildReport, reportsFor } from '@/lib/reports';
import { getMe } from '@/lib/auth';
import { getStations } from '@/lib/queries';

export const metadata = { title: 'التقارير' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  const { station: raw = '' } = await searchParams;
  const station = UUID.test(raw) ? raw : '';
  const admin = (await getMe())?.role === 'admin';
  const REPORTS = reportsFor(admin);
  const [stations, counts] = await Promise.all([getStations(), Promise.all(REPORTS.map(r => buildReport(r.key, station || undefined, admin).then(x => x.count)))]);
  const qs = station ? `?station=${station}` : '';
  const groups = [...new Set(REPORTS.map(r => r.group))];
  return (
    <>
      <div className="ph">
        <div><h1>التقارير</h1><p className="sub">تقارير جاهزة للطباعة أو الحفظ PDF، أو التحميل كملف Excel (CSV).</p></div>
        {stations.length > 1 && <AutoSubmit className="vtools rp-scope" label="نطاق التقارير">
          <label className="vsel"><span className="lbl-i">النطاق</span>
            <select name="station" defaultValue={station}><option value="">كل الوحدات</option>{stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        </AutoSubmit>}
      </div>
      {groups.map(g => (
        <section key={g} className="card" aria-labelledby={`g-${g}`}>
          <div className="card-h"><h2 id={`g-${g}`}>{g}</h2></div>
          <ul className="rp-list">
            {REPORTS.map((r, i) => r.group !== g ? null : (
              <li key={r.key} className="rp-i">
                <span className="rp-m">
                  <Link href={`/reports/${r.key}${qs}`} className="rp-t">{r.title}</Link>
                  <span className="rp-d">{r.desc}</span>
                </span>
                <span className={`rp-n${counts[i] && r.key !== 'summary' && r.key !== 'fleet' ? ' hot' : ''}`}>{counts[i]} {r.key === 'summary' || r.key === 'fleet' ? 'مركبة' : 'سجل'}</span>
                <span className="rp-a">
                  <Link className="btn btn-s btn-sm" href={`/reports/${r.key}${qs}`}><Icon name="print" size={16} />عرض وطباعة</Link>
                  <a className="btn btn-t btn-sm" href={`/reports/${r.key}/csv${qs}`} download={`${r.title}.csv`}><Icon name="download" size={16} />Excel</a>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
