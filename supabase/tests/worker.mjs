// Exercise the worker against the disposable database with a local SQL transport.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { processNext } from '../../web/queue.mjs';

function sql(input) {
  return execFileSync('docker', ['exec', '-i', process.argv[2], 'psql',
    '-U', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1'], {
    input: 'set role service_role;\n' + input, encoding: 'utf8',
  }).trim();
}

sql("insert into founders values ('worker',now(),now(),1); select enqueue_mock('worker',gen_random_uuid(),'Sample calendar');");
const status = await processNext(async (name, args) => {
  if (name === 'claim_mock') return JSON.parse(sql('select claim_mock();'));
  const report = Buffer.from(JSON.stringify(args.result)).toString('hex');
  return sql(`select finish_mock('${args.job_id}', '${args.lease}',
    convert_from(decode('${report}', 'hex'), 'UTF8')::jsonb);`) === 't';
});
assert.equal(status, 'completed');
assert.equal(sql("select report #>> '{overall,responses}' from reports where owner_id='worker';"), '150');
