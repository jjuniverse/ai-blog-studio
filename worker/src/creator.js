// Shared work queue; agents get narrowly scoped tokens, never the admin password.
const ORIGIN = 'https://jjuniverse.github.io';
const JOBS = {
  naver: {agent:'bird',label:'네이버 블로그',channels:['naver']},
  tistory: {agent:'dot',label:'티스토리 한국어',channels:['tistory']},
  tistoryEn: {agent:'dot',label:'티스토리 영어',channels:['tistoryEn']},
  facebookPost: {agent:'dot',label:'페이스북 게시물·카드뉴스',channels:['facebookPost']},
  video: {agent:'pickle',label:'오늘의 픽 숏폼',channels:['youtubeShorts','facebookReels']},
  naruShort: {agent:'pickle',label:'나루의 스케치북 쇼츠',channels:['naruShorts']},
  naruLong: {agent:'pickle',label:'나루의 스케치북 긴 영상',channels:['naruLong']},
};
const AGENTS = {dot:'DOT_TOKEN',bird:'BIRD_TOKEN',pickle:'PICKLE_TOKEN',publisher:'PUBLISHER_TOKEN'};
const iso = () => new Date().toISOString();
const all = async (db,sql,...args) => (await db.prepare(sql).bind(...args).all()).results || [];
const one = async (db,sql,...args) => await db.prepare(sql).bind(...args).first();
const stmt = (db,sql,...args) => db.prepare(sql).bind(...args);
const str = (v,max,min=0) => typeof v==='string' && v.trim().length>=min && v.trim().length<=max ? v.trim() : null;
const httpsUrl = v => {try {const u=new URL(v);return u.protocol==='https:' && !u.username && !u.password && v.length<=2000;}catch{return false;}};
const topicKey = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const nextNine = () => {
  const day = new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  return new Date(day+'T09:00:00+09:00').toISOString();
};
const parseJson = v => {try{return JSON.parse(v)}catch{return null}};
const sourceView = s => {const {sources_json,topic_key,...rest}=s;return {...rest,sources:parseJson(sources_json)||[]};};
const jobView = j => {const {result_json,lease_token,...rest}=j;return {...rest,result:parseJson(result_json),...JOBS[j.kind]};};
function validSources(v) {
  return Array.isArray(v)&&v.length<=30&&v.every(s=>s&&str(s.title,300,1)&&typeof s.url==='string'&&httpsUrl(s.url));
}
function publicUrl(channel,url) {
  if(!httpsUrl(url))return false;
  const u=new URL(url), host=u.hostname.toLowerCase().replace(/^www\./,'');
  if(channel==='naver')return (host==='blog.naver.com'||host==='m.blog.naver.com')&&/^\/todaypickkr\/\d+\/?$/.test(u.pathname);
  if(channel==='tistory'||channel==='tistoryEn')return host==='blog83848.tistory.com' && u.pathname.length>1;
  if(channel.startsWith('facebook'))return ['facebook.com','m.facebook.com','fb.watch'].includes(host)&&u.pathname.length>1;
  if(channel.startsWith('youtube')||channel.startsWith('naru'))return (host==='youtu.be'&&u.pathname.length>1)||(host==='youtube.com'&&(/\/shorts\/[\w-]+/.test(u.pathname)||u.pathname==='/watch'&&!!u.searchParams.get('v')));
  return false;
}
async function equalSecret(a,b) {
  if(typeof a!=='string'||a.length>512||typeof b!=='string'||b.length<16)return false;
  const enc=new TextEncoder();
  const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);
  let n=0;const aa=new Uint8Array(x),bb=new Uint8Array(y);
  for(let i=0;i<aa.length;i++)n|=aa[i]^bb[i];
  return n===0;
}
async function authenticate(req,env) {
  if(await equalSecret(req.headers.get('X-Studio-Passphrase'),env.STUDIO_PASSWORD))return 'admin';
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(token)for(const [agent,key] of Object.entries(AGENTS))if(await equalSecret(token,env[key]))return agent;
  return null;
}
export async function creatorFetch(req,env) {
  const origin=req.headers.get('Origin'), allowed=origin===ORIGIN||!!env.STUDIO_DEV_ORIGIN&&origin===env.STUDIO_DEV_ORIGIN;
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, X-Studio-Passphrase'};
  if(allowed)headers['Access-Control-Allow-Origin']=origin;
  const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers});
  const error=(msg,status=400)=>json({error:msg},status);
  if(origin&&!allowed)return error('Origin not allowed',403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  const url=new URL(req.url), route=url.pathname.replace(/^\/studio\/v1/,'');
  const db=env.CREATOR_DB;
  try {
    const role=await authenticate(req,env);
    if(!role){
      if(env.AUTH_LIMIT&&!(await env.AUTH_LIMIT.limit({key:'creator-auth:'+ (req.headers.get('CF-Connecting-IP')||'unknown')})).success)return error('Too many attempts',429);
      return error('Unauthorized',401);
    }
    if(!db)return error('CREATOR_DB is not configured. Connect D1 and apply migrations.',503);
    if(route==='/workspace'&&req.method==='GET'){
      if(role!=='admin')return error('Forbidden',403);
      const sources=(await all(db,'SELECT * FROM creator_sources ORDER BY created_at DESC LIMIT 100')).map(sourceView);
      const jobs=(await all(db,'SELECT j.* FROM creator_jobs j JOIN (SELECT id FROM creator_sources ORDER BY created_at DESC LIMIT 100) s ON s.id=j.source_id ORDER BY j.available_at,j.id')).map(jobView);
      const publications=await all(db,'SELECT p.* FROM creator_publications p JOIN creator_jobs j ON p.job_id=j.id JOIN (SELECT id FROM creator_sources ORDER BY created_at DESC LIMIT 100) s ON s.id=j.source_id ORDER BY p.published_at DESC');
      return json({sources,jobs,publications});
    }
    if(route==='/sources'&&req.method==='GET'){
      if(!['admin','dot'].includes(role))return error('Forbidden',403);
      return json({sources:(await all(db,'SELECT * FROM creator_sources ORDER BY created_at DESC LIMIT 100')).map(sourceView)});
    }
    if(route==='/jobs'&&req.method==='GET'){
      if(!['admin','dot','bird','pickle','publisher'].includes(role))return error('Forbidden',403);
      let rows;
      if(role==='publisher') rows=await all(db,"SELECT * FROM creator_jobs WHERE status='approved' ORDER BY updated_at LIMIT 100");
      else if(role==='admin')rows=await all(db,'SELECT * FROM creator_jobs ORDER BY updated_at DESC LIMIT 100');
      else rows=await all(db,"SELECT * FROM creator_jobs WHERE agent=? AND available_at<=? AND attempts<3 AND (status='pending' OR (status='in_progress' AND lease_until<=?)) ORDER BY available_at LIMIT 100",role,iso(),iso());
      const jobs=await Promise.all(rows.map(async j=>({...jobView(j),source:sourceView(await one(db,'SELECT * FROM creator_sources WHERE id=?',j.source_id)),publications:await all(db,'SELECT * FROM creator_publications WHERE job_id=?',j.id)})));
      return json({jobs});
    }
    if(req.method!=='POST')return error('Not found',404);
    if(Number(req.headers.get('Content-Length')||0)>150000)return error('Request too large',413);
    let body;try{const raw=await req.text();if(raw.length>150000)return error('Request too large',413);body=JSON.parse(raw);}catch{return error('Invalid JSON');}
    if(!body||typeof body!=='object'||Array.isArray(body))return error('Invalid JSON object');
    if(route==='/sources'){
      if(!['admin','dot'].includes(role))return error('Forbidden',403);
      const {project,format='short'}=body, title=str(body.title,200,1), content=str(body.body,50000,1), brief=str(body.brief??'',10000);
      if(!['todaypick','naru'].includes(project)||!title||!content||brief===null||!validSources(body.sources??[]))return error('Invalid project, title, body, brief or source URLs');
      if(project==='naru'&&!['short','long'].includes(format))return error('Invalid video format');
      if(!topicKey(title))return error('Invalid title');
      let availableAt=nextNine();
      if(body.availableAt!==undefined){if(typeof body.availableAt!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.availableAt)||!Number.isFinite(Date.parse(body.availableAt)))return error('Invalid availableAt (ISO timestamp with timezone required)');availableAt=new Date(body.availableAt).toISOString();}
      const defaults=project==='todaypick'?['naver','tistory','tistoryEn','facebookPost','video']:[format==='long'?'naruLong':'naruShort'];
      const kinds=body.kinds??defaults;
      if(!Array.isArray(kinds)||!kinds.length||new Set(kinds).size!==kinds.length||kinds.some(k=>!defaults.includes(k)))return error('Invalid job kinds');
      const id=crypto.randomUUID(), now=iso(), key=topicKey(title);
      const ops=[stmt(db,'INSERT OR IGNORE INTO creator_sources (id,project,topic_key,title,body,sources_json,brief,format,created_at,available_at) VALUES (?,?,?,?,?,?,?,?,?,?)',id,project,key,title,content,JSON.stringify(body.sources??[]),brief,project==='naru'?format:'multi',now,availableAt)];
      for(const kind of kinds)ops.push(stmt(db,"INSERT INTO creator_jobs (id,source_id,kind,agent,status,available_at,updated_at) SELECT ?,id,?,?,'pending',?,? FROM creator_sources WHERE id=?",crypto.randomUUID(),kind,JOBS[kind].agent,availableAt,now,id));
      const result=await db.batch(ops);
      if(!result[0].meta.changes){const existing=await one(db,'SELECT id FROM creator_sources WHERE project=? AND topic_key=?',project,key);return json({error:'Duplicate topic',sourceId:existing?.id},409);}
      return json({sourceId:id,jobCount:kinds.length,availableAt},201);
    }
    const match=route.match(/^\/jobs\/([\w-]+)\/(claim|complete|fail|approve|retry|publish)$/);
    if(!match)return error('Not found',404);
    const [,id,action]=match, job=await one(db,'SELECT * FROM creator_jobs WHERE id=?',id);
    if(!job)return error('Job not found',404);
    const now=iso(), owns=role==='admin'||role===job.agent;
    if(action==='claim'){
      if(!owns)return error('Forbidden',403);
      const leaseToken=crypto.randomUUID(), leaseUntil=new Date(Date.now()+2*3600000).toISOString();
      const changed=await one(db,"UPDATE creator_jobs SET status='in_progress',attempts=attempts+1,lease_token=?,lease_until=?,error=NULL,updated_at=? WHERE id=? AND available_at<=? AND attempts<3 AND (status='pending' OR (status='in_progress' AND lease_until<=?)) RETURNING *",leaseToken,leaseUntil,now,id,now,now);
      if(!changed)return error('Job not available',409);
      return json({job:jobView(changed),leaseToken,source:sourceView(await one(db,'SELECT * FROM creator_sources WHERE id=?',job.source_id))});
    }
    if(action==='complete'||action==='fail'){
      if(!owns)return error('Forbidden',403);
      const token=str(body.leaseToken,100,1);
      if(!token)return error('Lease token required');
      let result=null, reason=null;
      if(action==='complete'){
        const r=body.result;
        if(!r||!str(r.title,200,1)||str(r.body??'',50000)===null||str(r.notes??'',10000)===null||!Array.isArray(r.assets??[])||(r.assets??[]).length>20||(r.assets??[]).some(a=>!a||!str(a.label,200,1)||typeof a.url!=='string'||!httpsUrl(a.url)))return error('Invalid result');
        if(!str(r.body??'',50000,1)&&!(r.assets??[]).length)return error('Result body or assets required');
        if(job.agent==='pickle'&&!(r.assets??[]).length)return error('Video file link required');
        result=JSON.stringify({title:r.title.trim(),body:(r.body??'').trim(),notes:(r.notes??'').trim(),assets:r.assets??[]});
      }else {reason=str(body.error,2000,1);if(!reason)return error('Failure reason required');}
      const changed=await one(db,"UPDATE creator_jobs SET status=?,result_json=?,error=?,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND status='in_progress' AND lease_token=? AND lease_until>? RETURNING *",action==='complete'?'review':'failed',result,reason,now,id,token,now);
      return changed?json({job:jobView(changed)}):error('Lease expired or invalid',409);
    }
    if(action==='approve'||action==='retry'){
      if(role!=='admin')return error('Forbidden',403);
      let changed;
      if(action==='approve')changed=await one(db,"UPDATE creator_jobs SET status='approved',updated_at=? WHERE id=? AND status='review' RETURNING *",now,id);
      else changed=await one(db,"UPDATE creator_jobs SET status='pending',attempts=0,error=NULL,result_json=NULL,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND (status IN ('failed','review') OR (status='in_progress' AND lease_until<=?)) RETURNING *",now,id,now);
      return changed?json({job:jobView(changed)}):error('Invalid transition',409);
    }
    if(action==='publish'){
      if(!['admin','publisher'].includes(role))return error('Forbidden',403);
      const channel=body.channel,urlValue=str(body.url,2000,1);
      if(job.status!=='approved'||!JOBS[job.kind].channels.includes(channel)||!urlValue||!publicUrl(channel,urlValue))return error('Approved job and valid channel publication URL required',409);
      const existing=await one(db,'SELECT * FROM creator_publications WHERE job_id=? AND channel=?',id,channel);
      if(existing)return existing.url===urlValue?json({publication:existing}):error('Publication already recorded',409);
      const result=await db.prepare('INSERT OR IGNORE INTO creator_publications (job_id,channel,url,published_at) VALUES (?,?,?,?)').bind(id,channel,urlValue,now).run();
      if(!result.meta.changes){
        const current=await one(db,'SELECT * FROM creator_publications WHERE job_id=? AND channel=?',id,channel);
        return current?.url===urlValue?json({publication:current}):error('Duplicate publication URL or channel',409);
      }
      return json({publication:{job_id:id,channel,url:urlValue,published_at:now}},201);
    }
    return error('Not found',404);
  } catch(err) {
    console.error('Creator Studio operation failed',err?.name||'Error');
    return error('Studio database unavailable or migration missing',503);
  }
}
