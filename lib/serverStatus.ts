import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// The server's own helpers write small status files into STATUS_DIR (mounted read-only into the app):
//   backup-local-ok, backup-remote-ok, backup-check-ok   an ISO timestamp, written only after the step was verified
//   backup-remote-configured                              «1» when an off-site repository is configured
//   backup-error                                          one line: the last failure (removed on the next success)
//   watchdog-event                                        «<ISO time> <message>»: the last automatic recovery (restart, roll-back)
//   clock.json                                            {"timezone","synced","offset_ms","last_sync","source","checked"}
// The dashboard turns them into warnings for admins, so a silent backup or clock problem becomes visible.

export type ClockStatus = { timezone: string | null; synced: boolean; offset_ms: number | null; last_sync: string | null; source: string | null; checked: string | null };
export type ServerStatus = {
  backup: { local: string | null; remote: string | null; check: string | null; remoteConfigured: boolean; error: string | null };
  clock: ClockStatus | null;
  /** The last thing deploy/watchdog.sh did by itself (restart, roll-back, disk nearly full). */
  watchdog: { at: string; message: string } | null;
};

const text = async (dir: string, name: string): Promise<string | null> => {
  try { const t = (await readFile(path.join(dir, name), 'utf8')).trim(); return t === '' ? null : t; } catch { return null; }
};

/** null = status is not mounted (development). */
export async function getServerStatus(): Promise<ServerStatus | null> {
  const dir = process.env.STATUS_DIR;
  if (!dir) return null;
  const [local, remote, check, conf, error, clockRaw, wd] = await Promise.all(
    ['backup-local-ok', 'backup-remote-ok', 'backup-check-ok', 'backup-remote-configured', 'backup-error', 'clock.json', 'watchdog-event'].map(n => text(dir, n)));
  let clock: ClockStatus | null = null;
  if (clockRaw) { try { clock = { timezone: null, synced: false, offset_ms: null, last_sync: null, source: null, checked: null, ...JSON.parse(clockRaw) }; } catch { clock = null; } }
  const m = wd?.match(/^(\S+)\s+(.+)$/);
  const watchdog = m && !Number.isNaN(Date.parse(m[1])) ? { at: m[1], message: m[2] } : null;
  return { backup: { local, remote, check, remoteConfigured: conf === '1', error }, clock, watchdog };
}

const DAY = 86_400_000;
const age = (iso: string | null, now: number): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now - t) / DAY));
};

/** What an admin should be told. Daily-ish local backups; the off-site copy may lag during an internet outage (3 days of grace). */
export function serverWarnings(s: ServerStatus | null, now = Date.now()): string[] {
  if (!s) return [];
  const out: string[] = [];
  const b = s.backup;
  const local = age(b.local, now), remote = age(b.remote, now), check = age(b.check, now);
  if (local === null) out.push('لا توجد نسخة احتياطية ناجحة مسجّلة. افحص حاوية النسخ الاحتياطي على السيرفر.');
  else if (local > 1) out.push(`آخر نسخة احتياطية ناجحة قبل ${local} أيام. افحص حاوية النسخ الاحتياطي على السيرفر.`);
  if (b.error) out.push(`آخر خطأ في النسخ الاحتياطي: ${b.error.slice(0, 200)}`);
  if (!b.remoteConfigured) out.push('لم يُضبط بعد نسخ احتياطي خارج المبنى (off-site). النسخ الموجودة على السيرفر وحده لا تحمي من الحريق أو السرقة أو تلف الجهاز.');
  else if (remote === null) out.push('لم تُنسخ النسخ الاحتياطية إلى المستودع الخارجي بعد. تحقق من الاتصال بالإنترنت وإعدادات المستودع.');
  else if (remote > 3) out.push(`آخر نسخة إلى المستودع الخارجي قبل ${remote} أيام (قد يكون الإنترنت مقطوعاً). ستُرسل النسخ المتراكمة تلقائياً عند عودته.`);
  if (check !== null && check > 14) out.push(`لم يُجرَ فحص سلامة النسخ الاحتياطية منذ ${check} يوماً.`);
  if (s.watchdog && now - Date.parse(s.watchdog.at) < 7 * DAY) {
    const d = age(s.watchdog.at, now)!;
    out.unshift(`${d === 0 ? 'اليوم' : d === 1 ? 'أمس' : `قبل ${d} أيام`}: ${s.watchdog.message}`);
  }
  const c = s.clock;
  if (!c) out.push('حالة ساعة السيرفر غير متوفرة: شغّل deploy/clock.sh على السيرفر ليضبط الوقت والمنطقة الزمنية.');
  else {
    const seen = age(c.checked, now), sync = age(c.last_sync, now);
    if (seen === null || (c.checked && now - Date.parse(c.checked) > 3_600_000 * 3)) out.push('مراقبة ساعة السيرفر متوقفة (آخر فحص قديم).');
    if (c.offset_ms !== null && Math.abs(c.offset_ms) > 5000) out.push(`ساعة السيرفر تنحرف عن الوقت الصحيح بحوالي ${Math.round(Math.abs(c.offset_ms) / 1000)} ثانية.`);
    if (!c.synced && (sync === null || sync > 14)) out.push(sync === null ? 'ساعة السيرفر لم تتزامن مع مصدر وقت بعد.' : `ساعة السيرفر لم تتزامن مع مصدر وقت منذ ${sync} يوماً؛ قد تنحرف عن الوقت الصحيح. تتزامن تلقائياً عند عودة الإنترنت.`);
  }
  return out;
}
