'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { addPhoto, deletePhoto, signPhotoUpload } from '@/lib/actions';
import { MAX_FILE, PHOTO_LABEL, PHOTO_MIME, PHOTO_SIDES, type PhotoSide } from '@/lib/schemas';

type Slot =
  | { s: 'empty' }
  | { s: 'busy'; url: string }                  // uploading (local preview)
  | { s: 'done'; id: string; url: string }      // saved
  | { s: 'deleting'; id: string; url: string };

const MAX_SIDE = 1600;

/** Phone photos are several MB; shrink to ≤1600px JPEG in the browser (also fixes rotation). Falls back to the original. */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob || (k === 1 && blob.size >= file.size)) return file;
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

/** Line drawings that show which view a slot is for (right and left are mirror images). */
function Outline({ side }: { side: PhotoSide }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg className="ps-sil" viewBox="0 0 120 72" aria-hidden="true" {...common}>
      <path d="M6 64h108" opacity=".5" />
      {side === 'front' && <>
        <path d="M32 14h56l8 22v22H24V36z" /><path d="M37 21h46l4 13H33z" /><path d="M44 8h32" /><circle cx="37" cy="45" r="4" /><circle cx="83" cy="45" r="4" /><path d="M50 47h20M50 52h20" />
        <rect x="18" y="52" width="9" height="12" rx="2" /><rect x="93" y="52" width="9" height="12" rx="2" />
      </>}
      {side === 'back' && <>
        <path d="M26 10h68v48H26z" /><path d="M60 10v48" /><path d="M26 34h68" opacity=".6" /><rect x="30" y="42" width="8" height="6" rx="1" /><rect x="82" y="42" width="8" height="6" rx="1" />
        <path d="M22 58h76" /><rect x="18" y="52" width="9" height="12" rx="2" /><rect x="93" y="52" width="9" height="12" rx="2" />
      </>}
      {(side === 'right' || side === 'left') && (
        <g transform={side === 'left' ? 'translate(120 0) scale(-1 1)' : undefined}>
          <path d="M8 56V16h58v8h25l15 17v15z" /><path d="M72 28h16l8 11H72z" /><path d="M20 24h38M20 32h38" opacity=".6" />
          <circle cx="30" cy="57" r="8" /><circle cx="90" cy="57" r="8" />
        </g>
      )}
    </svg>
  );
}

/**
 * The four views of a vehicle (الأمام، الخلف، اليمين، اليسار), one photo each, all optional. Click a slot or drop a picture on it:
 * it is uploaded and saved at once (a new photo replaces the old one of that view). Archived vehicles show their photos read-only.
 */
export function VehiclePhotos({ vehicleId, initial, readOnly = false }: {
  vehicleId: string; initial: { id: string; side: PhotoSide; url: string }[]; readOnly?: boolean;
}) {
  const [slots, setSlots] = useState<Record<PhotoSide, Slot>>(() =>
    Object.fromEntries(PHOTO_SIDES.map(k => {
      const p = initial.find(x => x.side === k);
      return [k, p ? { s: 'done', id: p.id, url: p.url } : { s: 'empty' }];
    })) as Record<PhotoSide, Slot>);
  const [errs, setErrs] = useState<Partial<Record<PhotoSide, string>>>({});
  const [drag, setDrag] = useState<PhotoSide | null>(null);
  const [ask, setAsk] = useState<PhotoSide | null>(null);
  const [view, setView] = useState<PhotoSide | null>(null);
  const inputs = useRef<Partial<Record<PhotoSide, HTMLInputElement | null>>>({});

  const set = (k: PhotoSide, v: Slot) => setSlots(cur => ({ ...cur, [k]: v }));
  const fail = (k: PhotoSide, msg: string) => setErrs(cur => ({ ...cur, [k]: msg }));
  const urlOf = (sl: Slot) => (sl.s === 'empty' ? null : sl.url);

  async function pick(k: PhotoSide, picked: File | undefined) {
    if (!picked || readOnly) return;
    setErrs(cur => ({ ...cur, [k]: undefined })); setAsk(null);
    if (!(PHOTO_MIME as readonly string[]).includes(picked.type)) { fail(k, 'الصيغة غير مدعومة (JPG أو PNG أو WebP)'); return; }
    const before = slots[k];
    const file = await shrink(picked);
    if (file.size > MAX_FILE) { fail(k, 'الصورة أكبر من 10 ميغابايت'); return; }
    const preview = URL.createObjectURL(file);
    set(k, { s: 'busy', url: preview });
    const signed = await signPhotoUpload(vehicleId, { type: file.type, size: file.size }).catch(() => ({ error: 'تعذّر الاتصال بالخادم' }));
    if ('error' in signed) { URL.revokeObjectURL(preview); set(k, before); fail(k, signed.error); return; }
    const ok = await fetch(`/api/files/${signed.path}`, { method: 'PUT', body: file, headers: { 'content-type': file.type, 'x-upload-token': signed.token } }).then(r => r.ok, () => false);
    if (!ok) { URL.revokeObjectURL(preview); set(k, before); fail(k, 'فشل رفع الصورة، أعد المحاولة'); return; }
    const saved = await addPhoto(vehicleId, k, { path: signed.path, size: file.size, mime: file.type as (typeof PHOTO_MIME)[number] }).catch(() => ({ error: 'تعذّر الاتصال بالخادم' }));
    if ('error' in saved) { URL.revokeObjectURL(preview); set(k, before); fail(k, saved.error); return; }
    set(k, { s: 'done', id: saved.id, url: preview });
  }

  async function remove(k: PhotoSide) {
    const sl = slots[k];
    if (sl.s !== 'done') return;
    setAsk(null); setErrs(cur => ({ ...cur, [k]: undefined }));
    set(k, { s: 'deleting', id: sl.id, url: sl.url });
    const r = await deletePhoto(vehicleId, sl.id).catch(() => ({ error: 'تعذّر الاتصال بالخادم' }));
    if (r.error) { set(k, sl); fail(k, r.error); } else set(k, { s: 'empty' });
  }

  const shown = PHOTO_SIDES.filter(k => slots[k].s === 'done' || slots[k].s === 'deleting');
  const step = (d: number) => { if (view && shown.length) setView(shown[(shown.indexOf(view) + d + shown.length) % shown.length]); };
  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setView(null); else if (e.key === 'ArrowLeft') step(1); else if (e.key === 'ArrowRight') step(-1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const count = shown.length;
  return (
    <div className="ps">
      <p className="ps-meta"><b>{count} من 4</b> صور{readOnly ? ' · للقراءة فقط (مركبة مؤرشفة)' : ' · اضغط على أي خانة أو اسحب صورة إليها. الصور اختيارية، وصورة جديدة تستبدل القديمة.'}</p>
      <ul className="ps-grid">
        {PHOTO_SIDES.map(k => {
          const sl = slots[k];
          const url = urlOf(sl);
          return (
            <li key={k} className={`ps-slot${url ? ' has' : ''}${drag === k ? ' is-drag' : ''}`}
              onDragOver={e => { if (!readOnly) { e.preventDefault(); setDrag(k); } }} onDragLeave={() => setDrag(cur => (cur === k ? null : cur))}
              onDrop={e => { e.preventDefault(); setDrag(null); void pick(k, e.dataTransfer.files[0]); }}>
              <div className="ps-box">
                {url ? (
                  <button type="button" className="ps-open" onClick={() => setView(k)} disabled={sl.s === 'busy'} aria-label={`عرض صورة ${PHOTO_LABEL[k]}`}>
                    <img src={url} alt={`صورة المركبة من ${PHOTO_LABEL[k]}`} />
                  </button>
                ) : readOnly ? (
                  <div className="ps-add ps-none"><Outline side={k} /><span>لا صورة</span></div>
                ) : (
                  <button type="button" className="ps-add" onClick={() => inputs.current[k]?.click()} aria-label={`إضافة صورة من ${PHOTO_LABEL[k]}`}>
                    <Outline side={k} />
                    <span className="ps-plus"><Icon name="plus" size={16} />إضافة صورة</span>
                  </button>
                )}
                {(sl.s === 'busy' || sl.s === 'deleting') && <span className="ps-busy" role="status"><i className="ps-spin" />{sl.s === 'busy' ? 'جارٍ الرفع…' : 'جارٍ الحذف…'}</span>}
                {!readOnly && sl.s === 'done' && ask !== k && (
                  <span className="ps-acts">
                    <button type="button" className="ps-ib" onClick={() => inputs.current[k]?.click()} aria-label={`استبدال صورة ${PHOTO_LABEL[k]}`} title="استبدال"><Icon name="camera" size={16} /></button>
                    <button type="button" className="ps-ib ps-del" onClick={() => setAsk(k)} aria-label={`حذف صورة ${PHOTO_LABEL[k]}`} title="حذف"><Icon name="x" size={16} /></button>
                  </span>
                )}
                {ask === k && (
                  <div className="ps-ask" role="alertdialog" aria-label="تأكيد حذف الصورة">
                    <span>حذف صورة {PHOTO_LABEL[k]}؟</span>
                    <span className="ps-ask-b">
                      <button type="button" className="btn btn-d btn-sm" onClick={() => void remove(k)}>حذف</button>
                      <button type="button" className="btn btn-s btn-sm" onClick={() => setAsk(null)}>إلغاء</button>
                    </span>
                  </div>
                )}
              </div>
              <b className="ps-lbl">{PHOTO_LABEL[k]}</b>
              {errs[k] && <p role="alert" className="err">{errs[k]}</p>}
              {!readOnly && <input ref={el => { inputs.current[k] = el; }} type="file" hidden accept={PHOTO_MIME.join(',')}
                onChange={e => { void pick(k, e.target.files?.[0]); e.target.value = ''; }} />}
            </li>
          );
        })}
      </ul>

      {view && urlOf(slots[view]) && (
        <div className="pg-lb" role="dialog" aria-modal="true" aria-label={`صورة المركبة من ${PHOTO_LABEL[view]}`} onClick={() => setView(null)}>
          <img src={urlOf(slots[view])!} alt={`صورة المركبة من ${PHOTO_LABEL[view]}`} onClick={e => e.stopPropagation()} />
          <span className="pg-lb-c">{PHOTO_LABEL[view]}</span>
          <button type="button" className="pg-lb-b pg-lb-x" onClick={() => setView(null)} aria-label="إغلاق"><Icon name="x" size={22} /></button>
          {shown.length > 1 && <>
            <button type="button" className="pg-lb-b pg-lb-prev" onClick={e => { e.stopPropagation(); step(-1); }} aria-label="السابقة"><Icon name="chevron" size={24} /></button>
            <button type="button" className="pg-lb-b pg-lb-next" onClick={e => { e.stopPropagation(); step(1); }} aria-label="التالية"><Icon name="chevron" size={24} /></button>
          </>}
        </div>
      )}
    </div>
  );
}
