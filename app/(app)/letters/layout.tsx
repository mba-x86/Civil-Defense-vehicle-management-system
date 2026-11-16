import { requireAdmin } from '@/lib/auth';

/** Reserved to the system admin; unit managers get a 404. */
export default async function AdminOnly({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return children;
}
