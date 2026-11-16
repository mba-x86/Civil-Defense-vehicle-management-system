'use client';

import { Icon } from '@/components/Icon';

export function PrintButton() {
  return <button type="button" className="btn btn-p" onClick={() => window.print()}><Icon name="print" />طباعة / حفظ PDF</button>;
}
