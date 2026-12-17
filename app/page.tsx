'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CalendarDays, CheckCircle2, ClipboardList, Database, FileText, LayoutDashboard, ListChecks, LogOut, Plus, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import './creator/studio.css';

const API = process.env.NEXT_PUBLIC_CREATOR_API || 'https://todaypick-studio-api.jjuniverse-plant-lens.workers.dev';
const root = '/ai-blog-studio';
const projects = {todaypick:'오늘의 픽',naru:'나루의 스케치북'};
const agentNames: Record<string,string> = {admin:'관리자',dot:'티티',bird:'버드',pickle:'피클',publisher:'발행 담당'};
const channelNames: Record<string,string> = {naver:'네이버 블로그',tistory:'티스토리 한국어',tistoryEn:'티스토리 English',facebookPost:'페이스북 게시물',youtubeShorts:'유튜브 쇼츠',facebookReels:'페이스북 릴스',naruShorts:'나루 쇼츠',naruLong:'나루 긴 영상'};
const kindNames: Record<string,string> = {naver:'네이버 블로그',tistory:'티스토리 한국어',tistoryEn:'티스토리 English',facebookPost:'페이스북 게시물·카드뉴스',video:'쇼츠·릴스 공통 영상',naruShort:'나루 쇼츠',naruLong:'나루 긴 영상'};
const statusNames: Record<string,string> = {pending:'대기',in_progress:'제작 중',review:'검수 대기',approved:'발행 가능',failed:'실패'};
type Source = {id:string;project:keyof typeof projects;title:string;body:string;brief:string;format:string;sources:{title:string;url:string}[];created_at:string;available_at:string};
type Result = {title:string;body:string;notes:string;assets:{label:string;url:string}[]};
type Publication = {job_id:string;channel:string;url:string;published_at:string};
type Job = {id:string;source_id:string;kind:string;agent:string;status:string;available_at:string;lease_until?:string;attempts:number;error?:string;result?:Result;channels:string[];source?:Source;publications?:Publication[]};
type Workspace = {sources:Source[];jobs:Job[];publications:Publication[]};
type PublicPost = {title:string;channel:string;url:string;publishedAt?:string};
type Tab = 'dashboard'|'sources'|'jobs'|'history'|'guide';
const empty: Workspace = {sources:[],jobs:[],publications:[]};
const kst = (date:string) => date?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(date)):'—';
const nine = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10)+'T09:00';
const safeUrl=(value:string)=>{try{return new URL(value).protocol==='https:'}catch{return false}};
const lines=(v:string)=>v.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf(' | ');return i<0?{title:x,url:x}:{title:x.slice(0,i),url:x.slice(i+3)}});
function badge(job:Job,pubs:Publication[]) {
  const done=job.channels.every(c=>pubs.some(p=>p.job_id===job.id&&p.channel===c));
  return done?'published':job.status==='in_progress'&&job.lease_until&&Date.parse(job.lease_until)<Date.now()?'expired':job.status;
}
const label=(state:string)=>state==='published'?'발행 완료':state==='expired'?'시간 초과':statusNames[state]??state;
function Status({value}:{value:string}) {return <span className={'cs-status '+value}><i/>{label(value)}</span>}

export default function CreatorStudio() {
  const [role,setRole]=useState('admin'), [secret,setSecret]=useState(''), [connected,setConnected]=useState(false);
  const [tab,setTab]=useState<Tab>('dashboard'),[data,setData]=useState<Workspace>(empty),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState('');
  const [filter,setFilter]=useState('all'),[agentFilter,setAgentFilter]=useState('all'),[query,setQuery]=useState('');
  const [project,setProject]=useState<keyof typeof projects>('todaypick'),[title,setTitle]=useState(''),[body,setBody]=useState(''),[brief,setBrief]=useState(''),[sources,setSources]=useState(''),[format,setFormat]=useState('short'),[available,setAvailable]=useState('');
  const [selected,setSelected]=useState<Job|null>(null),[selectedSource,setSelectedSource]=useState<Source|null>(null),[leases,setLeases]=useState<Record<string,string>>({});
  const [resultTitle,setResultTitle]=useState(''),[resultBody,setResultBody]=useState(''),[resultNotes,setResultNotes]=useState(''),[resultAssets,setResultAssets]=useState(''),[jobError,setJobError]=useState(''),[publicationUrls,setPublicationUrls]=useState<Record<string,string>>({});
  const [publicPosts,setPublicPosts]=useState<PublicPost[]>([]),[feedState,setFeedState]=useState('불러오는 중');
  const [legacyCount,setLegacyCount]=useState(0);
  useEffect(()=>{
    setAvailable(nine());
    fetch(root+'/data/published.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(feed=>{setPublicPosts(Array.isArray(feed.posts)?feed.posts:[]);setFeedState('RSS 수집 기록');}).catch(()=>setFeedState('RSS 기록을 불러오지 못했어요.'));
    try{const v=JSON.parse(localStorage.getItem('todaypick_workspace_v1')??'{}');setLegacyCount(Object.keys(v).length);}catch{}
  },[]);
  const request=async(path:string,payload?:unknown)=>{
    const headers:Record<string,string>={};if(role==='admin')headers['X-Studio-Passphrase']=secret;else headers.Authorization='Bearer '+secret;
    if(payload!==undefined)headers['Content-Type']='application/json';
    const response=await fetch(API+'/studio/v1'+path,{method:payload===undefined?'GET':'POST',headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(20000)});
    let value;try{value=await response.json()}catch{throw Error('Studio API 응답을 확인할 수 없어요. Worker 배포 상태를 확인해 주세요.')}
    if(!response.ok)throw Error(value.error||'요청 실패 ('+response.status+')');
    return value;
  };
  const load=async()=>{
    if(role==='admin'){const d=await request('/workspace');setData(d);return d as Workspace;}
    const {jobs}=await request('/jobs') as {jobs:Job[]};
    const src=role==='dot'?(await request('/sources')).sources as Source[]:[];
    const map=new Map<string,Source>(src.map(s=>[s.id,s]));jobs.forEach(j=>{if(j.source)map.set(j.source.id,j.source)});
    const d={jobs,sources:[...map.values()],publications:jobs.flatMap(j=>j.publications??[])};setData(d);return d;
  };
  async function action(fn:()=>Promise<void>) {setBusy(true);setFailure('');setNotice('');try{await fn()}catch(e){setFailure(e instanceof Error?e.message:'작업 실패')}finally{setBusy(false)}}
  const login=(e:FormEvent)=>{e.preventDefault();void action(async()=>{await load();setConnected(true);setTab(role==='admin'?'dashboard':role==='dot'?'sources':'jobs');setNotice('공유 작업 공간에 연결됐어요.');})};
  const refresh=()=>void action(async()=>{const d=await load();if(selected){const j=d.jobs.find(j=>j.id===selected.id);if(j)setSelected(j);}setNotice('최신 작업을 불러왔어요.');});
  const signOut=()=>{setConnected(false);setSecret('');setData(empty);setSelected(null);setSelectedSource(null);setLeases({});setFailure('');setNotice('');};
  const create=(e:FormEvent)=>{e.preventDefault();void action(async()=>{
    const created=await request('/sources',{project,title,body,brief,format,sources:lines(sources),availableAt:available?new Date(available+':00+09:00').toISOString():undefined});
    setTitle('');setBody('');setBrief('');setSources('');await load();setNotice('원본 등록 완료 · '+created.jobCount+'개 작업 생성');setTab('jobs');
  })};
  const choose=(job:Job)=>{setSelected(job);setSelectedSource(null);setResultTitle(job.result?.title??'');setResultBody(job.result?.body??'');setResultNotes(job.result?.notes??'');setResultAssets(job.result?.assets.map(a=>a.label+' | '+a.url).join('\n')??'');setJobError('');setPublicationUrls({});};
  const transition=(command:string,payload:Record<string,unknown>={})=>void action(async()=>{
    if(!selected)return;
    const response=await request('/jobs/'+selected.id+'/'+command,payload);
    let current=selected;
    if(response.job){current={...selected,...response.job};setSelected(current);}
    if(response.leaseToken)setLeases(prev=>({...prev,[selected.id]:response.leaseToken}));
    if(command==='complete'||command==='fail')setLeases(prev=>{const next={...prev};delete next[selected.id];return next;});
    const d=await load();const fresh=d.jobs.find(j=>j.id===selected.id);
    if(fresh)setSelected(fresh);else if(response.publication)setSelected({...current,publications:[...(current.publications??[]),response.publication]});
    setNotice('작업 상태를 저장했어요.');
  });
  const pubsFor=(job:Job)=>{const map=new Map<string,Publication>();[...data.publications,...(job.publications??[])].filter(p=>p.job_id===job.id).forEach(p=>map.set(p.channel,p));return [...map.values()];};
  const sourceFor=(job:Job|undefined)=>job?data.sources.find(s=>s.id===job.source_id)??job.source:undefined;
  const visible=data.jobs.filter(j=>(filter==='all'||badge(j,pubsFor(j))===filter)&&(agentFilter==='all'||j.agent===agentFilter)&&(!query||(sourceFor(j)?.title??'').toLowerCase().includes(query.toLowerCase())||(kindNames[j.kind]??j.kind).toLowerCase().includes(query.toLowerCase())));
  const selectedPubs=selected?pubsFor(selected):[];
  const canEdit=role==='admin'||role==='dot';
  const counts=[{title:'등록된 원본',n:data.sources.length,icon:FileText},{title:'제작 대기·진행',n:data.jobs.filter(j=>['pending','in_progress'].includes(j.status)).length,icon:ClipboardList},{title:'검수 대기',n:data.jobs.filter(j=>j.status==='review').length,icon:ListChecks},{title:'발행 완료',n:data.publications.length,icon:CheckCircle2}];
  const nav=[{id:'dashboard',name:'대시보드',icon:LayoutDashboard},{id:'sources',name:'원본 콘텐츠',icon:FileText},{id:'jobs',name:'AI 작업 큐',icon:ClipboardList},{id:'history',name:'발행 이력',icon:CalendarDays},{id:'guide',name:'연동 가이드',icon:Database}] as const;
  return <div className="cs-shell">
    <aside className="cs-sidebar"><div className="cs-brand"><div className="cs-brand-mark"><Sparkles size={22}/></div><div><b>Creator Studio</b><span>나의 AI 콘텐츠 작업실</span></div></div>
      <div className="cs-nav-label">워크스페이스</div>
      <nav>{nav.filter(n=>['guide','jobs'].includes(n.id)||n.id==='sources'&&canEdit||role==='admin').map(n=><button key={n.id} className={tab===n.id?'active':''} onClick={()=>{setTab(n.id);setSelected(null);setSelectedSource(null)}}><n.icon size={18}/>{n.name}</button>)}</nav>
      <div className="cs-nav-label">프로젝트</div><div className="cs-project"><i/>오늘의 픽</div><div className="cs-project"><i/>나루의 스케치북</div>
      <div className="cs-sidebar-footer"><a href={root+'/legacy/'}>이전 Blog Studio <ArrowUpRight size={14}/></a><small>원본·작업 큐 · v1</small></div>
    </aside>
    <main className="cs-main">
      <header className="cs-top"><span>콘텐츠 운영 <span className="cs-breadcrumb">/ {nav.find(n=>n.id===tab)?.name}</span></span><div><span className={'cs-connection '+(connected?'online':'')}>{connected?'DB 연결됨':'연결 필요'}</span>{connected&&<><button className="cs-icon-button" title="새로고침" onClick={refresh} disabled={busy}><RefreshCw size={17}/></button><button className="cs-icon-button" title="연결 해제" onClick={signOut}><LogOut size={17}/></button></>}</div></header>
      <div className="cs-content">
        {failure&&<div className="cs-alert error" role="alert">{failure==='Failed to fetch'?'Worker API에 접속할 수 없어요. 배포 및 네트워크 상태를 확인해 주세요.':failure}</div>}
        {notice&&<div className="cs-alert" role="status">{notice}</div>}
        {!connected?<><div className="cs-heading"><div><h1>AI Creator Studio</h1><p>원고에서 발행까지, 여러 AI가 함께 사용하는 작업 공간</p></div></div>
          <div className="cs-login-grid"><section className="cs-panel"><ShieldCheck size={26}/><h2>공유 작업 공간 연결</h2><p>관리자 비밀번호 또는 담당 AI 전용 토큰으로 연결하세요. 인증 정보는 브라우저에 저장하지 않습니다.</p><form className="cs-form" onSubmit={login}><label>접속 역할<select value={role} onChange={e=>{setRole(e.target.value);setSecret('')}}>{Object.entries(agentNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>{role==='admin'?'Studio 비밀번호':'작업자 토큰'}<input type="password" autoComplete="off" value={secret} onChange={e=>setSecret(e.target.value)} required minLength={16}/></label><button className="cs-primary" disabled={busy}>{busy?'연결 확인 중…':'작업 공간 연결'}</button></form><a href={root+'/legacy/'} className="cs-secondary">기존 콘텐츠 열기 <ArrowUpRight size={15}/></a></section>
          <section className="cs-panel"><h2>매일의 콘텐츠 흐름</h2><div className="cs-flow"><div><span>07:00</span><b>티티 · 조사 및 원본 작성</b></div><div><span>09:00</span><b>버드 · 티티 · 피클 제작</b></div><div><span>제작 완료 후</span><b>검수 및 승인</b></div><div><span>승인 이후</span><b>플랫폼 발행 결과 기록</b></div></div><p>공유 DB가 연결되어야 작업 큐가 작동합니다. 예약 실행은 각 AI에서 별도로 설정해야 합니다.</p>{legacyCount>0&&<p>이 브라우저의 기존 작업 {legacyCount}개는 이전 Studio에서 확인할 수 있습니다.</p>}</section></div></>:
        <>
          <div className="cs-heading"><div><h1>{nav.find(n=>n.id===tab)?.name}</h1><p>{tab==='dashboard'?'오늘의 콘텐츠 운영 현황':tab==='sources'?'티티의 조사 원고와 참고 자료':tab==='jobs'?'담당 AI별 제작, 검수 및 발행 상태':tab==='history'?'실제 발행이 기록된 콘텐츠':'작업자 권한과 운영 절차'}</p></div><div className="cs-actions">{canEdit&&tab!=='sources'&&<button className="cs-primary" onClick={()=>{setTab('sources');setSelected(null)}}><Plus size={17}/> 원본 등록</button>}</div></div>
          {tab==='dashboard'&&<><div className="cs-metrics">{counts.map(c=><section key={c.title} className="cs-metric"><c.icon size={20}/><span>{c.title}</span><strong>{c.n}</strong></section>)}</div><div className="cs-dashboard-grid"><section className="cs-panel"><div className="cs-panel-head"><h2>최근 작업</h2><button className="cs-text-button" onClick={()=>setTab('jobs')}>전체 보기 →</button></div>{data.jobs.length?data.jobs.slice(0,8).map(j=><button key={j.id} className="cs-job-row" onClick={()=>{setTab('jobs');choose(j)}}><div><b>{kindNames[j.kind]}</b><small>{sourceFor(j)?.title??'원본'} · {agentNames[j.agent]}</small></div><Status value={badge(j,pubsFor(j))}/></button>):<div className="cs-empty">등록된 작업이 없어요. 첫 원본 콘텐츠를 등록해 주세요.</div>}</section><section className="cs-panel"><h2>작업자 배정</h2>{['dot','bird','pickle'].map(a=><div className="cs-agent-row" key={a}><span className={'cs-avatar '+a}>{agentNames[a][0]}</span><div><b>{agentNames[a]}</b><small>{a==='dot'?'공통 원본 · 티스토리 · 페이스북':a==='bird'?'네이버 블로그':'쇼츠 · 릴스 · 나루 영상'}</small></div><strong>{data.jobs.filter(j=>j.agent===a&&['pending','in_progress'].includes(j.status)).length}</strong></div>)}<p className="cs-muted">발행은 검수 승인 후 Skydive 또는 담당 작업자가 진행합니다.</p></section></div></>}
          {tab==='sources'&&<div className="cs-split"><section className="cs-panel"><h2>새 원본 콘텐츠</h2><form className="cs-form" onSubmit={create}><label>프로젝트<select value={project} onChange={e=>setProject(e.target.value as keyof typeof projects)}>{Object.entries(projects).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>{project==='naru'&&<label>영상 유형<select value={format} onChange={e=>setFormat(e.target.value)}><option value="short">쇼츠</option><option value="long">긴 영상</option></select></label>}<label>제목<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={200} placeholder="조사한 주제"/></label><label>공통 원고<textarea value={body} onChange={e=>setBody(e.target.value)} rows={9} required maxLength={50000}/></label><label>참고 출처 (한 줄에 하나, 제목 | URL)<textarea value={sources} onChange={e=>setSources(e.target.value)} rows={3} placeholder="공식 자료 | https://…"/></label><label>제작·검수 지침<textarea value={brief} onChange={e=>setBrief(e.target.value)} rows={4} placeholder="핵심 메시지, 이미지 권리, 검증할 사실 등"/></label><label>작업 시작 가능 시각 (한국 시간)<input type="datetime-local" value={available} onChange={e=>setAvailable(e.target.value)}/></label><p className="cs-muted">등록 시 {project==='todaypick'?'네이버, 티스토리 한국어·영어, 페이스북 게시물, 쇼츠·릴스 영상':'나루 영상'} 작업이 생성됩니다.</p><button className="cs-primary" disabled={busy}>원본 및 작업 등록</button></form></section><section className="cs-panel"><h2>저장된 원본</h2>{data.sources.length?data.sources.map(s=><button key={s.id} className="cs-job-row" onClick={()=>setSelectedSource(s)}><div><b>{s.title}</b><small>{projects[s.project]} · {kst(s.created_at)}</small></div><ArrowUpRight size={15}/></button>):<div className="cs-empty">아직 등록한 원본이 없어요.</div>}{selectedSource&&<div className="cs-source-detail"><h3>{selectedSource.title}</h3><p className="cs-pre">{selectedSource.body}</p><p className="cs-pre">{selectedSource.brief}</p>{selectedSource.sources.filter(s=>safeUrl(s.url)).map((s,i)=><a key={i} href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a>)}</div>}</section></div>}
          {tab==='jobs'&&<><div className="cs-filters"><input placeholder="제목 또는 채널 검색" value={query} onChange={e=>setQuery(e.target.value)}/><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">전체 상태</option>{['pending','in_progress','review','approved','published','failed','expired'].map(s=><option key={s} value={s}>{label(s)}</option>)}</select><select value={agentFilter} onChange={e=>setAgentFilter(e.target.value)}><option value="all">전체 담당자</option>{['dot','bird','pickle'].map(a=><option key={a} value={a}>{agentNames[a]}</option>)}</select></div><div className="cs-split"><section className="cs-panel"><h2>작업 목록 <span className="cs-muted">{visible.length}건</span></h2>{visible.length?visible.map(j=><button key={j.id} className={'cs-job-row '+(selected?.id===j.id?'selected':'')} onClick={()=>choose(j)}><div><b>{kindNames[j.kind]}</b><small>{sourceFor(j)?.title??'원본'} · {agentNames[j.agent]} · {kst(j.available_at)}</small></div><Status value={badge(j,pubsFor(j))}/></button>):<div className="cs-empty">조건에 해당하는 작업이 없어요.</div>}</section><section className="cs-panel">{selected?<><div className="cs-panel-head"><h2>{kindNames[selected.kind]}</h2><Status value={badge(selected,selectedPubs)}/></div><p className="cs-muted">담당: {agentNames[selected.agent]} · 시도 {selected.attempts}/3 · 시작 {kst(selected.available_at)}</p>{sourceFor(selected)&&<details open><summary>공통 원고 보기</summary><h3>{sourceFor(selected)?.title}</h3><p className="cs-pre">{sourceFor(selected)?.body}</p><p className="cs-pre">{sourceFor(selected)?.brief}</p>{sourceFor(selected)?.sources.filter(s=>safeUrl(s.url)).map((s,i)=><a key={i} className="cs-source-link" href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a>)}</details>}
          {selected.error&&<div className="cs-alert error">{selected.error}</div>}
          {['pending','expired'].includes(badge(selected,selectedPubs))&&(role==='admin'||role===selected.agent)&&<button className="cs-primary" disabled={busy||Date.parse(selected.available_at)>Date.now()||selected.attempts>=3} onClick={()=>transition('claim')}>작업 시작</button>}
          {selected.status==='in_progress'&&leases[selected.id]&&<div className="cs-form"><label>결과 제목<input value={resultTitle} onChange={e=>setResultTitle(e.target.value)}/></label><label>완성 원고 / 영상 설명<textarea rows={6} value={resultBody} onChange={e=>setResultBody(e.target.value)}/></label><label>결과물 파일 링크 (이름 | HTTPS URL)<textarea rows={3} value={resultAssets} onChange={e=>setResultAssets(e.target.value)}/></label><label>검수 참고사항<textarea rows={2} value={resultNotes} onChange={e=>setResultNotes(e.target.value)}/></label><button className="cs-primary" disabled={busy||!resultTitle.trim()} onClick={()=>transition('complete',{leaseToken:leases[selected.id],result:{title:resultTitle,body:resultBody,notes:resultNotes,assets:lines(resultAssets).map(a=>({label:a.title,url:a.url}))}})}>제작 결과 제출</button><label>실패 사유<input value={jobError} onChange={e=>setJobError(e.target.value)}/></label><button className="cs-secondary" disabled={busy||!jobError.trim()} onClick={()=>transition('fail',{leaseToken:leases[selected.id],error:jobError})}>실패 기록</button></div>}
          {selected.status==='in_progress'&&!leases[selected.id]&&<p className="cs-muted">다른 작업자가 선점한 작업입니다. 만료: {kst(selected.lease_until??'')}</p>}
          {selected.result&&<div className="cs-source-detail"><h3>{selected.result.title}</h3><p className="cs-pre">{selected.result.body}</p>{selected.result.assets.filter(a=>safeUrl(a.url)).map((a,i)=><a key={i} className="cs-source-link" href={a.url} target="_blank" rel="noreferrer">{a.label} ↗</a>)}<p className="cs-pre">{selected.result.notes}</p></div>}
          {role==='admin'&&selected.status==='review'&&<button className="cs-primary" disabled={busy} onClick={()=>transition('approve')}>내용 검수 완료 · 발행 승인</button>}
          {role==='admin'&&['failed','review','expired'].includes(badge(selected,selectedPubs))&&<button className="cs-secondary" disabled={busy} onClick={()=>transition('retry')}>재작업 요청</button>}
          {selected.status==='approved'&&<div className="cs-form"><h3>플랫폼별 발행 기록</h3>{selected.channels.map(c=>{const p=selectedPubs.find(p=>p.channel===c);return <div key={c} className="cs-publication"><b>{channelNames[c]}</b>{p?<a href={p.url} target="_blank" rel="noreferrer">발행 확인 ↗</a>:['admin','publisher'].includes(role)?<><input type="url" placeholder="실제 발행 URL" value={publicationUrls[c]??''} onChange={e=>setPublicationUrls(prev=>({...prev,[c]:e.target.value}))}/><button className="cs-secondary" disabled={busy||!publicationUrls[c]} onClick={()=>transition('publish',{channel:c,url:publicationUrls[c]})}>발행 완료 기록</button></>:<span className="cs-muted">발행 대기</span>}</div>})}</div>}</>:<div className="cs-empty">작업 하나를 선택하면 원고와 결과물을 확인할 수 있어요.</div>}</section></div></>}
          {tab==='history'&&<><section className="cs-panel"><h2>공유 DB 발행 기록</h2>{data.publications.length?data.publications.map(p=><a key={p.job_id+p.channel} className="cs-job-row" href={p.url} target="_blank" rel="noreferrer"><div><b>{sourceFor(data.jobs.find(j=>j.id===p.job_id))?.title??p.url}</b><small>{channelNames[p.channel]} · {kst(p.published_at)}</small></div><ArrowUpRight size={15}/></a>):<div className="cs-empty">아직 공유 DB에 기록된 발행이 없어요.</div>}</section><section className="cs-panel cs-space"><h2>기존 블로그 발행 이력 <span className="cs-muted">{feedState}</span></h2>{publicPosts.filter(p=>safeUrl(p.url)).map(p=><a key={p.url} className="cs-job-row" href={p.url} target="_blank" rel="noreferrer"><div><b>{p.title}</b><small>{channelNames[p.channel]??p.channel} · {kst(p.publishedAt??'')}</small></div><ArrowUpRight size={15}/></a>)}</section></>}
          {tab==='guide'&&<section className="cs-panel"><h2>작업자 연동</h2><p>티티는 오전 7시까지 원본을 등록하고, 각 작업자는 오전 9시 이후 자신의 큐를 확인합니다. Studio는 예약 실행을 직접 호출하지 않습니다.</p><div className="cs-guide"><b>API 주소</b><code>{API}/studio/v1</code><b>티티</b><code>GET /sources · POST /sources</code><b>제작 작업자</b><code>GET /jobs · POST /jobs/:id/claim · POST /jobs/:id/complete</code><b>발행 담당</b><code>GET /jobs · POST /jobs/:id/publish</code></div><p>전용 Bearer 토큰을 사용하세요. 예약 기능 또는 외부 API 지원 여부는 도구별로 확인해야 합니다. 공개 발행은 검수 후에만 기록합니다.</p><a href="https://github.com/jjuniverse/ai-blog-studio/blob/feat/creator-studio-v1/worker/CREATOR_STUDIO.md" target="_blank" rel="noreferrer" className="cs-secondary">API 연동·설치 가이드 <ArrowUpRight size={14}/></a></section>}
        </>}
        <footer className="cs-footer">AI Creator Studio · 한국 시간(KST)</footer>
      </div>
    </main></div>;
}
