import { cache } from 'react';
import { createHmac } from 'node:crypto';
import { withUser } from '@/lib/auth';
import type { Tx } from '@/lib/db';
import { likeNeedle } from '@/lib/domain';
import type { AuditRow } from '@/lib/audit';
import type { PhotoSide } from '@/lib/schemas';
import type { Workshop, LetterDetail, LetterRow, OrderRow, Station, VehicleRow, VehicleType } from '@/lib/types';

// Rows are built as JSON in SQL (embedded relations included), so dates and timestamps arrive as ISO strings,
// the same shape the pages were written against. RLS still decides which rows and relations are visible.

const VEHICLE_J = (tx: Tx) => tx`to_jsonb(v) || jsonb_build_object(
  'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
  'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))`;

const ORDER_J = (tx: Tx) => tx`to_jsonb(o) || jsonb_build_object(
  'workshops', (select jsonb_build_object('name', w.name, 'phone', w.phone, 'address', w.address) from workshops w where w.id = o.workshop_id),
  'vehicles', (select jsonb_build_object('code', v.code, 'plate', v.plate, 'archived_at', v.archived_at,
      'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
      'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))
    from vehicles v where v.id = o.vehicle_id),
  'letters', (select jsonb_build_object('number', l.number, 'subject', l.subject, 'direction', l.direction) from letters l where l.id = o.letter_id),
  'maintenance_stage_notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'stage', n.stage, 'note', n.note, 'created_at', n.created_at) order by n.created_at)
    from maintenance_stage_notes n where n.order_id = o.id), '[]'::jsonb),
  'events', coalesce((select jsonb_agg(jsonb_build_object('event', e.event, 'stage', e.stage, 'at', e.at, 'actor', e.actor) order by e.id)
    from maintenance_stage_events e where e.order_id = o.id), '[]'::jsonb),
  -- Only a vehicle's latest order may be reopened (0023), and only while the vehicle is free and not archived.
  'can_reopen', o.finished_at is not null
    and not exists (select 1 from maintenance_orders o2 where o2.vehicle_id = o.vehicle_id and (o2.started_at > o.started_at or o2.finished_at is null))
    and not exists (select 1 from vehicles v where v.id = o.vehicle_id and v.archived_at is not null))`;

const LETTER_J = (tx: Tx) => tx`to_jsonb(l) || jsonb_build_object(
  'vehicles', (select jsonb_build_object('code', v.code, 'plate', v.plate, 'station_id', v.station_id, 'archived_at', v.archived_at,
      'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
      'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))
    from vehicles v where v.id = l.vehicle_id))`;

const json = <T>(rows: { j: unknown }[]) => rows.map(r => r.j) as T[];

/** The operational fleet (archived vehicles excluded), deduplicated per request (layout + page share it). Fleets are hundreds of rows, not millions. */
export const getFleet = cache((): Promise<VehicleRow[]> =>
  withUser(async tx => json<VehicleRow>(await tx`select ${VEHICLE_J(tx)} as j from vehicles v where v.archived_at is null order by v.code`)));

/** Every vehicle, archived ones included (usage counts, and forms that must still show the vehicle of an old record). */
export const getAllVehicles = cache((): Promise<VehicleRow[]> =>
  withUser(async tx => json<VehicleRow>(await tx`select ${VEHICLE_J(tx)} as j from vehicles v order by v.code`)));

/** Archived vehicles, most recently archived first. */
export const getArchivedFleet = cache((): Promise<VehicleRow[]> =>
  withUser(async tx => json<VehicleRow>(await tx`select ${VEHICLE_J(tx)} as j from vehicles v where v.archived_at is not null order by v.archived_at desc`)));

export const getTypes = cache((): Promise<VehicleType[]> =>
  withUser(async tx => json<VehicleType>(await tx`select to_jsonb(t) as j from vehicle_types t order by t.name`)));

export const getWorkshops = cache((): Promise<Workshop[]> =>
  withUser(async tx => json<Workshop>(await tx`select to_jsonb(w) as j from workshops w order by w.name`)));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getWorkshop(id: string): Promise<Workshop | null> {
  if (!UUID.test(id)) return null;
  return withUser(async tx => json<Workshop>(await tx`select to_jsonb(w) as j from workshops w where w.id = ${id}`)[0] ?? null);
}

/** Every work order sent to a workshop, newest first. */
export function getWorkshopOrders(id: string): Promise<OrderRow[]> {
  return withUser(async tx => json<OrderRow>(await tx`select ${ORDER_J(tx)} as j from maintenance_orders o where o.workshop_id = ${id} order by o.started_at desc`));
}

/** Per-workshop load derived from its orders (a workshop with no open order is «متاحة»). */
export async function getWorkshopLoad(): Promise<Map<string, { open: number; total: number; last: string | null }>> {
  const rows = await withUser(tx => tx<{ workshop_id: string; open: number; total: number; last: string | null }[]>`
    select workshop_id, count(*) filter (where finished_at is null)::int as open, count(*)::int as total,
      to_jsonb(max(started_at)) #>> '{}' as last
    from maintenance_orders where workshop_id is not null group by workshop_id`);
  return new Map(rows.map(r => [r.workshop_id, { open: r.open, total: r.total, last: r.last }]));
}

export const getStations = cache((): Promise<Station[]> =>
  withUser(async tx => json<Station>(await tx`select to_jsonb(s) as j from stations s order by s.name`)));

export const getOpenOrders = cache((): Promise<OrderRow[]> =>
  withUser(async tx => json<OrderRow>(await tx`select ${ORDER_J(tx)} as j from maintenance_orders o where o.finished_at is null order by o.started_at`)));

export function getRecentFinished(limit = 10): Promise<OrderRow[]> {
  return withUser(async tx => json<OrderRow>(await tx`
    select ${ORDER_J(tx)} as j from maintenance_orders o where o.finished_at is not null order by o.finished_at desc limit ${limit}`));
}

export async function getVehicle(id: string): Promise<VehicleRow | null> {
  if (!UUID.test(id)) return null;
  return withUser(async tx => json<VehicleRow>(await tx`select ${VEHICLE_J(tx)} as j from vehicles v where v.id = ${id}`)[0] ?? null);
}

export function getVehicleOrders(vehicleId: string): Promise<OrderRow[]> {
  return withUser(async tx => json<OrderRow>(await tx`select ${ORDER_J(tx)} as j from maintenance_orders o where o.vehicle_id = ${vehicleId} order by o.started_at desc`));
}

/** All letters, newest first (deduplicated per request: dashboard + list share it). */
export const getLetters = cache((): Promise<LetterRow[]> =>
  withUser(async tx => json<LetterRow>(await tx`select ${LETTER_J(tx)} as j from letters l order by l.letter_date desc, l.created_at desc`)));

// ───────── Letters register: search and pages ─────────

export const LETTER_KINDS = ['', 'out', 'pending', 'reply', 'in'] as const;
export type LetterKindFilter = (typeof LETTER_KINDS)[number];
export type LetterFilter = { kind?: LetterKindFilter; q?: string; from?: string; to?: string; page?: number };
export type LetterListRow = LetterRow & { parent: { id: string; number: string | null; subject: string; letter_date: string } | null; last_reply: string | null };
export const LETTER_PAGE = 50;

/** Search folding for Arabic text, as on the vehicles page: hamza/madda alef forms → ا, ة → ه, ى → ي, Arabic-Indic digits → 0-9,
 *  tatweel and tashkeel dropped (translate() deletes the characters of FROM past the end of TO, so those must stay last). */
const FOLD_FROM = 'أإآةى٠١٢٣٤٥٦٧٨٩ـًٌٍَُِّْٰ';
const FOLD_TO = 'اااهي0123456789';
const fold = (tx: Tx, col: string) => tx`translate(lower(coalesce(${tx(col)}::text, '')), ${FOLD_FROM}, ${FOLD_TO})`;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One page of the letters register: search by number, subject, sender/recipient, notes or vehicle code/plate, between two dates,
 *  in one type tab; plus how many letters each tab holds under the same search. RLS keeps it admin-only. */
export function getLetterPage(f: LetterFilter): Promise<{ rows: LetterListRow[]; total: number; counts: Record<LetterKindFilter, number> }> {
  const needle = likeNeedle(f.q);
  const from = f.from && ISO_DAY.test(f.from) ? f.from : null;
  const to = f.to && ISO_DAY.test(f.to) ? f.to : null;
  const kind: LetterKindFilter = LETTER_KINDS.includes(f.kind as LetterKindFilter) ? f.kind as LetterKindFilter : '';
  const page = Math.max(1, Math.floor(f.page ?? 1) || 1);
  return withUser(async tx => {
    const q = tx`translate(lower(${needle}::text), ${FOLD_FROM}, ${FOLD_TO})`;
    const where = tx`(${needle}::text is null
        or ${fold(tx, 'l.number')} like ${q} or ${fold(tx, 'l.subject')} like ${q} or ${fold(tx, 'l.recipient')} like ${q} or ${fold(tx, 'l.notes')} like ${q}
        or exists (select 1 from vehicles v where v.id = l.vehicle_id and (${fold(tx, 'v.code')} like ${q} or ${fold(tx, 'v.plate')} like ${q})))
      and (${from}::date is null or l.letter_date >= ${from}::date) and (${to}::date is null or l.letter_date <= ${to}::date)`;
    const ofKind = tx`(${kind}::text = '' or (${kind}::text = 'out' and l.direction = 'out') or (${kind}::text = 'pending' and l.status = 'pending')
      or (${kind}::text = 'reply' and l.direction = 'in' and l.reply_to is not null) or (${kind}::text = 'in' and l.direction = 'in' and l.reply_to is null))`;
    const rows = await tx<{ j: unknown }[]>`
      select ${LETTER_J(tx)} || jsonb_build_object(
        'parent', (select jsonb_build_object('id', r.id, 'number', r.number, 'subject', r.subject, 'letter_date', r.letter_date) from letters r where r.id = l.reply_to),
        'last_reply', (select max(c.letter_date) from letters c where c.reply_to = l.id)) as j
      from letters l where ${where} and ${ofKind}
      order by l.letter_date desc, l.created_at desc, l.id limit ${LETTER_PAGE} offset ${(page - 1) * LETTER_PAGE}`;
    const [c] = await tx<{ n_all: number; n_out: number; n_pending: number; n_reply: number; n_in: number }[]>`
      select count(*)::int as n_all, (count(*) filter (where l.direction = 'out'))::int as n_out,
        (count(*) filter (where l.status = 'pending'))::int as n_pending,
        (count(*) filter (where l.direction = 'in' and l.reply_to is not null))::int as n_reply,
        (count(*) filter (where l.direction = 'in' and l.reply_to is null))::int as n_in
      from letters l where ${where}`;
    const counts: Record<LetterKindFilter, number> = { '': c.n_all, out: c.n_out, pending: c.n_pending, reply: c.n_reply, in: c.n_in };
    return { rows: json<LetterListRow>(rows), total: counts[kind], counts };
  });
}

export function getVehicleLetters(vehicleId: string): Promise<LetterRow[]> {
  return withUser(async tx => json<LetterRow>(await tx`select ${LETTER_J(tx)} as j from letters l where l.vehicle_id = ${vehicleId} order by l.letter_date desc`));
}

const REF_J = (tx: Tx) => tx`jsonb_build_object('id', r.id, 'number', r.number, 'subject', r.subject, 'letter_date', r.letter_date, 'direction', r.direction, 'status', r.status)`;

export async function getLetter(id: string): Promise<LetterDetail | null> {
  if (!UUID.test(id)) return null;
  return withUser(async tx => {
    const [row] = await tx<{ j: Record<string, unknown> & { reply_to: string | null } }[]>`
      select ${LETTER_J(tx)} || jsonb_build_object(
        'letter_files', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from letter_files f where f.letter_id = l.id), '[]'::jsonb),
        'maintenance_orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'finished_at', o.finished_at)) from maintenance_orders o where o.letter_id = l.id), '[]'::jsonb)
      ) as j from letters l where l.id = ${id}`;
    if (!row) return null;
    const data = row.j;
    const [parent] = data.reply_to ? await tx`select ${REF_J(tx)} as j from letters r where r.id = ${data.reply_to}` : [];
    const replies = await tx`select ${REF_J(tx)} as j from letters r where r.reply_to = ${data.reply_to ?? id} order by r.letter_date, r.created_at`;
    return { ...data, parent: parent?.j ?? null, replies: replies.map(r => r.j) } as unknown as LetterDetail;
  });
}

export type OutLetter = { id: string; vehicle_id: string; number: string | null; subject: string; letter_date: string; status: 'pending' | 'replied' | 'received'; vehicles: { code: string } | null };
/** Outgoing letters an incoming letter can answer. */
export function getOutLetters(): Promise<OutLetter[]> {
  return withUser(async tx => json<OutLetter>(await tx`
    select jsonb_build_object('id', l.id, 'vehicle_id', l.vehicle_id, 'number', l.number, 'subject', l.subject, 'letter_date', l.letter_date, 'status', l.status,
      'vehicles', (select jsonb_build_object('code', v.code) from vehicles v where v.id = l.vehicle_id)) as j
    from letters l where l.direction = 'out'
      -- A reply cannot be registered for an archived vehicle's letter (0018), so those are not offered.
      and not exists (select 1 from vehicles v where v.id = l.vehicle_id and v.archived_at is not null)
    order by l.letter_date desc`));
}

export type SendLetter = { id: string; vehicle_id: string; direction: 'out' | 'in'; reply_to: string | null; number: string | null; subject: string; status: 'pending' | 'replied' | 'received'; letter_date: string };
/** Letters not yet attached to a maintenance order, for the send-to-maintenance form. */
export function getUnlinkedLetters(): Promise<SendLetter[]> {
  return withUser(async tx => json<SendLetter>(await tx`
    select jsonb_build_object('id', l.id, 'vehicle_id', l.vehicle_id, 'direction', l.direction, 'reply_to', l.reply_to, 'number', l.number,
      'subject', l.subject, 'status', l.status, 'letter_date', l.letter_date) as j
    from letters l where not exists (select 1 from maintenance_orders o where o.letter_id = l.id) order by l.letter_date desc`));
}

export type UserRow = { id: string; email: string; full_name: string | null; role: string | null; station_id: string | null; is_main: boolean; last_sign_in_at: string | null; created_at: string };
/** Accounts (admin only: admin_list_users raises «forbidden» for anyone else). */
export function listUsers(): Promise<UserRow[]> {
  return withUser(async tx => json<UserRow>(await tx`select to_jsonb(u) as j from admin_list_users() u`));
}

// ───────── Audit trail (admins only: RLS returns nothing to anyone else) ─────────

export type AuditFilter = { entity?: string; action?: string; actor?: string; vehicle?: string; from?: string; to?: string; page?: number };
export const AUDIT_PAGE = 50;
const like = (s?: string) => (s ? `%${s.replace(/[\\%_]/g, '\\$&')}%` : null);
const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

/** One page of the audit trail, newest first, with the code of the vehicle each entry belongs to.
 *  A vehicle deleted since keeps its history: its code is taken from its own audit entries (entity «vehicles», label = code). */
export function getAudit(f: AuditFilter): Promise<{ rows: AuditRow[]; total: number }> {
  const entity = f.entity || null, action = f.action || null, actor = like(f.actor), vehicle = like(f.vehicle), from = day(f.from), to = day(f.to);
  const page = Math.max(1, f.page ?? 1);
  return withUser(async tx => {
    const where = tx`(${entity}::text is null or a.entity = ${entity}) and (${action}::text is null or a.action = ${action})
        and (${actor}::text is null or a.actor_email ilike ${actor} or a.actor_name ilike ${actor})
        and (${vehicle}::text is null or v.code ilike ${vehicle}
          or a.vehicle_id::text in (select x.entity_id from audit_log x where x.entity = 'vehicles' and x.label ilike ${vehicle}))
        and (${from}::date is null or a.at >= (${from}::date)::timestamp at time zone 'Asia/Hebron')
        and (${to}::date is null or a.at < ((${to}::date) + 1)::timestamp at time zone 'Asia/Hebron')`;
    const rows = await tx<AuditRow[]>`
      select a.id::int, to_jsonb(a.at) #>> '{}' as at, a.actor_email, a.actor_name, a.actor_role, a.action, a.entity, a.entity_id, a.label,
             a.vehicle_id, coalesce(v.code, (select x.label from audit_log x where x.entity = 'vehicles' and x.entity_id = a.vehicle_id::text order by x.id desc limit 1)) as vehicle_code,
             a.old_data, a.new_data
      from audit_log a left join vehicles v on v.id = a.vehicle_id
      where ${where}
      order by a.id desc limit ${AUDIT_PAGE} offset ${(page - 1) * AUDIT_PAGE}`;
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from audit_log a left join vehicles v on v.id = a.vehicle_id where ${where}`;
    return { rows, total: n };
  });
}

/** The latest entries of one vehicle's own history (its edits, orders, letters, photos, archive). */
export function getVehicleAudit(vehicleId: string, limit = 15): Promise<AuditRow[]> {
  if (!UUID.test(vehicleId)) return Promise.resolve([]);
  return withUser(tx => tx<AuditRow[]>`
    select a.id::int, to_jsonb(a.at) #>> '{}' as at, a.actor_email, a.actor_name, a.actor_role, a.action, a.entity, a.entity_id, a.label,
           a.vehicle_id, null::text as vehicle_code, a.old_data, a.new_data
    from audit_log a where a.vehicle_id = ${vehicleId} order by a.id desc limit ${limit}`);
}

/** Walks the hash chain (admins only). */
export function verifyAudit(): Promise<{ ok: boolean; checked: number; first_bad: number | null }> {
  return withUser(async tx => {
    const [r] = await tx<{ ok: boolean; checked: string; first_bad: string | null }[]>`select ok, checked, first_bad from audit_verify()`;
    return { ok: r.ok, checked: Number(r.checked), first_bad: r.first_bad === null ? null : Number(r.first_bad) };
  });
}

// ───────── Private files ─────────

const fileSecret = () => {
  const s = process.env.FILE_SECRET ?? process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('FILE_SECRET must be set (32+ characters)');
  return s;
};
/** HMAC over action, path and expiry: a link only works for that file, that action and that hour. */
export const fileSig = (action: 'get' | 'put', path: string, exp: number) => createHmac('sha256', fileSecret()).update(`${action}\n${path}\n${exp}`).digest('base64url');

/** 1–2 hour links for private files, keyed by storage path. Only called for files the user can already see (RLS).
 *  The expiry is rounded to the hour so a link stays identical within it and the browser can cache the image. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const exp = (Math.floor(Date.now() / 3_600_000) + 2) * 3600;
  const out: Record<string, string> = {};
  for (const p of paths) out[p] = `/api/files/${p}?exp=${exp}&sig=${fileSig('get', p, exp)}`;
  return out;
}

export type VehiclePhoto = { id: string; side: PhotoSide; url: string };
/** A vehicle's photos by view (photos without a view are not shown), each with a signed link. */
export async function getVehiclePhotos(vehicleId: string): Promise<VehiclePhoto[]> {
  if (!UUID.test(vehicleId)) return [];
  const rows = await withUser(tx => tx<{ id: string; side: PhotoSide; path: string }[]>`select id, side, path from vehicle_photos where vehicle_id = ${vehicleId} and side is not null`);
  const urls = await signedUrls(rows.map(r => r.path));
  return rows.map(r => ({ id: r.id, side: r.side, url: urls[r.path] }));
}
