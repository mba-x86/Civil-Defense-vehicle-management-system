import type { VehicleStatus } from '@/lib/domain';

export type RefRow = { id: string; name: string };
export type Workshop = { id: string; name: string; phone: string; address: string; notes: string | null };
export type VehicleType = RefRow & { description: string | null };
export type Station = RefRow & { governorate: string | null; phone: string | null };

export type Vehicle = {
  id: string; updated_at?: string; code: string; plate: string | null; vin: string | null; make: string | null; model: string | null;
  year: number | null; fuel: string | null; mileage_km: number | null; equipment: string | null; notes: string | null;
  type_id: string; station_id: string; status: VehicleStatus; is_running: boolean;
  insurance_expiry: string | null; license_expiry: string | null; next_service_date: string | null;
  /** Archived vehicles keep their whole history but leave the operational fleet. */
  archived_at?: string | null; archived_by?: string | null; archive_reason?: string | null;
};
export type VehicleRow = Vehicle & { vehicle_types: { name: string } | null; stations: { name: string } | null };

export type OrderRow = {
  id: string; vehicle_id: string; kind: 'periodic' | 'corrective' | 'emergency';
  priority: 'normal' | 'high' | 'urgent'; description: string; workshop: string | null; workshop_id: string | null; workshops: Pick<Workshop, 'name' | 'phone' | 'address'> | null;
  expected_date: string | null; stage: number; started_at: string; finished_at: string | null;
  running: boolean; letter_id: string | null; letters: { number: string | null; subject: string } | null; maintenance_stage_notes: StageNote[];
  vehicles: { code: string; plate: string | null; vehicle_types: { name: string } | null; stations: { name: string } | null } | null;
};

export type FormState = { done?: boolean; error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> } | undefined;

export type LetterStatus = 'pending' | 'replied' | 'received';
export type LetterDirection = 'out' | 'in';
export type StageNote = { id: string; stage: number; note: string; created_at: string };
export type LetterFile = { id: string; letter_id: string; kind: 'letter'; path: string; name: string; size: number; mime: string };
export type Letter = {
  id: string; vehicle_id: string; direction: LetterDirection; number: string | null; subject: string; recipient: string | null; letter_date: string;
  status: LetterStatus; reply_to: string | null; notes: string | null; created_at: string;
};
export type LetterRow = Letter & { vehicles: { code: string; plate: string | null; vehicle_types: { name: string } | null; stations: { name: string } | null } | null };
export type LetterRef = { id: string; number: string | null; subject: string; letter_date: string; direction: LetterDirection; status: LetterStatus };
/** `parent`: the outgoing letter this reply answers. `replies`: every reply in the thread (to this letter, or to its parent when this is a reply). */
export type LetterDetail = LetterRow & { letter_files: LetterFile[]; maintenance_orders: { id: string; finished_at: string | null }[]; parent: LetterRef | null; replies: LetterRef[] };
