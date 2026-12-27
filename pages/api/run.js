import { runMock } from '../../web/mock.mjs';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

let active = 0;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  if (active >= 3) return res.status(429).end();
  active++;
  try {
    const report = await runMock(req.body?.idea);
    res.json(report);
  } catch (error) {
    res.status(error instanceof RangeError ? 400 : 503).end();
  } finally {
    active--;
  }
}
