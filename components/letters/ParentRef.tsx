import Link from 'next/link';
import { formatDate } from '@/lib/domain';

type Ref = { id: string; number: string | null; subject: string; letter_date?: string };

/** Compact link from a reply to the outgoing letter it answers (placed beside, never inside, the row link). */
export function ParentLink({ parent }: { parent: Ref }) {
  return (
    <Link className="pref" href={`/letters/${parent.id}`} aria-label={`فتح الكتاب المردود عليه: ${parent.subject}`}>
      <span className="pref-ic" aria-hidden="true">↩</span>
      <span className="pref-k">رد على الصادر</span>
      {parent.number && <bdi dir="ltr" className="pref-n">{parent.number}</bdi>}
      <span className="pref-s">{parent.subject}</span>
      {parent.letter_date && <span className="xs"><bdi>{formatDate(parent.letter_date)}</bdi></span>}
    </Link>
  );
}
