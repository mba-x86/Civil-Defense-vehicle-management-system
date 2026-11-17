import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { Workshop, LetterDetail, LetterRow, OrderRow, Station, VehicleRow, VehicleType } from '@/lib/types';

const VEHICLE_SELECT = '*, vehicle_types(name), stations(name)';
const ORDER_SELECT = '*, workshops(name, phone, address), vehicles(code, plate, vehicle_types(name), stations(name)), letters(number, subject), maintenance_stage_notes(id, stage, note, created_at)';
const LETTER_SELECT = '*, vehicles(code, plate, vehicle_types(name), stations(name))';

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

/** The whole fleet, deduplicated per request (layout + page share it). Fleets are hundreds of rows, not millions. */
export const getFleet = cache(async (): Promise<VehicleRow[]> => {
  const s = await createClient();
  return check(await s.from('vehicles').select(VEHICLE_SELECT).order('code'), 'fleet') as VehicleRow[];
});

export const getTypes = cache(async (): Promise<VehicleType[]> => {
  const s = await createClient();
  return check(await s.from('vehicle_types').select('*').order('name'), 'types');
});

export const getWorkshops = cache(async (): Promise<Workshop[]> => {
  const s = await createClient();
  return check(await s.from('workshops').select('*').order('name'), 'workshops') as Workshop[];
});

export async function getWorkshop(id: string): Promise<Workshop | null> {
  const s = await createClient();
  const { data, error } = await s.from('workshops').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`workshop: ${error.message}`);
  return data as Workshop | null;
}

/** Every work order sent to a workshop, newest first. */
export async function getWorkshopOrders(id: string): Promise<OrderRow[]> {
  const s = await createClient();
  return check(await s.from('maintenance_orders').select(ORDER_SELECT).eq('workshop_id', id).order('started_at', { ascending: false }), 'workshop orders') as OrderRow[];
}

/** Per-workshop load derived from its orders (a workshop with no open order is «متاحة»). */
export async function getWorkshopLoad(): Promise<Map<string, { open: number; total: number; last: string | null }>> {
  const s = await createClient();
  const rows = check(await s.from('maintenance_orders').select('workshop_id, finished_at, started_at').not('workshop_id', 'is', null), 'workshop load') as { workshop_id: string; finished_at: string | null; started_at: string }[];
  const m = new Map<string, { open: number; total: number; last: string | null }>();
  for (const r of rows) {
    const x = m.get(r.workshop_id) ?? { open: 0, total: 0, last: null };
    x.total++; if (!r.finished_at) x.open++;
    if (!x.last || r.started_at > x.last) x.last = r.started_at;
    m.set(r.workshop_id, x);
  }
  return m;
}

export const getStations = cache(async (): Promise<Station[]> => {
  const s = await createClient();
  return check(await s.from('stations').select('*').order('name'), 'stations');
});

export const getOpenOrders = cache(async (): Promise<OrderRow[]> => {
  const s = await createClient();
  return check(await s.from('maintenance_orders').select(ORDER_SELECT).is('finished_at', null).order('started_at'), 'open orders') as OrderRow[];
});

export async function getRecentFinished(limit = 10): Promise<OrderRow[]> {
  const s = await createClient();
  return check(
    await s.from('maintenance_orders').select(ORDER_SELECT).not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(limit),
    'finished orders',
  ) as OrderRow[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getVehicle(id: string): Promise<VehicleRow | null> {
  if (!UUID.test(id)) return null;
  const s = await createClient();
  const { data, error } = await s.from('vehicles').select(VEHICLE_SELECT).eq('id', id).maybeSingle();
  if (error) throw new Error(`vehicle: ${error.message}`);
  return data as VehicleRow | null;
}

export async function getVehicleOrders(vehicleId: string): Promise<OrderRow[]> {
  const s = await createClient();
  return check(await s.from('maintenance_orders').select(ORDER_SELECT).eq('vehicle_id', vehicleId).order('started_at', { ascending: false }), 'vehicle orders') as OrderRow[];
}

/** All letters, newest first (deduplicated per request: dashboard + list share it). */
export const getLetters = cache(async (): Promise<LetterRow[]> => {
  const s = await createClient();
  return check(await s.from('letters').select(LETTER_SELECT).order('letter_date', { ascending: false }).order('created_at', { ascending: false }), 'letters') as LetterRow[];
});

export async function getVehicleLetters(vehicleId: string): Promise<LetterRow[]> {
  const s = await createClient();
  return check(await s.from('letters').select(LETTER_SELECT).eq('vehicle_id', vehicleId).order('letter_date', { ascending: false }), 'vehicle letters') as LetterRow[];
}

export async function getLetter(id: string): Promise<LetterDetail | null> {
  if (!UUID.test(id)) return null;
  const s = await createClient();
  const { data, error } = await s.from('letters').select(`${LETTER_SELECT}, letter_files(*), maintenance_orders(id, finished_at)`).eq('id', id).maybeSingle();
  if (error) throw new Error(`letter: ${error.message}`);
  if (!data) return null;
  const REF = 'id, number, subject, letter_date, direction, status';
  const [parent, replies] = await Promise.all([
    data.reply_to ? s.from('letters').select(REF).eq('id', data.reply_to).maybeSingle() : Promise.resolve({ data: null, error: null }),
    s.from('letters').select(REF).eq('reply_to', data.reply_to ?? id).order('letter_date').order('created_at'),
  ]);
  if (parent.error) throw new Error(`letter parent: ${parent.error.message}`);
  if (replies.error) throw new Error(`letter replies: ${replies.error.message}`);
  return { ...data, parent: parent.data, replies: replies.data ?? [] } as unknown as LetterDetail;
}

export type OutLetter = { id: string; vehicle_id: string; number: string | null; subject: string; letter_date: string; status: 'pending' | 'replied' | 'received'; vehicles: { code: string } | null };
/** Outgoing letters an incoming letter can answer. */
export async function getOutLetters(): Promise<OutLetter[]> {
  const s = await createClient();
  return check(await s.from('letters').select('id, vehicle_id, number, subject, letter_date, status, vehicles(code)').eq('direction', 'out').order('letter_date', { ascending: false }), 'out letters') as unknown as OutLetter[];
}

export type SendLetter = { id: string; vehicle_id: string; direction: 'out' | 'in'; reply_to: string | null; number: string | null; subject: string; status: 'pending' | 'replied' | 'received'; letter_date: string };
/** Letters not yet attached to a maintenance order, for the send-to-maintenance form. */
export async function getUnlinkedLetters(): Promise<SendLetter[]> {
  const s = await createClient();
  const rows = check(await s.from('letters').select('id, vehicle_id, direction, reply_to, number, subject, status, letter_date, maintenance_orders(id)').order('letter_date', { ascending: false }), 'unlinked letters') as (SendLetter & { maintenance_orders: unknown[] })[];
  return rows.filter(r => r.maintenance_orders.length === 0).map(({ maintenance_orders: _, ...r }) => r);
}

/** One-hour signed URLs for private files, keyed by storage path. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const s = await createClient();
  const { data, error } = await s.storage.from('letters').createSignedUrls(paths, 3600);
  if (error) throw new Error(`signed urls: ${error.message}`);
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}
