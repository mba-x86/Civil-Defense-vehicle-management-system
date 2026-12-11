import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { timingSafeEqual } from 'node:crypto';
import { MIME_BY_EXT, isPhotoPath, putObject, resolveObject } from '@/lib/files';
import { fileSig } from '@/lib/queries';
import { asClaims } from '@/lib/db';
import { SESSION_COOKIE, claimsFor } from '@/lib/session';
import { MAX_FILE } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const valid = (action: 'get' | 'put', p: string, exp: number, sig: string) =>
  Number.isInteger(exp) && exp > Date.now() / 1000 && same(sig, fileSig(action, p, exp));

const deny = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

// The bytes must be what the extension says (no HTML or scripts saved as «.pdf»).
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  pdf: b => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46,
  jpg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  webp: b => Buffer.from(b.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(b.subarray(8, 12)).toString() === 'WEBP',
};

const sessionToken = (req: Request) =>
  req.headers.get('cookie')?.split(/;\s*/).find(c => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);

type Ctx = { params: Promise<{ path: string[] }> };

/** Serves a private file to a holder of a signed link (issued only for letters the user can see). */
export async function GET(req: Request, { params }: Ctx) {
  const p = (await params).path.join('/');
  const url = new URL(req.url);
  if (!valid('get', p, Number(url.searchParams.get('exp')), url.searchParams.get('sig') ?? '')) return deny(403);
  // A leaked link is useless on its own: the browser's session must be allowed to see the letter or vehicle (RLS).
  const claims = await claimsFor(sessionToken(req));
  if (!claims) return deny(401);
  const [visible] = await asClaims(claims, tx => isPhotoPath(p)
    ? tx`select 1 from vehicle_photos where path = ${p}`
    : tx`select 1 from letter_files where path = ${p}`);
  if (!visible) return deny(404);
  const abs = resolveObject(p);
  if (!abs) return deny(404);
  const st = await stat(abs).catch(() => null);
  if (!st?.isFile()) return deny(404);
  const ext = p.split('.').pop()!.toLowerCase();
  const body = Readable.toWeb(createReadStream(abs)) as ReadableStream;
  return new Response(body, {
    headers: {
      'content-type': MIME_BY_EXT[ext], 'content-length': String(st.size),
      // Letter scans are never kept by the browser (a shared office PC must not show them after sign-out); vehicle photos may be kept briefly.
      'cache-control': isPhotoPath(p) ? 'private, max-age=600' : 'no-store', 'x-content-type-options': 'nosniff',
      'content-disposition': 'inline', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; plugin-types application/pdf",
    },
  });
}

/** Reads the request body but gives up as soon as it passes `max` bytes, even when no Content-Length was sent. */
async function readCapped(req: Request, max: number): Promise<Uint8Array | null> {
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Receives one upload authorised by signUploads (token = "<exp>.<sig>", 15 minutes). */
export async function PUT(req: Request, { params }: Ctx) {
  const p = (await params).path.join('/');
  const [exp, sig] = (req.headers.get('x-upload-token') ?? '').split('.');
  if (!valid('put', p, Number(exp), sig ?? '')) return deny(403);
  if (!(await claimsFor(sessionToken(req)))) return deny(401);
  if (!resolveObject(p)) return deny(400);
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_FILE) return deny(413);
  const buf = await readCapped(req, MAX_FILE);
  if (!buf || buf.byteLength === 0) return deny(413);
  const ext = p.split('.').pop()!.toLowerCase();
  if (!MAGIC[ext]?.(buf)) return deny(415);
  try {
    await putObject(p, buf);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code !== 'EEXIST') console.error('[files] could not store an upload (disk full? permissions?)', code, p);
    return deny(code === 'EEXIST' ? 409 : 500);
  }
  return new Response(null, { status: 201 });
}
