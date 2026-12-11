import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { PrintButton } from '@/components/reports/PrintButton';
import { AutoSubmit } from '@/components/vehicles/AutoSubmit';
import { BRAND } from '@/lib/brand';
import { REPORTS, buildReport, isReportKey, reportsFor } from '@/lib/reports';
import { getMe } from '@/lib/auth';
import { getStations } from '@/lib/queries';

// Codes, plates, phone numbers and letter numbers must keep their own left-to-right order inside Arabic text (bidi would reverse the groups).
const LTR = new Set(['code', 'plate', 'vin', 'ws_phone', 'number', 'by']);
// Short values stay on one line; long free text may break anywhere so one long token can never push columns off the page.
const SHORT = new Set(['code', 'plate', 'vin', 'ws_phone', 'number', 'date', 'state', 'status', 'year']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return { title: REPORTS.find(r => r.key === key)?.title ?? 'تقرير' };
}

export default async function ReportView({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ station?: string }> }) {
  const [{ key }, { station: raw = '' }] = await Promise.all([params, searchParams]);
  const admin = (await getMe())?.role === 'admin';
  if (!isReportKey(key) || !reportsFor(admin).some(x => x.key === key)) notFound();
  const station = UUID.test(raw) ? raw : '';
  const [r, stations] = await Promise.all([buildReport(key, station || undefined, admin), getStations()]);
  const qs = station ? `?station=${station}` : '';
  return (
    <>
      <div className="ph no-print">
        <div><nav className="crumbs" aria-label="مسار التنقل"><Link href={`/reports${qs}`}>التقارير</Link><span>/</span><span aria-current="page">{r.title}</span></nav></div>
        <div className="acts">
          {stations.length > 1 && <AutoSubmit className="vtools rp-scope" label="نطاق التقرير">
            <label className="vsel"><span className="sr-only">النطاق</span>
              <select name="station" defaultValue={station}><option value="">كل الوحدات</option>{stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </AutoSubmit>}
          <a className="btn btn-s" href={`/reports/${key}/csv${qs}`} download={`${r.title} ${r.generatedAt.slice(0, 10).replace(/\//g, '-')}.csv`}><Icon name="download" />تحميل Excel</a>
          <PrintButton />
        </div>
      </div>

      <article className={`rpt${r.sections.some(x => x.columns.length > 8) ? " rpt-wide" : ""}`}>
        <header className="rpt-h">
          <div className="rpt-org">
            <img src="/logo.png" alt="شعار الدفاع المدني الفلسطيني" width={64} height={69} />
            <div><p>دولة فلسطين</p><p>المديرية العامة للدفاع المدني</p><p><b>{BRAND.title}</b></p></div>
          </div>
          <div className="rpt-meta">
            <p><span>تاريخ الإصدار</span><bdi>{r.generatedAt}</bdi></p>
            <p><span>النطاق</span>{r.scope}</p>
            <p><span>عدد السجلات</span>{r.count}</p>
          </div>
        </header>
        <h1 className="rpt-t">{r.title}</h1>

        {r.kpis && (
          <dl className="rpt-k">{r.kpis.map(k => <div key={k.l}><dt>{k.l}</dt><dd><bdi dir="ltr">{k.v}</bdi></dd></div>)}</dl>
        )}

        {r.sections.map((s, i) => (
          <section key={i} className="rpt-s">
            {s.title && <h2>{s.title}</h2>}
            {s.rows.length === 0 ? <p className="rpt-e">{s.empty}</p> : (
              <table className="rpt-tb">
                <thead><tr><th className="num">#</th>{s.columns.map(c => <th key={c.key} className={c.num ? 'num' : undefined}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {s.rows.map((row, j) => (
                    <tr key={j}><td className="num">{j + 1}</td>{s.columns.map(c => <td key={c.key} className={c.num ? 'num' : SHORT.has(c.key) ? 'nw' : undefined}>{LTR.has(c.key) ? <bdi dir="ltr">{row[c.key]}</bdi> : row[c.key]}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))}

        <footer className="rpt-f">
          <div><span>أعدّه</span><i /></div>
          <div><span>دقّقه</span><i /></div>
          <div><span>اعتمده</span><i /></div>
        </footer>
        <p className="rpt-c">{BRAND.title} · {BRAND.subtitle} — تقرير مستخرج آلياً من النظام بتاريخ <bdi>{r.generatedAt}</bdi></p>
      </article>
    </>
  );
}
