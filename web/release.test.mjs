import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('targeted release skips other projects and refuses unidentified builds',()=>{
  for(const [url,allowed] of [['market-simulator-abc.vercel.app',true],
    ['simulate-customer-population-abc.vercel.app',false],['',false]]){
    for(const step of ['ignore','build']){
      const result=spawnSync('sh',['scripts/vercel-release.sh',step],{env:{
        PATH:process.env.PATH,GIT_DIR:'/dev/null',VERCEL_URL:url,
        VERCEL_GIT_COMMIT_MESSAGE:'[market-simulator-only] Publish intake'
      }});
      assert.equal(result.status, Number(step==='ignore'?allowed:!allowed));
    }
  }
});
