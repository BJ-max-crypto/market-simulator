import { sessionOwner } from '../../web/clerk-config.mjs';
import { verifyToken } from '@clerk/nextjs/server';
import { database } from '../../web/queue.mjs';
import { workspace } from '../../web/access.mjs';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default function handler(req, res) {
  return workspace(req, res, token => sessionOwner(token, process.env, verifyToken), database);
}
