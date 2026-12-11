import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// No database here: the session lookup and the RLS visibility check are replaced by controllable stubs.
const state = { claims: null as unknown, visible: true, asClaimsCalls: 0, sql: [] as string[] };
vi.mock('@/lib/session', () => ({
  SESSION_COOKIE: 'cdvms_session',
  claimsFor: vi.fn(async (token: string | undefined) => (token === 'good' ? state.claims : null)),
}));
vi.mock('@/lib/db', () => ({
  asClaims: vi.fn(async (_c: unknown, fn: (tx: unknown) => Promise<unknown>) => {
    state.asClaimsCalls++;
    const tx = (strings: TemplateStringsArray) => { state.sql.push(strings.join('?')); return Promise.resolve(state.visible ? [{ '?column?': 1 }] : []); };
    return fn(tx);
  }),
  db: () => { throw new Error('no db in unit tests'); },
}));

const L = '11111111-1111-4111-8111-111111111111';
const F = '22222222-2222-4222-8222-222222222222';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 10]);
let dir: string;
let route: typeof import('@/app/api/files/[...path]/route');
let sig: (a: 'get' | 'put', p: string, e: number) => string;
let putFile: (p: string, d: Uint8Array) => Promise<void>;

const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split('/') }) });
const future = () => Math.floor(Date.now() / 1000) + 600;
const get = (p: string, o: { exp?: number; sig?: string; cookie?: string } = {}) => {
  const exp = o.exp ?? future();
  const s = o.sig ?? sig('get', p, exp);
  return route.GET(new Request(`http://localhost/api/files/${p}?exp=${exp}&sig=${s}`, { headers: o.cookie ? { cookie: `cdvms_session=${o.cookie}` } : {} }), ctx(p));
};
const put = (p: string, body: Uint8Array, o: { token?: string; cookie?: string; headers?: Record<string, string> } = {}) => {
  const exp = future();
  return route.PUT(new Request(`http://localhost/api/files/${p}`, {
    method: 'PUT', body: body as BodyInit,
    headers: { 'x-upload-token': o.token ?? `${exp}.${sig('put', p, exp)}`, ...(o.cookie ? { cookie: `cdvms_session=${o.cookie}` } : {}), ...o.headers },
  }), ctx(p));
};

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'cdvms-route-'));
  process.env.STORAGE_DIR = dir;
  process.env.FILE_SECRET = 'y'.repeat(40);
  route = await import('@/app/api/files/[...path]/route');
  sig = (await import('@/lib/queries')).fileSig;
  putFile = (await import('@/lib/files')).putObject;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => { state.claims = { sub: 'u1', email: 'a@b.c', role: 'authenticated', app_metadata: { role: 'admin' }, user_metadata: {} }; state.visible = true; state.asClaimsCalls = 0; state.sql = []; });

describe('GET /api/files', () => {
  const P = `${L}/${F}.pdf`;

  it('403 without a valid signature, with a forged one, for another path/action, or expired (no DB access)', async () => {
    expect((await get(P, { sig: 'nope', cookie: 'good' })).status).toBe(403);
    expect((await get(P, { exp: future(), sig: sig('put', P, future()), cookie: 'good' })).status).toBe(403); // a PUT signature is not a GET signature
    expect((await get(P, { exp: Math.floor(Date.now() / 1000) - 5, sig: sig('get', P, Math.floor(Date.now() / 1000) - 5), cookie: 'good' })).status).toBe(403);
    const exp = future();
    const other = await route.GET(new Request(`http://localhost/api/files/${L}/${L}.pdf?exp=${exp}&sig=${sig('get', P, exp)}`), ctx(`${L}/${L}.pdf`));
    expect(other.status).toBe(403);
    expect(state.asClaimsCalls).toBe(0);
  });

  it('403 when exp is not an integer', async () => {
    const r = await route.GET(new Request(`http://localhost/api/files/${P}?exp=1.5&sig=${sig('get', P, 1.5)}`), ctx(P));
    expect(r.status).toBe(403);
  });

  it('401 with a valid link but no session cookie (a leaked link alone is useless)', async () => {
    const r = await get(P);
    expect(r.status).toBe(401);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('401 for an unknown/expired session token', async () => {
    expect((await get(P, { cookie: 'bad' })).status).toBe(401);
  });

  it('404 when RLS hides the row from this user (other unit), without touching the disk', async () => {
    state.visible = false;
    expect((await get(P, { cookie: 'good' })).status).toBe(404);
    expect(state.sql.join(' ')).toContain('letter_files');
  });

  it('photos are looked up in vehicle_photos, letters in letter_files', async () => {
    const photo = `vehicles/${L}/${F}.jpg`;
    await get(photo, { cookie: 'good' });
    expect(state.sql.join(' ')).toContain('vehicle_photos');
  });

  it('404 when the row is visible but the file is missing on disk', async () => {
    expect((await get(P, { cookie: 'good' })).status).toBe(404);
  });

  it('serves the file with hardening headers when everything checks out', async () => {
    mkdirSync(path.join(dir, 'letters', L), { recursive: true });
    writeFileSync(path.join(dir, 'letters', L, `${F}.pdf`), PDF);
    const r = await get(P, { cookie: 'good' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('content-length')).toBe(String(PDF.length));
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
    // Letter scans must not stay in the browser after sign-out (shared office PCs).
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PDF);
  });

  it('a signed link for a traversal path is refused (resolver returns null), even with a valid session', async () => {
    const evil = '../../etc/passwd';
    const r = await get(evil, { cookie: 'good' });
    expect([404, 403]).toContain(r.status);
  });
});

describe('PUT /api/files', () => {
  it('403 for a missing / forged / wrong-path token', async () => {
    const p = `${L}/${F}.pdf`;
    expect((await put(p, PDF, { token: '', cookie: 'good' })).status).toBe(403);
    expect((await put(p, PDF, { token: `${future()}.forged`, cookie: 'good' })).status).toBe(403);
    const exp = future();
    expect((await put(p, PDF, { token: `${exp}.${sig('put', `${L}/${L}.pdf`, exp)}`, cookie: 'good' })).status).toBe(403);
    expect((await put(p, PDF, { token: `${exp}.${sig('get', p, exp)}`, cookie: 'good' })).status).toBe(403);
  });

  it('401 without a session even with a valid token', async () => {
    expect((await put(`${L}/${F}.pdf`, PDF)).status).toBe(401);
  });

  it('415 when the bytes are not what the extension says (HTML saved as .pdf, PDF saved as .png)', async () => {
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    expect((await put(`${L}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf`, html, { cookie: 'good' })).status).toBe(415);
    expect((await put(`${L}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png`, PDF, { cookie: 'good' })).status).toBe(415);
    expect(existsSync(path.join(dir, 'letters', L, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'))).toBe(false);
  });

  it('415 for an empty-looking or truncated header; 413 for an empty body', async () => {
    expect((await put(`${L}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg`, new Uint8Array([0xff, 0xd8]), { cookie: 'good' })).status).toBe(415);
    expect((await put(`${L}/dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg`, new Uint8Array(0), { cookie: 'good' })).status).toBe(413);
  });

  it('413 when the declared Content-Length exceeds 10 MB (rejected before the body is buffered)', async () => {
    const r = await put(`${L}/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.pdf`, PDF, { cookie: 'good', headers: { 'content-length': String(10 * 1024 * 1024 + 1) } });
    expect(r.status).toBe(413);
  });

  it('400 for a path that is not one of ours, even when correctly signed', async () => {
    const p = `${L}/${F}.exe`;
    expect((await put(p, PDF, { cookie: 'good' })).status).toBe(400);
  });

  it('201 stores a real PDF and WebP/PNG/JPEG signatures are accepted', async () => {
    expect((await put(`${L}/ffffffff-ffff-4fff-8fff-ffffffffffff.pdf`, PDF, { cookie: 'good' })).status).toBe(201);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1]);
    expect((await put(`vehicles/${L}/${F}.webp`, webp, { cookie: 'good' })).status).toBe(201);
    expect((await put(`vehicles/${L}/55555555-5555-4555-8555-555555555555.png`, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]), { cookie: 'good' })).status).toBe(201);
    expect((await put(`vehicles/${L}/66666666-6666-4666-8666-666666666666.jpg`, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]), { cookie: 'good' })).status).toBe(201);
  });

  it('RIFF container that is not WebP (e.g. WAV/AVI) is refused', async () => {
    const wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 1]);
    expect((await put(`vehicles/${L}/77777777-7777-4777-8777-777777777777.webp`, wav, { cookie: 'good' })).status).toBe(415);
  });

  // Same defect as architecture-files.test.ts: the route promises 409 for "already uploaded" but never gets EEXIST.
  it('a second PUT to an already stored path answers 409 (and keeps the first file)', async () => {
    const p = `${L}/88888888-8888-4888-8888-888888888888.pdf`;
    expect((await put(p, PDF, { cookie: 'good' })).status).toBe(201);
    expect((await put(p, PDF, { cookie: 'good' })).status).toBe(409);
  });

  it('putObject stays usable as a pure helper next to the route', async () => {
    await expect(putFile(`${L}/99999999-9999-4999-8999-999999999999.pdf`, PDF)).resolves.toBeUndefined();
  });
});
