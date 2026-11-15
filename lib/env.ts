// Production Supabase project (CDVMS-EU, Frankfurt). Both values are public by design:
// the publishable key only grants what RLS allows, and RLS is admin-only.
const DEFAULT_URL = 'https://gwbffifywvrtprhxxbqh.supabase.co';
const DEFAULT_KEY = 'sb_publishable_zWZqfwgEx3bzDTxeLyxGZQ_ZjoxzDNz';

// Optional overrides (local dev, another project). Deliberately not NEXT_PUBLIC_*: only server code reads them.
export const SUPABASE_URL = () => process.env.SUPABASE_URL || DEFAULT_URL;
export const SUPABASE_KEY = () => process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_KEY;
