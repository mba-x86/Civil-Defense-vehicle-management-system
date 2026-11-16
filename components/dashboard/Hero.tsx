import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { BRAND } from '@/lib/brand';
import { plural } from '@/lib/domain';

type Status = 'ready' | 'maintenance' | 'out_of_service';
export type BoardVehicle = { status: Status; running: boolean };

type Props = {
  today: string; unit?: string | null; canSend?: boolean; vehicles: BoardVehicle[];
  pendingLetters: number; outgoingLetters: number; oldestWait: number | null; lateOrders: number;
};

const verdict = (p: number, total: number) =>
  total === 0 ? { t: 'لا بيانات بعد', c: 'gv-neu' }
    : p >= 80 ? { t: 'جاهزية عالية', c: 'gv-ok' }
    : p >= 60 ? { t: 'جاهزية متوسطة', c: 'gv-warn' }
    : { t: 'جاهزية منخفضة', c: 'gv-bad' };


/** 240° arc gauge with a flat value arc in the status colour. */
function Gauge({ pct }: { pct: number }) {
  const r = 92, cx = 115, cy = 112, sweep = 240, start = 150;
  const pt = (deg: number, rr = r) => [cx + rr * Math.cos((deg * Math.PI) / 180), cy + rr * Math.sin((deg * Math.PI) / 180)];
  const arc = (to: number) => {
    const [x0, y0] = pt(start), [x1, y1] = pt(start + to);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const len = (2 * Math.PI * r * sweep) / 360;
  const color = pct >= 80 ? 'var(--st-ready)' : pct >= 60 ? 'var(--st-maint)' : 'var(--st-out)';
  return (
    <svg className="gauge" viewBox="0 0 230 178" aria-hidden="true">
      {Array.from({ length: 13 }, (_, i) => {
        const d = start + (sweep / 12) * i; const [a, b] = pt(d, r + 12); const [c, e] = pt(d, r + (i % 3 ? 15 : 19));
        return <line key={i} className="g-tick" x1={a} y1={b} x2={c} y2={e} />;
      })}
      <path className="g-track" d={arc(sweep)} fill="none" strokeWidth="10" strokeLinecap="butt" />
      {pct > 0 && <path d={arc(sweep)} fill="none" stroke={color} strokeWidth="10" strokeLinecap="butt" strokeDasharray={`${(len * pct) / 100} 1000`} />}
    </svg>
  );
}

export function Hero({ today, unit, canSend = true, vehicles, pendingLetters, outgoingLetters, oldestWait, lateOrders }: Props) {
  const total = vehicles.length;
  const ready = vehicles.filter(v => v.status === 'ready').length;
  const maint = vehicles.filter(v => v.status === 'maintenance').length;
  const out = vehicles.filter(v => v.status === 'out_of_service').length;
  const running = vehicles.filter(v => v.running).length;
  const maintRunning = vehicles.filter(v => v.status === 'maintenance' && v.running).length;
  const pct = total ? Math.round((ready / total) * 100) : 0;
  const v = verdict(pct, total);

  const stats = [
    { l: 'جاهزة للخدمة', n: ready, of: total, href: '/vehicles?status=ready', acc: 'var(--st-ready)',
      s: <>متاحة للمهام الآن</> },
    { l: 'في الصيانة', n: maint, of: total, href: '/maintenance', acc: 'var(--st-maint)',
      s: <><em>{maintRunning}</em> عاملة · {lateOrders ? <em className="c-late">{lateOrders} متأخرة</em> : 'لا تأخير'}</> },
    { l: 'خارج الخدمة', n: out, of: total, href: '/vehicles?status=out_of_service', acc: 'var(--st-out)',
      s: <>{out ? 'متوقفة عن العمل' : 'لا مركبات متوقفة'}</> },
    { l: 'كتب بانتظار الرد', n: pendingLetters, of: outgoingLetters, href: '/letters?f=pending', acc: 'var(--info-bd)',
      s: <>{oldestWait !== null ? <>أقدمها منذ <em>{oldestWait === 0 ? 'اليوم' : plural(oldestWait)}</em></> : 'كل الصادر تم الرد عليه'}</> },
  ].filter(x => canSend || x.href !== '/letters?f=pending');


  return (
    <section className="cmd" aria-labelledby="h-cmd">
      <header className="cmd-top">
        <div className="cmd-id">
          <img className="cmd-logo" src="/logo.png" alt="شعار الدفاع المدني الفلسطيني" width={44} height={48} />
          <div>
            <p className="cmd-org">دولة فلسطين · المديرية العامة للدفاع المدني · <bdi>{today}</bdi></p>
            <h1 id="h-cmd" className="cmd-title">{unit ?? BRAND.title} <span>· {BRAND.subtitle}</span></h1>
          </div>
        </div>
        <div className="cmd-acts">
          <Link className="btn btn-s btn-sm" href="/vehicles/new"><Icon name="plus" size={16} />مركبة</Link>
          {canSend && <Link className="btn btn-s btn-sm" href="/letters/new"><Icon name="mail" size={16} />كتاب</Link>}
          {canSend && <Link className="btn btn-p btn-sm" href="/maintenance/new"><Icon name="wrench" size={16} />إرسال للصيانة</Link>}
        </div>
      </header>

      <div className="cmd-body">
        <div className="cmd-gauge" role="img" aria-label={`جاهزية الأسطول ${pct}%، ${v.t}`}>
          <Gauge pct={pct} />
          <div className="g-read" aria-hidden="true">
            <span className="g-num">{pct}<small>%</small></span>
            <span className="g-lbl">جاهزية الأسطول</span>
          </div>
          <span className={`g-verdict ${v.c}`}>{v.t}</span>
          <span className="cstat-s"><em>{running}</em> عاملة · <em>{total - running}</em> متوقفة</span>
        </div>

        <div className="cmd-main">
          <div className="cmd-stats">
            {stats.map(s => (
              <Link key={s.l} href={s.href} className="cstat" style={{ ['--acc' as string]: s.acc }}>
                <span className="cstat-l"><i />{s.l}<b className="cstat-p">{s.of ? `${Math.round((s.n / s.of) * 100)}%` : '—'}</b></span>
                <span className="cstat-v">{s.n}<small>من {s.of}</small></span>
                <span className="cstat-bar" aria-hidden="true"><span style={{ width: `${s.of ? (s.n / s.of) * 100 : 0}%` }} /></span>
                <span className="cstat-s">{s.s}</span>
              </Link>
            ))}
          </div>

        </div>
      </div>
    </section>
  );
}
