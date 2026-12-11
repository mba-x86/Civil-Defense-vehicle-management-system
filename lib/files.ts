import 'server-only';
import { link, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Everything is stored on the server's disk under STORAGE_DIR:
//   letters/<letter id>/<uuid>.<ext>      letter scans (pdf or image)
//   vehicles/<vehicle id>/<uuid>.<ext>    vehicle photos (image only)
// A "storage path" is `<letter id>/<uuid>.<ext>` for letters and the whole `vehicles/...` path for photos.
const BASE = () => path.resolve(process.env.STORAGE_DIR ?? './storage');
const LETTER = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i;
const PHOTO = /^vehicles\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;

export const isPhotoPath = (p: string) => PHOTO.test(p);

/** Absolute path for a stored object, or null for anything that is not one of ours (no traversal). */
export function resolveObject(p: string): string | null {
  if (PHOTO.test(p)) return path.join(BASE(), p);
  if (LETTER.test(p)) return path.join(BASE(), 'letters', p);
  return null;
}

export async function putObject(p: string, data: Uint8Array): Promise<void> {
  const abs = resolveObject(p);
  if (!abs) throw new Error('bad path');
  await mkdir(path.dirname(abs), { recursive: true });
  // Write to a temp name, then hard-link it into place: link() fails with EEXIST when the file is already there, so a stored
  // file can never be replaced through a reused upload token (rename() would silently overwrite).
  const tmp = `${abs}.${process.pid}.${Date.now()}.part`;
  await writeFile(tmp, data, { flag: 'wx' });
  try {
    await link(tmp, abs);
  } catch (e) {
    const code = (e as { code?: string }).code;
    // Some filesystems (exFAT, certain network shares) have no hard links: fall back to a create-only write (still never overwrites).
    if (code === 'EPERM' || code === 'ENOTSUP' || code === 'EXDEV' || code === 'EMLINK' || code === 'ENOSYS') await writeFile(abs, data, { flag: 'wx' });
    else throw e;
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function objectSize(p: string): Promise<number | null> {
  const abs = resolveObject(p);
  if (!abs) return null;
  try { return (await stat(abs)).size; } catch { return null; }
}

export async function removeObjects(paths: string[]): Promise<void> {
  await Promise.all(paths.map(p => {
    const abs = resolveObject(p);
    return abs ? rm(abs, { force: true }) : undefined;
  }));
}

export const MIME_BY_EXT: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
