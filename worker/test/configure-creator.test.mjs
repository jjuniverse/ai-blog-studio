import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveDatabaseId} from '../scripts/configure-creator.mjs';
const uuid='12345678-1234-1234-1234-123456789abc';
const env={CLOUDFLARE_ACCOUNT_ID:'account',CLOUDFLARE_API_TOKEN:'placeholder'};
const ok=(result,rest={})=>new Response(JSON.stringify({success:true,result,...rest}));
test('honors explicit UUID without calling Cloudflare',async()=>assert.equal(await resolveDatabaseId({...env,CREATOR_D1_DATABASE_ID:uuid},()=>{throw Error('unexpected API call')}),uuid));
test('reuses exact-name database without creating duplicate',async()=>{
  const methods=[];
  const id=await resolveDatabaseId(env,async (url,opts)=>{methods.push(opts.method);return ok([{uuid,name:'creator-studio'}]);});
  assert.equal(id,uuid);assert.deepEqual(methods,['GET']);
});
test('creates exactly one missing database',async()=>{
  const methods=[];
  const id=await resolveDatabaseId(env,async (url,opts)=>{methods.push(opts.method);if(opts.method==='GET')return ok([]);assert.deepEqual(JSON.parse(opts.body),{name:'creator-studio'});return ok({uuid,name:'creator-studio'});});
  assert.equal(id,uuid);assert.deepEqual(methods,['GET','POST']);
});
test('missing API permissions must fail before creation',async()=>{
  const methods=[];
  await assert.rejects(()=>resolveDatabaseId(env,async (url,opts)=>{methods.push(opts.method);return new Response(JSON.stringify({success:false,errors:[{code:10000}]}),{status:403});}),/D1 Write permission/);
  assert.deepEqual(methods,['GET']);
});
