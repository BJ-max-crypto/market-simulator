import { verifyToken } from '@clerk/nextjs/server';
import { database } from '../../web/queue.mjs';
import { workspace } from '../../web/access.mjs';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default function handler(req, res) {
  const origin = process.env.SIMULATE_ORIGIN ||
    (process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:3000');
  return workspace(req, res, async token => {
    if (!process.env.CLERK_SECRET_KEY) return;
    const claims = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
      authorizedParties: [origin],
    });
    if (claims.sid && claims.azp === origin && claims.sts !== 'pending') return claims.sub;
  }, database);
}
