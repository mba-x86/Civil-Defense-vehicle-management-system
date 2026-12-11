import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const report = (cells: Record<string, string>) => ({
  key: 'fleet' as const, title: 'تقرير', scope: 'وحدة الجنوب', generatedAt: '26/11/2026 10:00', count: 1,
  sections: [{ columns: Object.keys(cells).map(k => ({ key: k, label: k })), rows: [cells], empty: '' }],
});
// The CSV is: title, scope line, date line, blank, [header], [row]. Return the row's cells (they contain no commas here).
const row = async (cells: Record<string, string>) => {
  const { toCsv } = await import('@/lib/reports');
  const lines = toCsv(report(cells) as never).split('\r\n');
  return lines[5].split(',');
};

describe('CSV export for Excel', () => {
  it('writes leading-zero codes and phone numbers as text so Excel keeps them', async () => {
    const [code, phone, plate] = await row({ a: '0012345', b: '+970599123456', c: '022 222 2222' });
    expect(code).toBe('"=""0012345"""');
    expect(phone).toBe('"=""+970599123456"""');
    expect(plate).toBe('022 222 2222'); // starts with 0 but is not purely digits: left alone (Excel keeps it as text)
  });

  it('writes display dates as unambiguous yyyy-mm-dd', async () => {
    const [d] = await row({ d: '05/03/2026' });
    expect(d).toBe('2026-03-05');
  });

  it('still neutralises formulas (nothing that starts with = + - @ is executable)', async () => {
    const cells = await row({ a: '=HYPERLINK("http://x")', b: '@SUM(A1:A2)', c: '-5', d: '+cmd|calc' });
    expect(cells.join('|')).not.toMatch(/(^|\|)[=+\-@]/);
    expect(cells[2]).toBe("'-5");
  });

  it('does not treat ordinary numbers or text as codes', async () => {
    const [n, t] = await row({ n: '120', t: 'سيارة إطفاء' });
    expect(n).toBe('120');
    expect(t).toBe('سيارة إطفاء');
  });
});
