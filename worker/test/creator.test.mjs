import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
const migration=readFileSync(new URL('../migrations/0001_creator_studio.sql',import.meta.url),'utf8');
const tokens={admin:'admin-secret-123456789',dot:'dot-token-1234567890',bird:'bird-token-1234567890',pickle:'pickle-token-1234567890',publisher:'publish-token-1234567890'};
function setup(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec(migration);
  const prepare=(sql,args=[])=>({
    bind:(...next)=>prepare(sql,next),
    first:async()=>sqlite.prepare(sql).get(...args)??null,
    all:async()=>({results:sqlite.prepare(sql).all(...args)}),
    run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}),
    _run:()=>({meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}})
  });
  const db={prepare:sql=>prepare(sql),batch:async stmts=>{sqlite.exec('BEGIN');try{const results=stmts.map(s=>s._run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
  const env={CREATOR_DB:db,STUDIO_PASSWORD:tokens.admin,DOT_TOKEN:tokens.dot,BIRD_TOKEN:tokens.bird,PICKLE_TOKEN:tokens.pickle,PUBLISHER_TOKEN:tokens.publisher,AUTH_LIMIT:{limit:async()=>({success:true})}};
  const call=async(role,path,body)=>{const headers={'Content-Type':'application/json'};if(role==='admin')headers['X-Studio-Passphrase']=tokens.admin;else if(tokens[role])headers.Authorization='Bearer '+tokens[role];const res=await worker.fetch(new Request('https://test.example/studio/v1'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env);return [res.status,await res.json()]};
  return {call,env,sqlite};
}
const draft={project:'todaypick',title:'테스트 원고',body:'검증된 테스트용 본문',sources:[{title:'출처',url:'https://example.com/source'}],availableAt:'2026-01-01T09:00:00+09:00'};
test('source registration, scoped queues, exclusive claims, review and separate publication records',async()=>{
  const {call}=setup();
  assert.equal((await call('anon','/workspace'))[0],401);
  assert.equal((await call('bird','/workspace'))[0],403);
  assert.equal((await call('bird','/sources',draft))[0],403);
  const [created,info]=await call('dot','/sources',draft);assert.equal(created,201);assert.equal(info.jobCount,5);
  assert.equal((await call('dot','/sources',{...draft,title:'테스트  원고!'}))[0],409);
  const [,workspace]=await call('admin','/workspace');assert.equal(workspace.sources.length,1);assert.equal(workspace.jobs.length,5);
  const [,bird]=await call('bird','/jobs');assert.deepEqual(bird.jobs.map(j=>j.kind),['naver']);
  const [,pickle]=await call('pickle','/jobs');const vid=pickle.jobs[0];assert.equal(vid.kind,'video');
  assert.equal((await call('bird','/jobs/'+vid.id+'/claim',{}))[0],403);
  assert.equal((await call('publisher','/jobs/'+vid.id+'/publish',{channel:'youtubeShorts',url:'https://youtube.com/shorts/test123'}))[0],409);
  const calls=await Promise.all([call('pickle','/jobs/'+vid.id+'/claim',{}),call('pickle','/jobs/'+vid.id+'/claim',{})]);assert.deepEqual(calls.map(c=>c[0]).sort(),[200,409]);
  const lease=calls.find(c=>c[0]===200)[1].leaseToken;
  assert.equal((await call('pickle','/jobs/'+vid.id+'/complete',{leaseToken:lease,result:{title:'영상',body:'설명'}}))[0],400);
  const result={title:'영상',body:'설명',assets:[{label:'영상 파일',url:'https://example.com/test.mp4'}]};
  assert.equal((await call('pickle','/jobs/'+vid.id+'/complete',{leaseToken:'wrong',result}))[0],409);
  assert.equal((await call('pickle','/jobs/'+vid.id+'/complete',{leaseToken:lease,result}))[0],200);
  assert.equal((await call('pickle','/jobs/'+vid.id+'/approve',{}))[0],403);
  assert.equal((await call('admin','/jobs/'+vid.id+'/approve',{}))[0],200);
  assert.equal((await call('publisher','/jobs/'+vid.id+'/publish',{channel:'youtubeShorts',url:'https://example.com/fake'}))[0],409);
  assert.equal((await call('publisher','/jobs/'+vid.id+'/publish',{channel:'youtubeShorts',url:'https://youtube.com/shorts/test123'}))[0],201);
  assert.equal((await call('publisher','/jobs/'+vid.id+'/publish',{channel:'youtubeShorts',url:'https://youtube.com/shorts/test123'}))[0],200);
  assert.equal((await call('publisher','/jobs/'+vid.id+'/publish',{channel:'facebookReels',url:'https://facebook.com/reel/123'}))[0],201);
  const [,done]=await call('admin','/workspace');assert.equal(done.publications.length,2);
});
test('future jobs, Naru routing, failed retry and lease expiry',async()=>{
  const {call,sqlite}=setup();
  assert.equal((await call('dot','/sources',{...draft,project:'naru',format:'long',title:'나루 긴 영상',availableAt:'2099-01-01T09:00:00+09:00'}))[0],201);
  const [,q]=await call('pickle','/jobs');assert.equal(q.jobs.length,0);
  const [,ws]=await call('admin','/workspace');assert.equal(ws.jobs[0].kind,'naruLong');const id=ws.jobs[0].id;
  assert.equal((await call('admin','/jobs/'+id+'/claim',{}))[0],409);
  sqlite.prepare('UPDATE creator_jobs SET available_at=? WHERE id=?').run('2020-01-01T00:00:00.000Z',id);
  const [,c]=await call('pickle','/jobs/'+id+'/claim',{});
  sqlite.prepare('UPDATE creator_jobs SET lease_until=? WHERE id=?').run('2020-01-01T00:00:00.000Z',id);
  const [,newClaim]=await call('pickle','/jobs/'+id+'/claim',{});
  assert.notEqual(c.leaseToken,newClaim.leaseToken);
  assert.equal((await call('pickle','/jobs/'+id+'/fail',{leaseToken:c.leaseToken,error:'old'}))[0],409);
  assert.equal((await call('pickle','/jobs/'+id+'/fail',{leaseToken:newClaim.leaseToken,error:'render failed'}))[0],200);
  assert.equal((await call('pickle','/jobs/'+id+'/retry',{}))[0],403);
  assert.equal((await call('admin','/jobs/'+id+'/retry',{}))[0],200);
  const [,retry]=await call('pickle','/jobs');assert.equal(retry.jobs[0].attempts,0);
});
test('unconfigured DB and CORS fail closed',async()=>{
  const {env}=setup();delete env.CREATOR_DB;
  const req=new Request('https://test.example/studio/v1/workspace',{headers:{'X-Studio-Passphrase':tokens.admin}});
  assert.equal((await worker.fetch(req,env)).status,503);
  const bad=new Request('https://test.example/studio/v1/workspace',{headers:{Origin:'https://evil.example','X-Studio-Passphrase':tokens.admin}});
  assert.equal((await worker.fetch(bad,env)).status,403);
});
