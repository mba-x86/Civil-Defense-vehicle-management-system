import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const NOW = Date.parse('2026-11-26T12:00:00Z');
const ago = (days: number, hours = 0) => new Date(NOW - days * 86_400_000 - hours * 3_600_000).toISOString();
const good = () => ({
  backup: { local: ago(0, 2), remote: ago(0, 2), check: ago(3), remoteConfigured: true, error: null as string | null },
  clock: { timezone: 'Asia/Hebron', synced: true, offset_ms: 12, last_sync: ago(0, 1), source: 'chrony', checked: ago(0, 0) },
  watchdog: null as { at: string; message: string } | null,
});
const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); delete process.env.STATUS_DIR; });

describe('status files written by the server helpers', () => {
  it('nothing is shown when the status folder is not mounted (development)', async () => {
    delete process.env.STATUS_DIR;
    const { getServerStatus, serverWarnings } = await import('@/lib/serverStatus');
    expect(await getServerStatus()).toBeNull();
    expect(serverWarnings(null)).toEqual([]);
  });

  it('reads every file; a missing, empty or unreadable file counts as «never»', async () => {
    const d = mkdtempSync(path.join(tmpdir(), 'cdvms-status-')); dirs.push(d);
    process.env.STATUS_DIR = d;
    writeFileSync(path.join(d, 'backup-local-ok'), ago(0, 1) + '\n');
    writeFileSync(path.join(d, 'backup-remote-configured'), '1\n');
    writeFileSync(path.join(d, 'backup-error'), '   \n');
    writeFileSync(path.join(d, 'clock.json'), JSON.stringify({ timezone: 'Asia/Hebron', synced: true, offset_ms: 3, last_sync: ago(0), source: 'chrony', checked: ago(0) }));
    const { getServerStatus } = await import('@/lib/serverStatus');
    const s = (await getServerStatus())!;
    expect(s.backup.local).toBe(ago(0, 1));
    expect(s.backup.remote).toBeNull();
    expect(s.backup.error).toBeNull();
    expect(s.backup.remoteConfigured).toBe(true);
    expect(s.clock?.timezone).toBe('Asia/Hebron');
  });

  it('a corrupt clock.json is treated as missing, not as a crash', async () => {
    const d = mkdtempSync(path.join(tmpdir(), 'cdvms-status-')); dirs.push(d);
    process.env.STATUS_DIR = d;
    writeFileSync(path.join(d, 'clock.json'), '{not json');
    const { getServerStatus } = await import('@/lib/serverStatus');
    expect((await getServerStatus())!.clock).toBeNull();
  });
});

describe('what admins are told', () => {
  it('says nothing when everything is healthy', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    expect(serverWarnings(good(), NOW)).toEqual([]);
  });

  it('local backup: warns when older than a day or never made; shows the last error', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    const s = good(); s.backup.local = ago(3);
    expect(serverWarnings(s, NOW)[0]).toContain('قبل 3 أيام');
    s.backup.local = null as unknown as string;
    expect(serverWarnings(s, NOW)[0]).toContain('لا توجد نسخة احتياطية ناجحة');
    const e = good(); e.backup.error = 'restic: repository locked';
    expect(serverWarnings(e, NOW).join(' ')).toContain('repository locked');
  });

  it('off-site copy: permanent warning until configured; tolerates a short internet outage; warns after 3 days', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    const none = good(); none.backup.remoteConfigured = false;
    expect(serverWarnings(none, NOW)[0]).toContain('خارج المبنى');
    const never = good(); never.backup.remote = null as unknown as string;
    expect(serverWarnings(never, NOW)[0]).toContain('لم تُنسخ');
    const brief = good(); brief.backup.remote = ago(3);
    expect(serverWarnings(brief, NOW)).toEqual([]);
    const long = good(); long.backup.remote = ago(5);
    expect(serverWarnings(long, NOW)[0]).toContain('قبل 5 أيام');
    expect(serverWarnings(long, NOW)[0]).toContain('الإنترنت');
  });

  it('integrity check: warns when not run for over two weeks', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    const s = good(); s.backup.check = ago(15);
    expect(serverWarnings(s, NOW)[0]).toContain('15 يوماً');
  });

  it('clock: missing monitor, big offset, long unsynchronised period (internet outage) are reported; short outages are not', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    const missing = { ...good(), clock: null };
    expect(serverWarnings(missing, NOW)[0]).toContain('deploy/clock.sh');
    const off = good(); off.clock!.offset_ms = -42_000;
    expect(serverWarnings(off, NOW)[0]).toContain('42 ثانية');
    const brief = good(); brief.clock!.synced = false; brief.clock!.last_sync = ago(5);
    expect(serverWarnings(brief, NOW)).toEqual([]);          // offline for days: the drift file keeps it accurate
    const long = good(); long.clock!.synced = false; long.clock!.last_sync = ago(20);
    expect(serverWarnings(long, NOW)[0]).toContain('20 يوماً');
    const stale = good(); stale.clock!.checked = ago(0, 6);
    expect(serverWarnings(stale, NOW)[0]).toContain('مراقبة ساعة السيرفر متوقفة');
  });
});

describe('automatic recovery (deploy/watchdog.sh)', () => {
  it('reads the last event line', async () => {
    const d = mkdtempSync(path.join(tmpdir(), 'cdvms-status-')); dirs.push(d);
    process.env.STATUS_DIR = d;
    writeFileSync(path.join(d, 'watchdog-event'), '2026-11-25T10:00:00+02:00 أُعيد النظام إلى آخر نسخة كانت تعمل.\n');
    const { getServerStatus } = await import('@/lib/serverStatus');
    expect((await getServerStatus())!.watchdog).toEqual({ at: '2026-11-25T10:00:00+02:00', message: 'أُعيد النظام إلى آخر نسخة كانت تعمل.' });
  });

  it('is shown first to admins for a week, then disappears', async () => {
    const { serverWarnings } = await import('@/lib/serverStatus');
    const recent = good(); recent.watchdog = { at: ago(2), message: 'أُعيد تشغيله تلقائياً' };
    expect(serverWarnings(recent, NOW)[0]).toBe('قبل 2 أيام: أُعيد تشغيله تلقائياً');
    const today = good(); today.watchdog = { at: ago(0, 1), message: 'x' };
    expect(serverWarnings(today, NOW)[0]).toBe('اليوم: x');
    const old = good(); old.watchdog = { at: ago(8), message: 'x' };
    expect(serverWarnings(old, NOW)).toEqual([]);
  });
});
