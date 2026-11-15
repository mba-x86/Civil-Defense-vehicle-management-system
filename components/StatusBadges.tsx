import { Badge } from '@/components/Badge';
import { KIND_LABEL, PRIORITY_LABEL } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

const PRIORITY_CLS: Record<OrderRow['priority'], string> = { normal: 'b-neu', high: 'b-warn', urgent: 'b-bad' };
const KIND_CLS: Record<OrderRow['kind'], string> = { periodic: 'b-info', corrective: 'b-info', emergency: 'b-bad' };

export function PriorityBadge({ p }: { p: OrderRow['priority'] }) {
  return <Badge cls={PRIORITY_CLS[p]}><span className="sr-only">الأولوية: </span>{PRIORITY_LABEL[p]}</Badge>;
}

export function KindBadge({ k }: { k: OrderRow['kind'] }) {
  return <Badge cls={KIND_CLS[k]}>{KIND_LABEL[k]}</Badge>;
}
