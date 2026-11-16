'use client';

import { useState } from 'react';
import { FormShell } from '@/components/FormShell';
import { FileUploader } from '@/components/FileUploader';
import { addLetterFiles } from '@/lib/actions';

/** Adds more scans to an existing letter; remounts after saving so the list starts empty. */
export function AddFiles({ id, supabaseUrl, supabaseKey }: { id: string; supabaseUrl: string; supabaseKey: string }) {
  const [n, setN] = useState(0);
  return (
    <FormShell key={n} action={addLetterFiles} id={id} submitLabel="حفظ الملفات" onDone={() => setN(x => x + 1)}>
      <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="إضافة ملفات" />
    </FormShell>
  );
}
