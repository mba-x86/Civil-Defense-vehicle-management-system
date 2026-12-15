import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { deleteLetterFile } from '@/lib/actions';
import type { LetterFile } from '@/lib/types';

const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Scans of a letter: image thumbnails and PDF chips, opened in a new tab through short-lived signed URLs. */
export function FileList({ files, urls, letterId, readOnly = false }: { files: LetterFile[]; urls: Record<string, string>; letterId: string; readOnly?: boolean }) {
  if (files.length === 0) return <p className="empty-s"><Icon name="file" size={18} />لا ملفات مرفقة.</p>;
  return (
    <ul className="fl">
      {files.map(f => {
        const url = urls[f.path];
        const img = f.mime.startsWith('image/');
        return (
          <li key={f.id} className="fl-i">
            {img && url
              ? <a href={url} target="_blank" rel="noopener noreferrer" className="fl-th" aria-label={`فتح ${f.name}`}><img src={url} alt={f.name} loading="lazy" /></a>
              : <span className="fl-ic"><Icon name="file" size={26} /></span>}
            <span className="fl-m">
              {url ? <a href={url} target="_blank" rel="noopener noreferrer"><bdi>{f.name}</bdi></a> : <bdi>{f.name}</bdi>}
              <span className="xs">{f.mime === 'application/pdf' ? 'PDF' : 'صورة'} · {size(f.size)}</span>
            </span>
            {!readOnly && <form action={deleteLetterFile}>
              <input type="hidden" name="file_id" value={f.id} /><input type="hidden" name="letter_id" value={letterId} />
              <ConfirmButton className="btn btn-t btn-sm" label="حذف" danger title="حذف الملف؟" confirmText={`سيُحذف «${f.name}» نهائياً.`} confirmLabel="حذف الملف" />
            </form>}
          </li>
        );
      })}
    </ul>
  );
}
