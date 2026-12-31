import { sessionOwner } from '../../web/clerk-config.mjs';
import { createClerkClient, verifyToken } from '@clerk/nextjs/server';
import { database } from '../../web/queue.mjs';
import { workspace } from '../../web/access.mjs';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default function handler(req, res) {
  const getSession = req.method === 'POST' ? id => createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY?.trim()
  }).sessions.getSession(id) : undefined;
  return workspace(req, res, token => sessionOwner(token, process.env, verifyToken, getSession), database);
}
