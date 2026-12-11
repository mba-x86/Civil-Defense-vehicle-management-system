import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const L = '11111111-1111-4111-8111-111111111111';
const F = '22222222-2222-4222-8222-222222222222';
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'cdvms-arch-'));
  process.env.STORAGE_DIR = dir;
  process.env.FILE_SECRET = 'x'.repeat(40);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('resolveObject (private-file path resolver)', async () => {
  const { resolveObject, isPhotoPath } = await import('@/lib/files');

  it('maps letter and photo paths below STORAGE_DIR', () => {
    expect(resolveObject(`${L}/${F}.pdf`)).toBe(path.join(path.resolve(dir), 'letters', L, `${F}.pdf`));
    expect(resolveObject(`vehicles/${L}/${F}.jpg`)).toBe(path.join(path.resolve(dir), 'vehicles', L, `${F}.jpg`));
    expect(isPhotoPath(`vehicles/${L}/${F}.webp`)).toBe(true);
    expect(isPhotoPath(`${L}/${F}.pdf`)).toBe(false);
  });

  it.each([
    '../etc/passwd',
    `${L}/../${F}.pdf`,
    `${L}/${F}/../../x.pdf`,
    `..%2f${L}/${F}.pdf`,
    `${L}\\${F}.pdf`,
    `/${L}/${F}.pdf`,
    `${L}/${F}.pdf/`,
    `${L}/${F}.PDF.exe`,
    `${L}/${F}.svg`,
    `${L}/${F}.html`,
    `vehicles/${L}/${F}.pdf`,          // photos are images only
    `vehicles/../${L}/${F}.jpg`,
    `vehicles/${L}/${F}.jpg\0.png`,
    `${L}/${F}.pdf\n`,                  // trailing newline must not slip past the anchor
    `x${L}/${F}.pdf`,
    '',
  ])('refuses %j', p => {
    expect(resolveObject(p)).toBeNull();
  });

  it('uuid segments are only hex/dash of length 36 (not a free-form folder name)', () => {
    expect(resolveObject(`${'a'.repeat(36)}/${F}.pdf`)).not.toBeNull(); // hex-only passes (shape check, not uuid-version check)
    expect(resolveObject(`${'g'.repeat(36)}/${F}.pdf`)).toBeNull();
    expect(resolveObject(`${'-'.repeat(36)}/${F}.pdf`)).not.toBeNull(); // documents current looseness: 36 dashes pass the regex but cannot escape the folder
  });
});

describe('putObject / objectSize / removeObjects', async () => {
  const { putObject, objectSize, removeObjects, resolveObject } = await import('@/lib/files');

  it('writes atomically (no .part left), reports size and removes', async () => {
    const p = `${L}/${F}.pdf`;
    await putObject(p, new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]));
    const abs = resolveObject(p)!;
    expect(existsSync(abs)).toBe(true);
    expect(existsSync(`${abs}.part`)).toBe(false);
    expect(await objectSize(p)).toBe(7);
    await removeObjects([p]);
    expect(existsSync(abs)).toBe(false);
    expect(await objectSize(p)).toBeNull();
  });

  it('removeObjects ignores missing files and unresolvable paths', async () => {
    await expect(removeObjects([`${L}/${F}.pdf`, '../../etc/passwd', 'junk'])).resolves.toBeUndefined();
  });

  it('putObject refuses a bad path instead of writing', async () => {
    await expect(putObject('../evil.pdf', new Uint8Array([1]))).rejects.toThrow('bad path');
  });

  // The upload route maps EEXIST to HTTP 409 ("already uploaded"), but putObject only opens the *.part file with
  // 'wx' and then rename() replaces the final file, so a second PUT with the same token silently overwrites.
  // This test documents the intended behaviour and is expected to fail until putObject uses link()/'wx' on the target.
  it('a second putObject on the same path is rejected (EEXIST) instead of overwriting', async () => {
    const p = `${L}/33333333-3333-4333-8333-333333333333.png`;
    await putObject(p, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]));
    try {
      await expect(putObject(p, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 2, 2, 2]))).rejects.toMatchObject({ code: 'EEXIST' });
    } finally {
      await removeObjects([p]);
    }
  });

  it('content round-trips byte for byte', async () => {
    const p = `vehicles/${L}/44444444-4444-4444-8444-444444444444.jpg`;
    const data = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7]);
    await putObject(p, data);
    expect([...readFileSync(resolveObject(p)!)]).toEqual([...data]);
    await removeObjects([p]);
  });
});

describe('MIME_BY_EXT', async () => {
  const { MIME_BY_EXT } = await import('@/lib/files');
  it('covers every extension a stored path can have, and nothing executable', () => {
    expect(Object.keys(MIME_BY_EXT).sort()).toEqual(['jpg', 'pdf', 'png', 'webp']);
    expect(Object.values(MIME_BY_EXT).some(m => /html|javascript|svg/.test(m))).toBe(false);
  });
});

describe('fileSig / signedUrls', async () => {
  const { fileSig, signedUrls } = await import('@/lib/queries');

  it('is deterministic and bound to action, path and expiry', () => {
    const base = fileSig('get', 'a/b.pdf', 100);
    expect(fileSig('get', 'a/b.pdf', 100)).toBe(base);
    expect(fileSig('put', 'a/b.pdf', 100)).not.toBe(base);
    expect(fileSig('get', 'a/c.pdf', 100)).not.toBe(base);
    expect(fileSig('get', 'a/b.pdf', 101)).not.toBe(base);
    expect(base).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('a path that embeds a newline cannot forge another (action, path, exp) triple', () => {
    // The signed message is `${action}\n${path}\n${exp}`; paths are regex-validated before signing, but check the primitive too.
    expect(fileSig('get', 'p\n5', 1)).not.toBe(fileSig('get', 'p', 5)); // different exp field position
  });

  it('refuses to sign without a >= 32 char secret', () => {
    const keep = process.env.FILE_SECRET;
    process.env.FILE_SECRET = 'short';
    delete process.env.SESSION_SECRET;
    expect(() => fileSig('get', 'p', 1)).toThrow(/FILE_SECRET/);
    process.env.FILE_SECRET = keep;
  });

  it('signedUrls: expiry is 1-2 hours ahead, hour-aligned and stable within the hour (browser can cache)', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-06-01T10:10:00Z'));
      const a = await signedUrls([`${L}/${F}.pdf`]);
      vi.setSystemTime(new Date('2026-06-01T10:50:00Z'));
      const b = await signedUrls([`${L}/${F}.pdf`]);
      expect(a[`${L}/${F}.pdf`]).toBe(b[`${L}/${F}.pdf`]);
      const exp = Number(new URL(a[`${L}/${F}.pdf`], 'http://x').searchParams.get('exp'));
      expect(exp % 3600).toBe(0);
      const left = exp - Date.now() / 1000;
      expect(left).toBeGreaterThanOrEqual(3600);
      expect(left).toBeLessThanOrEqual(7200);
      vi.setSystemTime(new Date('2026-06-01T11:00:01Z'));
      const c = await signedUrls([`${L}/${F}.pdf`]);
      expect(c[`${L}/${F}.pdf`]).not.toBe(a[`${L}/${F}.pdf`]);
    } finally {
      vi.useRealTimers();
    }
  });
});
