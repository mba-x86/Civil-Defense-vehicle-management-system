'use client';

import { createClient } from '@supabase/supabase-js';
import { useId, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { signUploads } from '@/lib/actions';
import { ALLOWED_MIME, MAX_FILE, MAX_FILES } from '@/lib/schemas';

type Item = { key: string; name: string; size: number; mime: string; status: 'uploading' | 'done' | 'error'; path?: string; error?: string };

const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Uploads straight from the browser to the private `letters` bucket using one-time signed tokens,
 * then exposes the finished files as hidden `files` JSON plus an `uploading` flag the server action checks.
 */
export function FileUploader({ letterId, supabaseUrl, supabaseKey, label = 'الملفات المرفقة', hint = 'PDF أو صور (JPG, PNG, WebP)، حتى 10 ميغابايت للملف.' }: {
  letterId: string; supabaseUrl: string; supabaseKey: string; label?: string; hint?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState('');
  const client = useMemo(() => createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } }), [supabaseUrl, supabaseKey]);

  const patch = (key: string, p: Partial<Item>) => setItems(cur => cur.map(i => (i.key === key ? { ...i, ...p } : i)));

  async function add(list: FileList | File[]) {
    setMsg('');
    const files = [...list];
    if (files.length === 0) return;
    if (items.length + files.length > MAX_FILES) { setMsg(`الحد الأقصى ${MAX_FILES} ملفات`); return; }
    const bad = files.find(f => !(ALLOWED_MIME as readonly string[]).includes(f.type) || f.size > MAX_FILE);
    if (bad) { setMsg(!(ALLOWED_MIME as readonly string[]).includes(bad.type) ? `«${bad.name}»: النوع غير مدعوم (PDF أو صورة فقط)` : `«${bad.name}»: الحجم أكبر من 10 ميغابايت`); return; }
    const rows: Item[] = files.map(f => ({ key: crypto.randomUUID(), name: f.name, size: f.size, mime: f.type, status: 'uploading' }));
    setItems(cur => [...cur, ...rows]);
    const signed = await signUploads(letterId, files.map(f => ({ name: f.name, type: f.type, size: f.size }))).catch(() => ({ error: 'تعذّر الاتصال بالخادم' }));
    if ('error' in signed) {
      setItems(cur => cur.filter(i => !rows.some(r => r.key === i.key)));
      setMsg(signed.error);
      return;
    }
    await Promise.all(files.map(async (f, n) => {
      const { path, token } = signed.items[n];
      const { error } = await client.storage.from('letters').uploadToSignedUrl(path, token, f, { contentType: f.type });
      patch(rows[n].key, error ? { status: 'error', error: 'فشل الرفع' } : { status: 'done', path });
    }));
  }

  const done = items.filter(i => i.status === 'done');
  const busy = items.some(i => i.status === 'uploading');
  const value = JSON.stringify(done.map(i => ({ path: i.path, name: i.name, size: i.size, mime: i.mime })));

  return (
    <div className="fld">
      <span className="lbl" id={`${id}-l`}>{label}</span>
      <input type="hidden" name="files" value={value} />
      <input type="hidden" name="uploading" value={busy ? '1' : '0'} />
      <div className={`up${drag ? ' is-drag' : ''}`} role="group" aria-labelledby={`${id}-l`}
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); void add(e.dataTransfer.files); }}>
        <Icon name="upload" size={22} />
        <p><button type="button" className="btn btn-s btn-sm" onClick={() => input.current?.click()}>اختيار ملفات</button><span className="up-or">أو اسحبها وأفلتها هنا</span></p>
        <p className="xs">{hint}</p>
        <input ref={input} type="file" multiple hidden accept={ALLOWED_MIME.join(',')} onChange={e => { void add(e.target.files ?? []); e.target.value = ''; }} />
      </div>
      {msg && <p role="alert" className="err">{msg}</p>}
      {items.length > 0 && (
        <ul className="up-list" aria-live="polite">
          {items.map(i => (
            <li key={i.key} className={`up-item is-${i.status}`}>
              <Icon name="file" size={18} />
              <span className="up-n"><bdi>{i.name}</bdi><span className="xs">{size(i.size)} · {i.status === 'uploading' ? 'جارٍ الرفع…' : i.status === 'done' ? 'تم الرفع' : i.error}</span></span>
              <button type="button" className="btn btn-t btn-sm" disabled={i.status === 'uploading'} onClick={() => setItems(cur => cur.filter(x => x.key !== i.key))} aria-label={`إزالة ${i.name}`}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
