import {checkClerk} from '../web/clerk-check.mjs';

if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_URL?.startsWith('market-simulator-')) {
  console.log('SIMULATE Clerk check', await checkClerk(process.env));
}
