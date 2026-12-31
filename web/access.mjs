import {answerLength, ideaText, questions} from './intake.mjs';
export async function workspace(req, res, verify, db) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).end();
  let owner;
  try {
    owner = await verify(token);
    if (!/^user_[a-zA-Z0-9]+$/.test(owner)) return res.status(401).end();
  } catch (error) {
    if(error.name==='ClerkConfiguration')return res.status(503).json({error:'identity_configuration'});
    if(error.name==='ClerkUnavailable')return res.status(503).json({error:'identity_unavailable'});
    return res.status(401).end();
  }

  try {
    const filter = 'owner_id=eq.' + owner;
    const [founder] = await db('founders?' + filter + '&select=owner_id,invited_at,adult_confirmed_at,run_limit');
    if (founder?.owner_id !== owner || !founder.invited_at || !founder.adult_confirmed_at) {
      return res.status(403).end();
    }
    if (req.method === 'POST') {
      if (req.body?.consent !== 'beta-1') return res.status(400).end();
      const { answers, id } = req.body ?? {};
      let idea = req.body?.idea;
      if (answers !== undefined) {
        if (!Array.isArray(answers) || answers.length !== questions.length ||
            !answers.every(value => typeof value === 'string') || answerLength(answers) > 1000) {
          return res.status(400).end();
        }
        idea = ideaText(answers);
      } else if (idea?.length > 1000) {
        return res.status(400).end();
      }
      if (typeof idea !== 'string' || !idea.trim() ||
          !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
        return res.status(400).end();
      }
      await db('rpc/enqueue_claude', { founder: owner, request_id: id, body: idea.trim() });
      return res.status(202).json({ id });
    }
    const runs = await db('runs?' + filter +
      '&select=id,status,consent_version,created_at,ideas(idea_text),reports(report)&order=created_at.desc');
    return res.json({ limit: founder.run_limit, runs });
  } catch (error) {
    if (error.code === 'draft_rejected') return res.status(422).end();
    return res.status(error instanceof RangeError ? 429 : 503).end();
  }
}
