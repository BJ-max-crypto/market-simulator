import {answerLength, ideaText, questions} from './intake.mjs';

export const production = 'https://simulate.sapian.io';
export const reviewPath = '/workspace/account?review=1';
export const draftKey = 'simulate.draft.v1';

export function validDraft(answers) {
  return Array.isArray(answers) && answers.length === questions.length &&
    answers.every(value => typeof value === 'string' && value.length <= 1000) &&
    answerLength(answers) <= 1000 && Boolean(ideaText(answers));
}

export function fromWindow(event, peer, origin) {
  return Boolean(peer && origin && event.source === peer && event.origin === origin);
}

export function sendDraft(answers, done) {
  const tab = window.open(production + reviewPath + '&transfer=1', '_blank');
  if (!tab) {
    done('Allow a new tab for Sapian and try again. Your draft is still here.');
    return;
  }
  const timer = setTimeout(() => finish('Sapian did not confirm receipt. Keep this tab open and retry when the workspace is available.'), 15000);
  function finish(message) {
    clearTimeout(timer);
    window.removeEventListener('message', receive);
    done(message);
  }
  function receive(event) {
    if (!fromWindow(event, tab, production)) return;
    if (event.data === 'simulate-ready') tab.postMessage({type:'simulate-draft', answers}, production);
    if (event.data === 'simulate-saved') finish('Continue in the Sapian tab. Your original draft is saved here.');
  }
  window.addEventListener('message', receive);
  return () => finish('');
}

// Browser origin matters here. The proxy and the direct deployment can
// present the same upstream Host header, so a server redirect could loop.
export function startOnSapian(origin, live, answers) {
  return Boolean(live && origin.endsWith('.vercel.app') && !answers.some(Boolean));
}

export function draftOrigins(env) {
  const origins = new Set();
  const preview = env.SIMULATE_PREVIEW_ORIGIN || '';
  if (/^https:\/\/[a-z0-9-]+\.preview\.chatgpt\.site$/.test(preview)) origins.add(preview);
  if (env.VERCEL_ENV === 'production') {
    origins.add('https://market-simulator-green.vercel.app');
    for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
      if (/^market-simulator-[a-z0-9-]+\.vercel\.app$/.test(host)) origins.add('https://' + host);
    }
  }
  return [...origins];
}
