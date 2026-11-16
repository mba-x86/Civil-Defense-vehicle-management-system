'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMe } from '@/lib/auth';
import { fieldErrors } from '@/lib/schemas';
import { adminClient } from '@/lib/supabase/admin';
import type { FormState } from '@/lib/types';

const NO_KEY = 'إدارة الحسابات غير مفعّلة بعد: أضف المفتاح السري SUPABASE_SECRET_KEY في إعدادات Vercel.';
const raw = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$ACTION'))) as Record<string, string>;

const base = {
  full_name: z.string().trim().min(2, 'الاسم مطلوب').max(80),
  role: z.enum(['admin', 'unit_manager']),
  station_id: z.string().optional(),
};
const unitRule = (d: { role: string; station_id?: string }) => d.role === 'admin' || z.uuid().safeParse(d.station_id).success;
const createSchema = z.object({
  ...base,
  email: z.email('بريد إلكتروني غير صالح').transform(v => v.trim().toLowerCase()),
  password: z.string().min(8, '8 أحرف على الأقل').max(72),
}).refine(unitRule, { path: ['station_id'], message: 'اختر الوحدة' });
const updateSchema = z.object(base).refine(unitRule, { path: ['station_id'], message: 'اختر الوحدة' });

const meta = (d: { role: 'admin' | 'unit_manager'; station_id?: string }) =>
  d.role === 'admin' ? { role: 'admin', station_id: null } : { role: 'unit_manager', station_id: d.station_id };

async function guard() {
  const me = await getMe();
  if (me?.role !== 'admin') return { error: 'هذا الإجراء لمدير النظام فقط' } as const;
  const admin = adminClient();
  if (!admin) return { error: NO_KEY } as const;
  return { me, admin } as const;
}

export async function createUser(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const g = await guard();
  if ('error' in g) return { error: g.error, values };
  const p = createSchema.safeParse(values);
  if (!p.success) return { fieldErrors: fieldErrors(p.error), values };
  const { error } = await g.admin.auth.admin.createUser({
    email: p.data.email, password: p.data.password, email_confirm: true,
    user_metadata: { full_name: p.data.full_name }, app_metadata: meta(p.data),
  });
  if (error) return { error: /already|registered|exists/i.test(error.message) ? 'هذا البريد مسجّل مسبقاً' : 'تعذّر إنشاء الحساب، أعد المحاولة', values };
  revalidatePath('/users');
  redirect('/users');
}

export async function updateUser(_: FormState, fd: FormData): Promise<FormState> {
  const values = raw(fd);
  const g = await guard();
  if ('error' in g) return { error: g.error, values };
  const id = values.id ?? '';
  if (!z.uuid().safeParse(id).success) return { error: 'طلب غير صالح', values };
  const p = updateSchema.safeParse(values);
  if (!p.success) return { fieldErrors: fieldErrors(p.error), values };
  if (id === g.me.id && p.data.role !== 'admin') return { error: 'لا يمكنك إزالة صلاحية مدير النظام عن حسابك', values };
  const patch: Parameters<typeof g.admin.auth.admin.updateUserById>[1] = { user_metadata: { full_name: p.data.full_name }, app_metadata: meta(p.data) };
  if (values.password) {
    if (values.password.length < 8) return { fieldErrors: { password: '8 أحرف على الأقل' }, values };
    patch.password = values.password;
  }
  const { error } = await g.admin.auth.admin.updateUserById(id, patch);
  if (error) return { error: 'تعذّر حفظ التعديلات', values };
  revalidatePath('/users');
  redirect('/users');
}

export async function deleteUser(fd: FormData): Promise<void> {
  const g = await guard();
  const id = String(fd.get('id') ?? '');
  if ('error' in g) redirect(`/users?error=${encodeURIComponent(g.error ?? '')}`);
  if (id === g.me.id) redirect(`/users?error=${encodeURIComponent('لا يمكنك حذف حسابك')}`);
  const { error } = await g.admin.auth.admin.deleteUser(id);
  if (error) redirect(`/users?error=${encodeURIComponent('تعذّر حذف الحساب')}`);
  revalidatePath('/users');
  redirect('/users');
}
