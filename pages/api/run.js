import { sessionOwner } from '../../web/clerk-config.mjs';
import { createClerkClient, verifyToken } from '@clerk/nextjs/server';
import { database } from '../../web/queue.mjs';
import { workspace } from '../../web/access.mjs';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default function handler(req, res) {
  const getSession = id => createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY?.trim()
  }).sessions.getSession(id);
  // Only fixed diagnostic codes are safe to emit.
  const report = reason => console.warn('SIMULATE auth', reason);
  const verify = token => sessionOwner(
    token, process.env, verifyToken, getSession, req.headers['x-simulate-session'], report
  );
  return workspace(req, res, verify, database);
}
