import Link from 'next/link';
import { Icon } from '@/components/Icon';

export default function NotFound() {
  return (
    <div className="empty" style={{ paddingTop: 64 }}>
      <Icon name="info" size={28} />
      <strong>الصفحة غير موجودة أو لا تملك صلاحية الوصول إليها</strong>
      <Link className="btn btn-s" href="/">العودة للوحة التحكم</Link>
    </div>
  );
}
