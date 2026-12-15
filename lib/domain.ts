export const STAGES = ['تسجيل البلاغ', 'التشخيص', 'قيد الإصلاح', 'الفحص والتجربة', 'جاهزة للتسليم'] as const;

export type VehicleStatus = 'ready' | 'maintenance' | 'out_of_service';
export type DocLevel = 'expired' | 'soon' | 'ok' | 'none';

export const STATUS_META: Record<VehicleStatus, { label: string; badge: string }> = {
  ready: { label: 'جاهزة', badge: 'b-ok' },
  maintenance: { label: 'في الصيانة', badge: 'b-warn' },
  out_of_service: { label: 'خارج الخدمة', badge: 'b-bad' },
};

export const RUN_META = { true: { label: 'عاملة', badge: 'b-ok' }, false: { label: 'متوقفة', badge: 'b-bad' } } as const;
export const runMeta = (running: boolean) => RUN_META[running ? 'true' : 'false'];

export function statusMeta(status: VehicleStatus, running = false): { label: string; badge: string } {
  return status === 'maintenance' && running ? { label: 'في الصيانة · عاملة', badge: 'b-warn' } : STATUS_META[status];
}

export const LETTER_META = { pending: { label: 'بانتظار الرد', badge: 'b-warn' }, replied: { label: 'تم الرد', badge: 'b-ok' }, received: { label: 'مستلم', badge: 'b-neu' } } as const;
export type LetterKind = 'out' | 'in' | 'reply';
/** Outgoing; incoming on its own; or incoming that answers an outgoing letter. */
export const letterKind = (l: { direction: 'out' | 'in'; reply_to: string | null }): LetterKind => (l.direction === 'out' ? 'out' : l.reply_to ? 'reply' : 'in');
export const KIND_META: Record<LetterKind, { label: string; short: string; badge: string }> = {
  out: { label: 'صادر', short: 'صادر', badge: 'b-info' },
  in: { label: 'وارد', short: 'وارد', badge: 'b-neu' },
  reply: { label: 'وارد · رد على صادر', short: 'رد وارد', badge: 'b-ok' },
};
export const DIRECTION_META = { out: { label: 'صادر', badge: 'b-info' }, in: { label: 'وارد', badge: 'b-neu' } } as const;

/** Whole days since a plain date (never negative). */
export function daysSince(iso: string, today: string): number {
  return Math.max(0, -daysUntil(iso, today));
}

export const KIND_LABEL = { periodic: 'صيانة دورية', corrective: 'إصلاح عطل', emergency: 'طارئة' } as const;
export const PRIORITY_LABEL = { normal: 'عادية', high: 'مرتفعة', urgent: 'عاجلة' } as const;

export const WARN_DAYS = 30;

/** Calendar date (YYYY-MM-DD) in the Palestine timezone. */
export function todayISO(now: Date = new Date(), tz = 'Asia/Hebron'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Whole days from `today` to `iso` (negative = past). Both are plain dates, so UTC math is exact. */
export function daysUntil(iso: string, today: string): number {
  return Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
}

export function docLevel(iso: string | null, today: string): { level: DocLevel; days: number | null } {
  if (!iso) return { level: 'none', days: null };
  const d = daysUntil(iso, today);
  return { level: d < 0 ? 'expired' : d <= WARN_DAYS ? 'soon' : 'ok', days: d };
}

export function plural(n: number): string {
  const a = Math.abs(n);
  return a === 1 ? 'يوم واحد' : a === 2 ? 'يومين' : a <= 10 ? `${a} أيام` : `${a} يوماً`;
}

export function docNote(level: DocLevel, days: number | null): string {
  if (level === 'none' || days === null) return 'غير مسجّل';
  if (level === 'expired') return `منتهٍ منذ ${plural(days)}`;
  if (level === 'soon') return days === 0 ? 'ينتهي اليوم' : `ينتهي خلال ${plural(days)}`;
  return 'ساري';
}

export const LEVEL_BADGE: Record<DocLevel, string> = { expired: 'b-bad', soon: 'b-warn', ok: 'b-ok', none: 'b-neu' };

/** dd/mm/yyyy. Plain dates are shown as stored; timestamps are shown as the calendar day in Palestine (not the UTC day). */
export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const when = iso.length > 10 && !Number.isNaN(Date.parse(iso)) ? todayISO(new Date(iso)) : iso.slice(0, 10);
  const [y, m, d] = when.split('-');
  return `${d}/${m}/${y}`;
}

/** dd/mm/yyyy HH:MM in the Palestine timezone, for moments (audit trail, archive time). */
export function formatDateTime(iso: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return '—';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Hebron', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const g = (t: string) => p.find(x => x.type === t)?.value ?? '';
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
}

export type AlertKind = 'insurance' | 'license' | 'service';
export type Alert = { vehicleId: string; code: string; kind: AlertKind; level: 'expired' | 'soon'; days: number; text: string };

const ALERT_LABEL: Record<AlertKind, string> = { insurance: 'التأمين', license: 'الترخيص', service: 'موعد الصيانة' };

type AlertInput = {
  id: string; code: string; status: VehicleStatus;
  insurance_expiry: string | null; license_expiry: string | null; next_service_date: string | null;
};

/** Expired/expiring documents and due services, most urgent first. Vehicles already in maintenance skip the service alert. */
export function buildAlerts(vehicles: AlertInput[], today: string): Alert[] {
  const out: Alert[] = [];
  for (const v of vehicles) {
    const checks: [AlertKind, string | null][] = [['insurance', v.insurance_expiry], ['license', v.license_expiry]];
    if (v.status !== 'maintenance') checks.push(['service', v.next_service_date]);
    for (const [kind, iso] of checks) {
      const { level, days } = docLevel(iso, today);
      if ((level !== 'expired' && level !== 'soon') || days === null) continue;
      const text = kind === 'service'
        ? (level === 'expired' ? `${ALERT_LABEL[kind]} متأخر منذ ${plural(days)}` : `${ALERT_LABEL[kind]} خلال ${plural(days)}`)
        : `${ALERT_LABEL[kind]} ${docNote(level, days)}`;
      out.push({ vehicleId: v.id, code: v.code, kind, level, days, text });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

export function daysInWorkshop(startedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(startedAt)) / 86_400_000));
}

export type AlertGroup = { vehicleId: string; code: string; level: 'expired' | 'soon'; items: (Alert & { short: string })[] };
const SHORT_LABEL: Record<AlertKind, string> = { insurance: 'التأمين', license: 'الترخيص', service: 'الصيانة' };

/** One entry per vehicle: worst level first, then the soonest deadline. Items inside follow the same order. */
export function groupAlerts(alerts: Alert[]): AlertGroup[] {
  const by = new Map<string, AlertGroup>();
  for (const a of alerts) {
    const g = by.get(a.vehicleId) ?? { vehicleId: a.vehicleId, code: a.code, level: a.level, items: [] };
    const when = a.level === 'expired' ? `${a.kind === 'service' ? 'متأخرة' : 'منتهٍ'}${a.days ? ` منذ ${plural(a.days)}` : ''}` : a.days === 0 ? 'اليوم' : `خلال ${plural(a.days)}`;
    g.items.push({ ...a, short: `${SHORT_LABEL[a.kind]}: ${when}` });
    if (a.level === 'expired') g.level = 'expired';
    by.set(a.vehicleId, g);
  }
  const rank = (x: { level: string; days: number }) => (x.level === 'expired' ? -100000 : 0) + x.days;
  for (const g of by.values()) g.items.sort((a, b) => rank(a) - rank(b));
  return [...by.values()].sort((a, b) => rank(a.items[0]) - rank(b.items[0]));
}

/** Short, distinctive station labels: drops «مركز» and any leading words every station shares
 *  (e.g. «وحدة دعم واسناد الشمال/الوسط/الجنوب» → «الشمال/الوسط/الجنوب»). */
export function stationLabels(names: string[]): Map<string, string> {
  const words = names.map(n => n.trim().replace(/^مركز\s+/, '').split(/\s+/));
  let k = 0;
  if (words.length > 1) {
    const min = Math.min(...words.map(w => w.length));
    while (k < min - 1 && words.every(w => w[k] === words[0][k])) k++;
  }
  return new Map(names.map((n, i) => [n, words[i].slice(k).join(' ') || n]));
}

export type FleetCounts = { total: number; ready: number; maint: number; out: number; running: number; maintRunning: number; readyPct: number };

/** The one definition of fleet readiness used by the dashboard, the type breakdown and the reports:
 *  the share of vehicles whose status is «جاهزة» (a vehicle in the workshop counts as not ready even while it still runs). */
export function fleetStats(vehicles: { status: 'ready' | 'maintenance' | 'out_of_service'; running: boolean }[]): FleetCounts {
  const s = { total: vehicles.length, ready: 0, maint: 0, out: 0, running: 0, maintRunning: 0, readyPct: 0 };
  for (const v of vehicles) {
    if (v.status === 'ready') s.ready++; else if (v.status === 'maintenance') s.maint++; else s.out++;
    if (v.running) { s.running++; if (v.status === 'maintenance') s.maintRunning++; }
  }
  s.readyPct = s.total ? Math.round((s.ready / s.total) * 100) : 0;
  return s;
}

/** A LIKE pattern for a user's search text: trimmed, capped at 80 characters, with %, _ and \ escaped. Null when empty. */
export function likeNeedle(q: string | undefined | null): string | null {
  const t = (q ?? '').trim().slice(0, 80);
  return t ? `%${t.replace(/[\\%_]/g, '\\$&')}%` : null;
}
