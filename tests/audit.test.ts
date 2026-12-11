import { describe, expect, it } from 'vitest';
import { actorName, describeChanges, fieldLabel, fmtValue } from '@/lib/audit';
import { formatDateTime } from '@/lib/domain';

describe('audit trail display', () => {
  it('shows an update as «previous → new» for each changed field, in Arabic', () => {
    const c = describeChanges('update', { status: 'ready', notes: null }, { status: 'out_of_service', notes: 'عطل بالمحرك' });
    expect(c).toEqual([
      { field: 'status', label: 'الحالة', from: 'جاهزة', to: 'خارج الخدمة' },
      { field: 'notes', label: 'ملاحظات', from: '—', to: 'عطل بالمحرك' },
    ]);
  });

  it('an insert lists the filled fields only; a delete lists what was removed', () => {
    const ins = describeChanges('insert', null, { id: 'x', code: 'CD-1', plate: null, year: 2020, created_at: '2026-01-01' });
    expect(ins.map(c => c.field)).toEqual(['code', 'year']);          // ids, housekeeping and empty values are noise
    const del = describeChanges('delete', { id: 'x', name: 'ورشة', phone: null }, null);
    expect(del.map(c => c.field)).toEqual(['name']);
  });

  it('formats values for people: booleans, dates, long text, null', () => {
    expect(fmtValue(true)).toBe('نعم');
    expect(fmtValue(false)).toBe('لا');
    expect(fmtValue(null)).toBe('—');
    expect(fmtValue('')).toBe('—');
    expect(fmtValue('2026-11-05')).toBe('05/11/2026');
    expect(fmtValue('2026-11-05T08:00:00+00:00')).toBe('05/11/2026');
    expect(fmtValue('x'.repeat(300)).length).toBe(141);
    expect(fmtValue('unit_manager')).toBe('مدير وحدة');
  });

  it('survives data that was stored as JSON text (older sign-in rows) or is not an object', () => {
    expect(describeChanges('login', null, '{"ip":"10.0.0.5"}' as never).map(c => c.field)).toEqual(['ip']);
    expect(describeChanges('login', null, 'not json' as never)).toEqual([]);
    expect(describeChanges('update', [1, 2] as never, 5 as never)).toEqual([]);
  });

  it('names the actor: the person, otherwise the email, and «the system» for server tools', () => {
    expect(actorName({ actor_email: 'a@cd.ps', actor_name: 'م. أحمد' })).toBe('م. أحمد');
    expect(actorName({ actor_email: 'a@cd.ps', actor_name: null })).toBe('a@cd.ps');
    expect(actorName({ actor_email: 'system', actor_name: null })).toBe('النظام');
  });

  it('unknown fields fall back to their raw key', () => {
    expect(fieldLabel('archive_reason')).toBe('سبب الأرشفة');
    expect(fieldLabel('some_new_column')).toBe('some_new_column');
  });
});

describe('moments are shown in Palestine time', () => {
  it('uses the local clock and date, not UTC', () => {
    // 2026-01-15 22:30 UTC is 00:30 on the 16th in Palestine (UTC+2 in winter)
    expect(formatDateTime('2026-01-15T22:30:00Z')).toBe('16/01/2026 00:30');
    // in summer Palestine is UTC+3: 2026-07-15 21:30 UTC is 00:30 on the 16th
    expect(formatDateTime('2026-07-15T21:30:00Z')).toBe('16/07/2026 00:30');
  });
  it('is safe for empty or invalid values', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('garbage')).toBe('—');
  });
});
