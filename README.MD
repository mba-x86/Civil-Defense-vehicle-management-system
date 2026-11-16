# Civil Defence Vehicle Management System

نظام إدارة صيانة مركبات الدفاع المدني: أنواع المركبات، المراكز، المركبات، تنبيهات التأمين والترخيص والصيانة، وسير عمل الصيانة (5 مراحل).

**Stack:** Next.js 16 (App Router, Server Actions) · TypeScript · Supabase (Postgres + Auth + RLS) · Vercel.

## Run locally
```bash
cp .env.example .env.local   # fill in the two Supabase values
npm install
npm run dev
npm test && npm run typecheck
```

## Database (Supabase)
Run in the SQL editor, in order: `supabase/migrations/0001_init.sql`, `0002_admin_only.sql`, `supabase/seed.sql` (types + stations), and optionally `supabase/demo_data.sql` (12 sample vehicles).
Workflow transitions (`start_maintenance`, `set_maintenance_stage`, `finish_maintenance`, `reopen_maintenance`) are Postgres functions, so vehicle status and maintenance orders can never disagree.

## Single-user access
1. Supabase → Authentication → Users → *Add user* (email + password, auto-confirm).
2. Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
Row Level Security allows only users whose `app_metadata.role` is `admin` (settable only server-side), so open sign-ups can never reach data. Grant it once:
```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = 'YOU@example.com';
```

## Deploy (Vercel)
Import the repo and deploy. The production Supabase URL and publishable key live in `lib/env.ts` (public values); set `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` only to point at another project.

## الكتب والمراسلات
- كتاب مرتبط بمركبة (رقم، تاريخ، جهة، موضوع) مع صور/PDF في bucket خاص `letters` (حد 10MB للملف). الرفع مباشر من المتصفح بروابط موقّعة، والعرض بروابط موقّعة لساعة.
- حالة الكتاب: بانتظار الرد ← تم الرد، ثم «إرسال للصيانة» يربط أمر الصيانة بالكتاب.
- أمر الصيانة يحمل `running`: المركبة تعمل مع عطل جزئي أو متوقفة.
- `/api/keepalive` + Vercel cron يومي (vercel.json) يمنع إيقاف مشروع Supabase المجاني بعد أسبوع بلا نشاط.
- Migration: `supabase/migrations/0003_letters.sql` (مطبّقة على الإنتاج).
