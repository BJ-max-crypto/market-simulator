import { setTimeout as delay } from 'node:timers/promises';
import { processNext } from './queue.mjs';

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in the worker environment.');
  process.exit(1);
}

while (true) {
  try {
    const status = await processNext();
    if (status === 'idle') await delay(3000);
    else console.info('Mock run', status);
  } catch {
    console.error('Queue unavailable. Check the connection, key and migration.');
    await delay(10000);
  }
}
