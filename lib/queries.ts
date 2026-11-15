import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { OrderRow, Station, VehicleRow, VehicleType } from '@/lib/types';

const VEHICLE_SELECT = '*, vehicle_types(name), stations(name)';
const ORDER_SELECT = '*, vehicles(code, plate, vehicle_types(name), stations(name))';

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
