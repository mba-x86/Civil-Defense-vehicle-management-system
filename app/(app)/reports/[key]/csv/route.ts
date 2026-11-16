import { NextResponse, type NextRequest } from 'next/server';
import { buildReport, isReportKey, reportsFor, toCsv } from '@/lib/reports';
import { getMe } from '@/lib/auth';
import { todayISO } from '@/lib/domain';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const admin = (await getMe())?.role === 'admin';
  if (!isReportKey(key) || !reportsFor(admin).some(x => x.key === key)) return new NextResponse('Not found', { status: 404 });
  const raw = req.nextUrl.searchParams.get('station') ?? '';
  const r = await buildReport(key, UUID.test(raw) ? raw : undefined, admin);
  const name = `${r.title} ${todayISO()}.csv`;
  return new NextResponse(toCsv(r), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="report-${key}-${todayISO()}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  });
}
