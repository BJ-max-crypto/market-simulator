import { rpc } from './queue.mjs';

// A missing job and a fresh lease must be rejected without claiming any work.
try {
  const saved = await rpc('finish_mock', {
    job_id: crypto.randomUUID(),
    lease: crypto.randomUUID(),
    result: null,
  });
  if (saved !== false) throw new Error();
  console.log('Supabase queue reachable. Unknown lease rejected.');
} catch {
  console.error('Check the Supabase URL, server key, network and queue migration.');
  process.exitCode = 1;
}
