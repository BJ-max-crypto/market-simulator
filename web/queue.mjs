import { runMock } from './mock.mjs';

export async function rpc(name, args = {}) {
  return database('rpc/' + name, args);
}

export async function database(path, args) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const url = new URL(process.env.SUPABASE_URL);
  if (!key || url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) {
    throw new Error('Check Supabase server configuration');
  }
  const response = await fetch(new URL('/rest/v1/' + path, url), {
    method: args ? 'POST' : 'GET',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (error?.message === 'Run limit reached') throw new RangeError('Quota');
    if (path === 'rpc/enqueue_claude' && error?.message === 'Invalid idea' && args.body.length > 1000) {
      throw Object.assign(new Error('Draft exceeds database limit'), {code:'draft_rejected'});
    }
    throw new Error('Queue request failed');
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function processNext(call = rpc, run = runMock) {
  const job = await call('claim_mock');
  if (!job) return 'idle';
  let result = null;
  try {
    result = await run(job.idea);
  } catch {
    console.error('Mock engine failed');
  }
  // If saving fails, let the lease expire so another worker can recover.
  const saved = await call('finish_mock', {
    job_id: job.id, lease: job.lease, result,
  });
  if (!saved) return 'expired';
  return result ? 'completed' : 'failed';
}
