import 'server-only';
import {
  KIND_LABEL, PRIORITY_LABEL, STAGES, STATUS_META, WARN_DAYS, daysInWorkshop, daysSince, docLevel, fleetStats, formatDate, plural, todayISO,
} from '@/lib/domain';
import { getArchivedFleet, getFleet, getLetters, getOpenOrders, getStations } from '@/lib/queries';
import type { VehicleRow } from '@/lib/types';

export type Cell = string | number;
export type Col = { key: string; label: string; num?: boolean };
export type Section = { title?: string; columns: Col[]; rows: Record<string, Cell>[]; empty: string };
export type Report = { key: ReportKey; title: string; scope: string; generatedAt: string; kpis?: { l: string; v: Cell }[]; sections: Section[]; count: number };

export const REPORTS = [
  { key: 'summary', group: 'عام', title: 'التقرير الإحصائي العام', desc: 'الجاهزية والحالة والتشغيل، التوزيع حسب الوحدة والنوع، الوثائق، الصيانة والمراسلات.' },
  { key: 'fleet', group: 'عام', title: 'سجل الأسطول الكامل', desc: 'كل المركبات مع الحالة والتشغيل وتواريخ الوثائق.' },
  { key: 'license-expired', group: 'الوثائق', title: 'مركبات منتهية الترخيص', desc: 'الترخيص منتهٍ حتى تاريخ اليوم.' },
  { key: 'license-soon', group: 'الوثائق', title: `ترخيص ينتهي خلال ${WARN_DAYS} يوماً`, desc: 'للتجديد قبل الانتهاء.' },
  { key: 'insurance-expired', group: 'الوثائق', title: 'مركبات منتهية التأمين', desc: 'التأمين منتهٍ حتى تاريخ اليوم.' },
  { key: 'insurance-soon', group: 'الوثائق', title: `تأمين ينتهي خلال ${WARN_DAYS} يوماً`, desc: 'للتجديد قبل الانتهاء.' },
  { key: 'service-due', group: 'الصيانة', title: 'الصيانة الدورية المستحقة', desc: `المتأخرة والمستحقة خلال ${WARN_DAYS} يوماً (عدا الموجودة في الصيانة).` },
  { key: 'maintenance-open', adminOnly: true, group: 'الصيانة', title: 'المركبات في الصيانة', desc: 'أوامر الصيانة المفتوحة: المرحلة والورشة والمدة والموعد.' },
  { key: 'out-of-service', group: 'الأسطول', title: 'المركبات خارج الخدمة', desc: 'المركبات المسجلة خارج الخدمة.' },
  { key: 'stopped', group: 'الأسطول', title: 'المركبات المتوقفة عن العمل', desc: 'خارج الخدمة أو في الصيانة ومتوقفة.' },
  { key: 'archived', group: 'الأسطول', title: 'سجل المركبات المؤرشفة', desc: 'المركبات التي خرجت من الأسطول، مع تاريخ الأرشفة وسببها ومن نفّذها. سجلاتها كاملة محفوظة.' },
  { key: 'letters-pending', adminOnly: true, group: 'المراسلات', title: 'كتب صادرة بانتظار الرد', desc: 'مع مدة الانتظار منذ تاريخ الكتاب.' },
] as const;
export type ReportKey = (typeof REPORTS)[number]['key'];
export const isReportKey = (k: string): k is ReportKey => REPORTS.some(r => r.key === k);
/** Reports a role may open: unit managers only get vehicle-based statistics. */
export const reportsFor = (admin: boolean) => REPORTS.filter(r => admin || !('adminOnly' in r));

const VCOLS: Col[] = [
  { key: 'code', label: 'رقم المركبة' }, { key: 'plate', label: 'اللوحة' }, { key: 'type', label: 'النوع' },
  { key: 'unit', label: 'الوحدة' }, { key: 'status', label: 'الحالة' },
];
const vbase = (v: VehicleRow) => ({
  code: v.code, plate: v.plate ?? '—', type: v.vehicle_types?.name ?? '—', unit: v.stations?.name ?? '—',
  status: `${STATUS_META[v.status].label} · ${v.is_running ? 'عاملة' : 'متوقفة'}`,
});
const docState = (iso: string | null, today: string, service = false) => {
  const d = docLevel(iso, today);
  if (d.level === 'none') return 'غير مسجّل';
  if (d.level === 'expired') return `${service ? 'متأخرة' : 'منتهٍ'} منذ ${plural(d.days!)}`;
  if (d.level === 'soon') return d.days === 0 ? 'اليوم' : `خلال ${plural(d.days!)}`;
  return 'ساري';
};
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');

/** Builds one report from live data. `station` limits it to one unit. */
export async function buildReport(key: ReportKey, station?: string, admin = true): Promise<Report> {
  const [allFleet, allOrders, allLetters, stations] = await Promise.all([getFleet(), admin ? getOpenOrders() : [], admin ? getLetters() : [], getStations()]);
  const st = stations.find(s => s.id === station);
  const inScope = (vehicleId: string) => !st || allFleet.find(v => v.id === vehicleId)?.station_id === st.id;
  const fleet = st ? allFleet.filter(v => v.station_id === st.id) : allFleet;
  const orders = allOrders.filter(o => inScope(o.vehicle_id));
  // A letter belongs to its vehicle's unit even when the vehicle is archived (it is no longer in the fleet), so the
  // per-unit reports add up to the all-units one.
  const letters = allLetters.filter(l => !st || l.vehicles?.station_id === st.id);
  const today = todayISO();
  const meta = REPORTS.find(r => r.key === key)!;
  const generatedAt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Hebron', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
  // A unit manager only ever receives their own unit's data, so that is the scope shown (not «all units»).
  const scope = st ? st.name : !admin && stations.length === 1 ? stations[0].name : 'كل الوحدات';
  const head = { key, title: meta.title, scope, generatedAt };

  const docReport = (field: 'license_expiry' | 'insurance_expiry', level: 'expired' | 'soon', label: string): Report => {
    const list = fleet
      .map(v => ({ v, d: docLevel(v[field], today) }))
      .filter(x => x.d.level === level)
      .sort((a, b) => a.d.days! - b.d.days!); // most overdue / soonest first, like the dashboard
    return { ...head, count: list.length, sections: [{
      columns: [...VCOLS, { key: 'date', label: `تاريخ انتهاء ${label}` }, { key: 'state', label: 'الوضع' }],
      rows: list.map(({ v }) => ({ ...vbase(v), date: formatDate(v[field]), state: docState(v[field], today) })),
      empty: level === 'expired' ? `لا مركبات منتهية ${label}.` : `لا ${label} ينتهي خلال ${WARN_DAYS} يوماً.`,
    }] };
  };

  switch (key) {
    case 'license-expired': return docReport('license_expiry', 'expired', 'الترخيص');
    case 'license-soon': return docReport('license_expiry', 'soon', 'الترخيص');
    case 'insurance-expired': return docReport('insurance_expiry', 'expired', 'التأمين');
    case 'insurance-soon': return docReport('insurance_expiry', 'soon', 'التأمين');

    case 'service-due': {
      const list = fleet.filter(v => v.status !== 'maintenance')
        .map(v => ({ v, d: docLevel(v.next_service_date, today) }))
        .filter(x => x.d.level === 'expired' || x.d.level === 'soon')
        .sort((a, b) => a.d.days! - b.d.days!); // most overdue first, then soonest due
      return { ...head, count: list.length, sections: [{
        columns: [...VCOLS, { key: 'date', label: 'موعد الصيانة الدورية' }, { key: 'state', label: 'الوضع' }, { key: 'km', label: 'العداد (كم)', num: true }],
        rows: list.map(({ v }) => ({ ...vbase(v), date: formatDate(v.next_service_date), state: docState(v.next_service_date, today, true), km: v.mileage_km ?? '—' })),
        empty: 'لا صيانة دورية مستحقة.',
      }] };
    }

    case 'maintenance-open': {
      const late = (o: (typeof orders)[number]) => !!o.expected_date && o.expected_date < today;
      const list = [...orders].sort((a, b) => Number(late(b)) - Number(late(a)) || a.started_at.localeCompare(b.started_at));
      return { ...head, count: list.length,
        kpis: [{ l: 'أوامر مفتوحة', v: list.length }, { l: 'متأخرة عن الموعد', v: list.filter(late).length }, { l: 'عاملة أثناء الصيانة', v: list.filter(o => o.running).length }],
        sections: [{
          columns: [
            { key: 'code', label: 'رقم المركبة' }, { key: 'type', label: 'النوع' }, { key: 'unit', label: 'الوحدة' },
            { key: 'kind', label: 'نوع العمل' }, { key: 'priority', label: 'الأولوية' }, { key: 'stage', label: 'المرحلة' },
            { key: 'workshop', label: 'الورشة' }, { key: 'ws_phone', label: 'هاتف الورشة' }, { key: 'start', label: 'تاريخ الدخول' }, { key: 'days', label: 'المدة' },
            { key: 'expected', label: 'الموعد المتوقع' }, { key: 'run', label: 'التشغيل' }, { key: 'letter', label: 'الكتاب' },
          ],
          rows: list.map(o => ({
            code: o.vehicles?.code ?? '—', type: o.vehicles?.vehicle_types?.name ?? '—', unit: o.vehicles?.stations?.name ?? '—',
            kind: KIND_LABEL[o.kind], priority: PRIORITY_LABEL[o.priority], stage: `${o.stage}/5 · ${STAGES[o.stage - 1]}`,
            workshop: o.workshops ? `${o.workshops.name} — ${o.workshops.address}` : o.workshop ?? '—', ws_phone: o.workshops?.phone ?? '—', start: formatDate(o.started_at), days: plural(daysInWorkshop(o.started_at)),
            expected: o.expected_date ? `${formatDate(o.expected_date)}${late(o) ? ' (متأخرة)' : ''}` : 'غير محدد',
            run: o.running ? 'عاملة' : 'متوقفة', letter: o.letters ? (o.letters.number ?? o.letters.subject) : '—',
          })),
          empty: 'لا مركبات في الصيانة.',
        }] };
    }

    case 'out-of-service': {
      const list = fleet.filter(v => v.status === 'out_of_service');
      return { ...head, count: list.length, sections: [{
        columns: [...VCOLS, { key: 'make', label: 'الشركة / الطراز' }, { key: 'year', label: 'سنة الصنع', num: true }, { key: 'notes', label: 'ملاحظات' }],
        rows: list.map(v => ({ ...vbase(v), make: [v.make, v.model].filter(Boolean).join(' ') || '—', year: v.year ?? '—', notes: v.notes ?? '—' })),
        empty: 'لا مركبات خارج الخدمة.',
      }] };
    }

    case 'stopped': {
      const list = fleet.filter(v => !v.is_running);
      return { ...head, count: list.length, sections: [{
        columns: [...VCOLS, { key: 'reason', label: 'السبب' }],
        rows: list.map(v => ({ ...vbase(v), reason: v.status === 'maintenance' ? 'في الصيانة' : 'خارج الخدمة' })),
        empty: 'كل المركبات عاملة.',
      }] };
    }

    case 'archived': {
      // Archived vehicles are not part of the fleet; their records stay complete and readable.
      const list = (await getArchivedFleet()).filter(v => !st || v.station_id === st.id);
      return { ...head, count: list.length, sections: [{
        columns: [{ key: 'code', label: 'رقم المركبة' }, { key: 'plate', label: 'اللوحة' }, { key: 'type', label: 'النوع' }, { key: 'unit', label: 'الوحدة' },
          { key: 'date', label: 'تاريخ الأرشفة' }, { key: 'reason', label: 'السبب' }, { key: 'by', label: 'نفّذها' }],
        rows: list.map(v => ({ code: v.code, plate: v.plate ?? '—', type: v.vehicle_types?.name ?? '—', unit: v.stations?.name ?? '—',
          date: formatDate(v.archived_at ?? null), reason: v.archive_reason ?? '—', by: v.archived_by ?? '—' })),
        empty: 'لا مركبات مؤرشفة.',
      }] };
    }

    case 'letters-pending': {
      const list = letters.filter(l => l.status === 'pending').sort((a, b) => a.letter_date.localeCompare(b.letter_date));
      return { ...head, count: list.length, sections: [{
        columns: [
          { key: 'number', label: 'رقم الكتاب' }, { key: 'date', label: 'التاريخ' }, { key: 'subject', label: 'الموضوع' },
          { key: 'to', label: 'الجهة الموجّه إليها' }, { key: 'code', label: 'المركبة' }, { key: 'wait', label: 'مدة الانتظار' },
        ],
        rows: list.map(l => ({ number: l.number ?? '—', date: formatDate(l.letter_date), subject: l.subject, to: l.recipient ?? '—',
          code: l.vehicles ? `${l.vehicles.code}${l.vehicles.archived_at ? ' (مؤرشفة)' : ''}` : '—', wait: plural(daysSince(l.letter_date, today)) })),
        empty: 'لا كتب صادرة بانتظار الرد.',
      }] };
    }

    case 'fleet':
      return { ...head, count: fleet.length, sections: [{
        columns: [...VCOLS, { key: 'ins', label: 'التأمين' }, { key: 'lic', label: 'الترخيص' }, { key: 'svc', label: 'الصيانة الدورية' }],
        rows: fleet.map(v => ({ ...vbase(v), ins: formatDate(v.insurance_expiry), lic: formatDate(v.license_expiry), svc: formatDate(v.next_service_date) })),
        empty: 'لا مركبات.',
      }] };

    case 'summary': {
      const c = (f: (v: VehicleRow) => boolean) => fleet.filter(f).length;
      const stats = (vs: VehicleRow[]) => fleetStats(vs.map(v => ({ status: v.status, running: v.is_running })));
      const { total: n, ready, maint, out } = stats(fleet);
      const group = (name: (v: VehicleRow) => string) => {
        const m = new Map<string, VehicleRow[]>();
        for (const v of fleet) m.set(name(v), [...(m.get(name(v)) ?? []), v]);
        return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([k, vs]) => {
          const s = stats(vs);
          return { name: k, total: s.total, ready: s.ready, maint: s.maint, out: s.out, running: s.running, pct: pct(s.ready, s.total) };
        });
      };
      const gcols = (first: string): Col[] => [
        { key: 'name', label: first }, { key: 'total', label: 'المجموع', num: true }, { key: 'ready', label: 'جاهزة', num: true },
        { key: 'maint', label: 'في الصيانة', num: true }, { key: 'out', label: 'خارج الخدمة', num: true }, { key: 'running', label: 'عاملة', num: true }, { key: 'pct', label: 'الجاهزية', num: true },
      ];
      const doc = (label: string, field: 'insurance_expiry' | 'license_expiry' | 'next_service_date') => {
        const ls = fleet.filter(v => field !== 'next_service_date' || v.status !== 'maintenance').map(v => docLevel(v[field], today).level);
        return { doc: label, expired: ls.filter(l => l === 'expired').length, soon: ls.filter(l => l === 'soon').length, ok: ls.filter(l => l === 'ok').length, none: ls.filter(l => l === 'none').length };
      };
      const late = orders.filter(o => o.expected_date && o.expected_date < today).length;
      const out_ = letters.filter(l => l.direction === 'out');
      return { ...head, count: n,
        kpis: [
          { l: 'إجمالي المركبات', v: n }, { l: 'نسبة الجاهزية', v: pct(ready, n) }, { l: 'جاهزة', v: ready },
          { l: 'في الصيانة', v: maint }, { l: 'خارج الخدمة', v: out }, { l: 'عاملة / متوقفة', v: `${c(v => v.is_running)} / ${c(v => !v.is_running)}` },
        ],
        sections: [
          { title: 'التوزيع حسب الوحدة', columns: gcols('الوحدة'), rows: group(v => v.stations?.name ?? '—'), empty: 'لا بيانات.' },
          { title: 'التوزيع حسب نوع المركبة', columns: gcols('النوع'), rows: group(v => v.vehicle_types?.name ?? '—'), empty: 'لا بيانات.' },
          { title: 'حالة الوثائق والمواعيد',
            columns: [{ key: 'doc', label: 'البند' }, { key: 'expired', label: 'منتهٍ / متأخر', num: true }, { key: 'soon', label: `خلال ${WARN_DAYS} يوماً`, num: true }, { key: 'ok', label: 'ساري', num: true }, { key: 'none', label: 'غير مسجّل', num: true }],
            rows: [doc('التأمين', 'insurance_expiry'), doc('الترخيص', 'license_expiry'), doc('الصيانة الدورية', 'next_service_date')], empty: '' },
          ...(!admin ? [] : [{ title: 'الصيانة والمراسلات',
            columns: [{ key: 'item', label: 'البند' }, { key: 'v', label: 'العدد', num: true }],
            rows: [
              { item: 'أوامر صيانة مفتوحة', v: orders.length }, { item: 'منها متأخرة عن الموعد', v: late },
              { item: 'منها والمركبة عاملة', v: orders.filter(o => o.running).length },
              { item: 'كتب صادرة', v: out_.length }, { item: 'منها بانتظار الرد', v: out_.filter(l => l.status === 'pending').length },
              { item: 'كتب واردة', v: letters.filter(l => l.direction === 'in').length },
            ], empty: '' }]),
        ] };
    }
  }
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Arabic correctly; neutralises spreadsheet formulas. */
export function toCsv(r: Report): string {
  const esc = (v: Cell) => {
    let s = String(v);
    s = s.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1'); // dates as yyyy-mm-dd: unambiguous in Excel
    // Codes, plates and phone numbers that Excel would turn into numbers (dropping leading zeros or the plus) are written as text.
    if (/^0\d+$/.test(s) || /^\d{16,}$/.test(s) || /^\+\d[\d\s-]{5,}$/.test(s)) return `"=""${s}"""`;
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [esc(r.title), `${esc('النطاق')},${esc(r.scope)}`, `${esc('تاريخ الإصدار')},${esc(r.generatedAt)}`, ''];
  if (r.kpis) { for (const k of r.kpis) lines.push(`${esc(k.l)},${esc(k.v)}`); lines.push(''); }
  for (const s of r.sections) {
    if (s.title) lines.push(esc(s.title));
    lines.push(s.columns.map(c => esc(c.label)).join(','));
    for (const row of s.rows) lines.push(s.columns.map(c => esc(row[c.key] ?? '')).join(','));
    lines.push('');
  }
  return '﻿' + lines.join('\r\n');
}
