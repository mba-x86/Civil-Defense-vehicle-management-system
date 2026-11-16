import Link from 'next/link';
import { CountUp } from '@/components/CountUp';
import { BRAND } from '@/lib/brand';

export type FleetChip = { id: string; code: string; status: 'ready' | 'maintenance' | 'out_of_service'; running: boolean };
type Props = {
  today: string; total: number; pct: number; running: number; stopped: number; maint: number;
  pendingLetters: number; lateOrders: number; critical: number; fleet: FleetChip[];
};

const verdict = (p: number, total: number) =>
  total === 0 ? { t: 'لا بيانات بعد', c: 'v-neu' }
    : p >= 80 ? { t: 'جاهزية عالية', c: 'v-ok' }
    : p >= 60 ? { t: 'جاهزية متوسطة', c: 'v-warn' }
    : { t: 'جاهزية منخفضة', c: 'v-bad' };

const CHIP = {
  ready: 'عاملة وجاهزة', maintenance: 'في الصيانة', out_of_service: 'خارج الخدمة',
} as const;

/** Original line-art of a fire appliance; the beacon pulses and the road scrolls (disabled under reduced motion). */
function TruckArt() {
  return (
    <svg className="hero-art" viewBox="0 0 360 150" role="img" aria-label="رسم توضيحي لمركبة إطفاء">
      <g className="road"><line x1="0" y1="132" x2="360" y2="132" /><line className="dash" x1="-40" y1="142" x2="400" y2="142" /></g>
      <g className="truck">
        <rect x="26" y="48" width="170" height="64" rx="6" className="t-body" />
        <path d="M196 62h58l28 22v28H196z" className="t-cab" />
        <path d="M212 70h36l16 14h-52z" className="t-win" />
        <g className="t-ladder"><line x1="40" y1="38" x2="186" y2="38" /><line x1="40" y1="44" x2="186" y2="44" />{[52, 72, 92, 112, 132, 152, 172].map(x => <line key={x} x1={x} y1="38" x2={x} y2="44" />)}</g>
        <rect x="40" y="60" width="62" height="38" rx="3" className="t-door" /><rect x="112" y="60" width="62" height="38" rx="3" className="t-door" />
        <rect x="214" y="48" width="34" height="8" rx="3" className="t-bar" />
        <circle className="beacon" cx="224" cy="52" r="3" /><circle className="beacon b2" cx="238" cy="52" r="3" />
        <rect x="26" y="104" width="256" height="8" className="t-skirt" />
        {[[72], [150], [244]].map(([x]) => <g key={x} className="wheel"><circle cx={x} cy="116" r="15" /><circle cx={x} cy="116" r="6" className="hub" /></g>)}
      </g>
    </svg>
  );
}

export function Hero({ today, total, pct, running, stopped, maint, pendingLetters, lateOrders, critical, fleet }: Props) {
  const v = verdict(pct, total);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Hebron' }).format(new Date()));
  const greet = hour < 12 ? 'صباح الخير' : 'مساء الخير';
  const facts: { l: string; v: number; href: string; tone: string }[] = [
    { l: 'مركبات عاملة', v: running, href: '/vehicles?run=1', tone: 'ok' },
    { l: 'مركبات متوقفة', v: stopped, href: '/vehicles?run=0', tone: stopped ? 'bad' : 'neu' },
    { l: 'كتب بانتظار الرد', v: pendingLetters, href: '/letters?f=pending', tone: pendingLetters ? 'warn' : 'neu' },
    { l: 'صيانة متأخرة', v: lateOrders, href: '/maintenance', tone: lateOrders ? 'bad' : 'neu' },
  ];
  return (
    <section className="hero" aria-labelledby="h-hero">
      <div className="hero-main">
        <div className="hero-id">
          <img className="hero-logo" src="/logo.png" alt="شعار الدفاع المدني الفلسطيني" width={72} height={78} />
          <div><p className="hero-org">دولة فلسطين · الدفاع المدني</p><p className="hero-k">{BRAND.title} · {BRAND.subtitle} · <bdi>{today}</bdi></p></div>
        </div>
        <h1 id="h-hero">{greet}، <span>هذه حالة الأسطول الآن</span></h1>
        <div className="hero-gauge">
          <span className="hero-big"><CountUp to={pct} /><small>%</small></span>
          <span className="hero-v"><span className={`vchip ${v.c}`}>{v.t}</span>
            <span className="xs">{maint} في الصيانة{critical ? ` · ${critical} تنبيه حرج` : ' · لا تنبيهات حرجة'}</span></span>
        </div>
        <ul className="hero-facts">
          {facts.map((f, i) => (
            <li key={f.l} style={{ ['--i' as string]: i }}><Link href={f.href} className={`fact f-${f.tone}`}><strong><CountUp to={f.v} /></strong><span>{f.l}</span></Link></li>
          ))}
        </ul>
      </div>
      <div className="hero-side"><TruckArt /></div>
      <img className="hero-wm" src="/logo.png" alt="" aria-hidden="true" />
      {fleet.length > 0 && (
        <div className="fleet" role="group" aria-label="خريطة الأسطول">
          <div className="fleet-h"><span className="mc-lbl">خريطة الأسطول</span>
            <span className="fleet-lg"><i className="fc fc-ready" />عاملة<i className="fc fc-maint" />في الصيانة<i className="fc fc-run" />صيانة وعاملة<i className="fc fc-out" />خارج الخدمة</span></div>
          <ul className="fleet-g">
            {fleet.map((c, i) => {
              const cls = c.status === 'ready' ? 'fc-ready' : c.status === 'out_of_service' ? 'fc-out' : c.running ? 'fc-run' : 'fc-maint';
              return (
                <li key={c.id} style={{ ['--i' as string]: i }}>
                  <Link href={`/vehicles/${c.id}`} className={`fchip ${cls}`} title={`${c.code} · ${CHIP[c.status]}${c.status === 'maintenance' ? (c.running ? ' (عاملة)' : ' (متوقفة)') : ''}`} aria-label={`${c.code}: ${CHIP[c.status]}`}>
                    <span className="fchip-c" aria-hidden="true">{c.code.replace(/^.*?(\d+)$/, '$1').slice(-3)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
