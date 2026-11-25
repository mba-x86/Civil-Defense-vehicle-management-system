import { cache } from 'react';
import { createHmac } from 'node:crypto';
import { withUser } from '@/lib/auth';
import type { Tx } from '@/lib/db';
import type { Workshop, LetterDetail, LetterRow, OrderRow, Station, VehicleRow, VehicleType } from '@/lib/types';

// Rows are built as JSON in SQL (embedded relations included), so dates and timestamps arrive as ISO strings,
// the same shape the pages were written against. RLS still decides which rows and relations are visible.

const VEHICLE_J = (tx: Tx) => tx`to_jsonb(v) || jsonb_build_object(
  'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
  'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))`;

const ORDER_J = (tx: Tx) => tx`to_jsonb(o) || jsonb_build_object(
  'workshops', (select jsonb_build_object('name', w.name, 'phone', w.phone, 'address', w.address) from workshops w where w.id = o.workshop_id),
  'vehicles', (select jsonb_build_object('code', v.code, 'plate', v.plate,
      'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
      'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))
    from vehicles v where v.id = o.vehicle_id),
  'letters', (select jsonb_build_object('number', l.number, 'subject', l.subject) from letters l where l.id = o.letter_id),
  'maintenance_stage_notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'stage', n.stage, 'note', n.note, 'created_at', n.created_at) order by n.created_at)
    from maintenance_stage_notes n where n.order_id = o.id), '[]'::jsonb))`;

const LETTER_J = (tx: Tx) => tx`to_jsonb(l) || jsonb_build_object(
  'vehicles', (select jsonb_build_object('code', v.code, 'plate', v.plate,
      'vehicle_types', (select jsonb_build_object('name', t.name) from vehicle_types t where t.id = v.type_id),
      'stations', (select jsonb_build_object('name', s.name) from stations s where s.id = v.station_id))
    from vehicles v where v.id = l.vehicle_id))`;

const json = <T>(rows: { j: unknown }[]) => rows.map(r => r.j) as T[];

/** The whole fleet, deduplicated per request (layout + page share it). Fleets are hundreds of rows, not millions. */
export const getFleet = cache((): Promise<VehicleRow[]> =>
  withUser(async tx => json<VehicleRow>(await tx`select ${VEHICLE_J(tx)} as j from vehicles v order by v.code`)));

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
    from letters l where l.direction = 'out' order by l.letter_date desc`));
}

export type SendLetter = { id: string; vehicle_id: string; direction: 'out' | 'in'; reply_to: string | null; number: string | null; subject: string; status: 'pending' | 'replied' | 'received'; letter_date: string };
/** Letters not yet attached to a maintenance order, for the send-to-maintenance form. */
export function getUnlinkedLetters(): Promise<SendLetter[]> {
  return withUser(async tx => json<SendLetter>(await tx`
    select jsonb_build_object('id', l.id, 'vehicle_id', l.vehicle_id, 'direction', l.direction, 'reply_to', l.reply_to, 'number', l.number,
      'subject', l.subject, 'status', l.status, 'letter_date', l.letter_date) as j
    from letters l where not exists (select 1 from maintenance_orders o where o.letter_id = l.id) order by l.letter_date desc`));
}

export type UserRow = { id: string; email: string; full_name: string | null; role: string | null; station_id: string | null; last_sign_in_at: string | null; created_at: string };
/** Accounts (admin only: admin_list_users raises «forbidden» for anyone else). */
export function listUsers(): Promise<UserRow[]> {
  return withUser(async tx => json<UserRow>(await tx`select to_jsonb(u) as j from admin_list_users() u`));
}

// ───────── Private files ─────────

const fileSecret = () => {
  const s = process.env.FILE_SECRET ?? process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('FILE_SECRET must be set (32+ characters)');
  return s;
};
/** HMAC over action, path and expiry: a link only works for that file, that action and that hour. */
export const fileSig = (action: 'get' | 'put', path: string, exp: number) => createHmac('sha256', fileSecret()).update(`${action}\n${path}\n${exp}`).digest('base64url');

/** One-hour links for private files, keyed by storage path. Only called for letters the user can already see (RLS). */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const out: Record<string, string> = {};
  for (const p of paths) out[p] = `/api/files/${p}?exp=${exp}&sig=${fileSig('get', p, exp)}`;
  return out;
}
