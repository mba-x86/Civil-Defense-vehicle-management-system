import Link from 'next/link';
import { CountUp } from '@/components/CountUp';
import { BRAND } from '@/lib/brand';

type Status = 'ready' | 'maintenance' | 'out_of_service';
export type BoardVehicle = { id: string; code: string; status: Status; running: boolean; stationId: string };
export type BoardStation = { id: string; name: string };

type Props = {
  today: string; vehicles: BoardVehicle[]; stations: BoardStation[];
  pendingLetters: number; lateOrders: number; critical: number; openOrders: number;
};

const verdict = (p: number, total: number) =>
  total === 0 ? { t: 'لا بيانات بعد', c: 'gv-neu' }
    : p >= 80 ? { t: 'جاهزية عالية', c: 'gv-ok' }
    : p >= 60 ? { t: 'جاهزية متوسطة', c: 'gv-warn' }
    : { t: 'جاهزية منخفضة', c: 'gv-bad' };

const cellKind = (v: BoardVehicle) =>
  v.status === 'ready' ? 'k-ready' : v.status === 'out_of_service' ? 'k-out' : v.running ? 'k-run' : 'k-maint';
const cellLabel = (v: BoardVehicle) =>
  v.status === 'ready' ? 'جاهزة' : v.status === 'out_of_service' ? 'خارج الخدمة' : v.running ? 'في الصيانة وعاملة' : 'في الصيانة ومتوقفة';

/** 240° arc gauge; the value arc is drawn with a CSS dash animation. */
function Gauge({ pct }: { pct: number }) {
  const r = 92, cx = 115, cy = 112, sweep = 240, start = 150;
  const pt = (deg: number, rr = r) => [cx + rr * Math.cos((deg * Math.PI) / 180), cy + rr * Math.sin((deg * Math.PI) / 180)];
  const arc = (to: number) => {
    const [x0, y0] = pt(start), [x1, y1] = pt(start + to);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const len = (2 * Math.PI * r * sweep) / 360;
  const color = pct >= 80 ? '#34d399' : pct >= 60 ? '#fbbf24' : '#f87171';
  return (
    <svg className="gauge" viewBox="0 0 230 178" aria-hidden="true">
      <defs>
        <linearGradient id="g-grad" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor={color} stopOpacity=".55" /><stop offset="1" stopColor={color} />
        </linearGradient>
      </defs>
      {Array.from({ length: 13 }, (_, i) => {
        const d = start + (sweep / 12) * i; const [a, b] = pt(d, r + 14); const [c, e] = pt(d, r + (i % 3 ? 18 : 22));
        return <line key={i} className="g-tick" x1={a} y1={b} x2={c} y2={e} />;
      })}
      <path className="g-track" d={arc(sweep)} fill="none" strokeWidth="14" strokeLinecap="round" />
      {pct > 0 && <path className="g-val" d={arc(sweep)} fill="none" stroke="url(#g-grad)" strokeWidth="14" strokeLinecap="round"
        style={{ ['--len' as string]: `${(len * pct) / 100}` }} />}
    </svg>
  );
}

export function Hero({ today, vehicles, stations, pendingLetters, lateOrders, critical, openOrders }: Props) {
  const total = vehicles.length;
  const ready = vehicles.filter(v => v.status === 'ready').length;
  const maint = vehicles.filter(v => v.status === 'maintenance').length;
  const out = vehicles.filter(v => v.status === 'out_of_service').length;
  const running = vehicles.filter(v => v.running).length;
  const maintRunning = vehicles.filter(v => v.status === 'maintenance' && v.running).length;
  const pct = total ? Math.round((ready / total) * 100) : 0;
  const v = verdict(pct, total);
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  const stats = [
    { l: 'جاهزة للخدمة', n: ready, s: <><em>{share(ready)}%</em> من الأسطول</>, href: '/vehicles?status=ready', acc: '#10b981' },
    { l: 'في الصيانة', n: maint, s: <><em>{maintRunning}</em> عاملة · <em>{lateOrders}</em> متأخرة</>, href: '/maintenance', acc: '#f59e0b' },
    { l: 'خارج الخدمة', n: out, s: <><em>{share(out)}%</em> من الأسطول</>, href: '/vehicles?status=out_of_service', acc: '#ef4444' },
    { l: 'كتب بانتظار الرد', n: pendingLetters, s: <><em>{critical}</em> تنبيه حرج</>, href: '/letters?f=pending', acc: '#60a5fa' },
  ];

  const rows = stations
    .map(st => ({ ...st, vs: vehicles.filter(x => x.stationId === st.id) }))
    .filter(st => st.vs.length > 0);
  let i = 0;

  return (
    <section className="cmd" aria-labelledby="h-cmd">
      <img className="cmd-wm" src="/logo.png" alt="" aria-hidden="true" />
      <header className="cmd-top">
        <div className="cmd-id">
          <img className="cmd-logo" src="/logo.png" alt="شعار الدفاع المدني الفلسطيني" width={58} height={63} />
          <div>
            <p className="cmd-org">دولة فلسطين · المديرية العامة للدفاع المدني</p>
            <h1 id="h-cmd" className="cmd-title">{BRAND.title} <span>· {BRAND.subtitle}</span></h1>
          </div>
        </div>
        <div className="cmd-live"><b>مباشر</b><span><bdi>{today}</bdi> · {total} مركبة · {openOrders} أمر صيانة</span></div>
      </header>

      <div className="cmd-body">
        <div className="cmd-gauge" role="img" aria-label={`جاهزية الأسطول ${pct}%، ${v.t}`}>
          <Gauge pct={pct} />
          <div className="g-read" aria-hidden="true">
            <span className="g-num"><CountUp to={pct} ms={1100} /><small>%</small></span>
            <span className="g-lbl">جاهزية الأسطول</span>
          </div>
          <span className={`g-verdict ${v.c}`}>{v.t}</span>
          <span className="cstat-s" style={{ marginTop: 8 }}><em>{running}</em> عاملة · <em>{total - running}</em> متوقفة</span>
        </div>

        <div className="cmd-main">
          <div className="cmd-stats">
            {stats.map(s => (
              <Link key={s.l} href={s.href} className="cstat" style={{ ['--acc' as string]: s.acc }}>
                <span className="cstat-l"><i />{s.l}</span>
                <span className="cstat-v"><CountUp to={s.n} /></span>
                <span className="cstat-s">{s.s}</span>
              </Link>
            ))}
          </div>

          <div className="cmd-board">
            <div className="board-h">
              <h2>لوحة الوحدات</h2>
              <div className="board-lg" aria-hidden="true">
                <span><i className="k-ready" />جاهزة</span><span><i className="k-run" />صيانة وعاملة</span>
                <span><i className="k-maint" />صيانة ومتوقفة</span><span><i className="k-out" />خارج الخدمة</span>
              </div>
            </div>
            {rows.length === 0 ? <p className="cstat-s">لا مركبات مسجّلة بعد.</p> : (
              <ul className="board">
                {rows.map(st => {
                  const r = st.vs.filter(x => x.status === 'ready').length;
                  return (
                    <li key={st.id} className="brow">
                      <span className="brow-n" title={st.name}>{st.name.replace(/^مركز\s+/, '')}</span>
                      <span className="cells">
                        {st.vs.map(x => (
                          <Link key={x.id} href={`/vehicles/${x.id}`} className={`cell ${cellKind(x)}`} style={{ ['--i' as string]: i++ }}
                            title={`${x.code} · ${cellLabel(x)}`} aria-label={`${x.code}: ${cellLabel(x)}`} />
                        ))}
                      </span>
                      <span className="brow-v"><b>{r}</b>/{st.vs.length}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
