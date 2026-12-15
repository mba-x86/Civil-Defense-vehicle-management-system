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

/**
 * Which view a slot is for, drawn like the views of a technical sheet: the cab from the front, the tank body from behind with
 * its ladder and hose reel, and the side views with the cab on the side the vehicle faces (اليسار is the mirror of اليمين).
 */
export function ViewIcon({ side, className = 'ps-sil' }: { side: PhotoSide; className?: string }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const soft = { opacity: 0.5 } as const;
  return (
    <svg className={className} viewBox="0 0 120 80" aria-hidden="true" {...line}>
      <path d="M4 74h112" {...soft} />
      {side === 'front' && <>
        <rect x="45" y="8" width="30" height="4" rx="1.5" />
        <path d="M35 14h50a5 5 0 0 1 5 5v41H30V19a5 5 0 0 1 5-5z" />
        <path d="M37 21h46l-2 15H39z" />
        <path d="M30 24h-6v12M90 24h6v12" /><rect x="20" y="26" width="5" height="11" rx="1.5" /><rect x="95" y="26" width="5" height="11" rx="1.5" />
        <rect x="45" y="42" width="30" height="13" rx="1.5" /><path d="M48 46.5h24M48 50.5h24" {...soft} />
        <path d="M34 43l7 2v6h-7zM86 43l-7 2v6h7z" />
        <rect x="28" y="60" width="64" height="5" rx="1.5" />
        <rect x="32" y="65" width="11" height="9" rx="2" /><rect x="77" y="65" width="11" height="9" rx="2" />
      </>}
      {side === 'back' && <>
        <path d="M30 22h-6v12M90 22h6v12" {...soft} /><rect x="20" y="24" width="5" height="10" rx="1.5" {...soft} /><rect x="95" y="24" width="5" height="10" rx="1.5" {...soft} />
        <rect x="31" y="12" width="58" height="44" rx="20" />
        <path d="M78 6v52M85 6v52M78 14h7M78 22h7M78 30h7M78 38h7M78 46h7" {...soft} />
        <circle cx="58" cy="46" r="6" /><circle cx="58" cy="46" r="2" />
        <rect x="27" y="56" width="66" height="7" rx="1.5" /><rect x="31" y="58" width="9" height="3" rx="1" /><rect x="80" y="58" width="9" height="3" rx="1" />
        <rect x="30" y="63" width="14" height="11" rx="2" /><rect x="76" y="63" width="14" height="11" rx="2" />
      </>}
      {(side === 'right' || side === 'left') && (
        <g transform={side === 'left' ? 'translate(120 0) scale(-1 1)' : undefined}>
          <rect x="8" y="24" width="68" height="30" rx="13" />
          <path d="M15 24v-7h54v7M33 17v7M51 17v7" {...soft} />
          <path d="M28 54v-30M56 54v-30" {...soft} />
          <path d="M5 58h106" />
          <path d="M82 58V19a3 3 0 0 1 3-3h16a3 3 0 0 1 2.8 2l7.2 18v22" />
          <path d="M88 21h11l5 12H88z" /><path d="M86 40h4" {...soft} />
          <rect x="58" y="56" width="14" height="8" rx="1.5" {...soft} />
          <circle cx="22" cy="66" r="8" /><circle cx="22" cy="66" r="2.5" />
          <circle cx="42" cy="66" r="8" /><circle cx="42" cy="66" r="2.5" />
          <circle cx="97" cy="66" r="8" /><circle cx="97" cy="66" r="2.5" />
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
                  <div className="ps-add ps-none"><ViewIcon side={k} /><span>لا صورة</span></div>
                ) : (
                  <button type="button" className="ps-add" onClick={() => inputs.current[k]?.click()} aria-label={`إضافة صورة من ${PHOTO_LABEL[k]}`}>
                    <ViewIcon side={k} />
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
              <b className="ps-lbl"><ViewIcon side={k} className="ps-lbl-i" />{PHOTO_LABEL[k]}</b>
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
