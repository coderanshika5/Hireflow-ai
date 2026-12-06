import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
const sample=readFileSync(new URL('../samples/messy-candidates.csv',import.meta.url),'utf8');
const policy=readFileSync(new URL('../samples/hiring-policy.md',import.meta.url));
async function fixture(t,path=':memory:'){
  const server=createApp({path});server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port;
  const req=async(p,method='GET',body,token)=>{
    const r=await fetch(base+'/api'+p,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json()};
  };
  const login=async role=>(await req('/login','POST',{email:role+'@demo.local',password:role==='recruiter'?'Recruiter123!':'Viewer123!'})).body.token;
  const recruiter=await login('recruiter'),viewer=await login('viewer');
  return {req,recruiter,viewer,base};
}
test('authentication, job and candidate CRUD, viewer permissions',async t=>{
  const {req,recruiter:r,viewer:v,base}=await fixture(t);
  assert.equal((await fetch(base)).status,200);
  assert.equal((await req('/candidates')).status,401);
  assert.equal((await req('/login','POST',{email:'recruiter@demo.local',password:'wrong'})).status,401);
  assert.equal((await req('/candidates','GET',undefined,v)).body.length,4);
  const job={title:'QA Engineer',department:'QA',location:'Remote',description:'Testing',status:'Open'};
  assert.equal((await req('/jobs','POST',job,v)).status,403);
  const j=await req('/jobs','POST',job,r);assert.equal(j.status,201);
  assert.equal((await req('/jobs/'+j.body.id,'PATCH',{status:'Closed'},r)).status,200);
  const candidate={name:'Test Candidate',email:'TEST@EXAMPLE.COM',phone:'',job_id:j.body.id,notice_days:null,stage:'Applied',skills:'SQL',experience:0};
  assert.equal((await req('/candidates','POST',candidate,v)).status,403);
  const c=await req('/candidates','POST',candidate,r);assert.equal(c.status,201);
  assert.equal((await req('/candidates','POST',candidate,r)).status,409);
  assert.equal((await req('/candidates/'+c.body.id,'PATCH',{stage:'Interview'},v)).status,403);
  assert.equal((await req('/candidates/'+c.body.id,'PATCH',{stage:'Interview'},r)).status,200);
  assert.equal((await req('/jobs/'+j.body.id,'DELETE',undefined,r)).status,409);
  assert.equal((await req('/candidates/'+c.body.id,'DELETE',undefined,r)).status,200);
  assert.equal((await req('/jobs/'+j.body.id,'DELETE',undefined,r)).status,200);
});
test('CSV preview cleans purposefully, does not write, skips invalid/duplicates and rejects replay',async t=>{
  const {req,recruiter:r,viewer:v}=await fixture(t);
  assert.equal((await req('/import/preview','POST',{csv:sample},v)).status,403);
  const p=await req('/import/preview','POST',{csv:sample},r);assert.equal(p.status,200);
  assert.deepEqual(p.body.summary,{valid:4,duplicate:1,invalid:2});
  const priya=p.body.rows[0].clean;assert.equal(priya.name,'Priya Sharma');assert.equal(priya.email,'priya@example.com');assert.equal(priya.phone,'+919876543210');assert.equal(priya.notice_days,15);
  assert.equal(p.body.rows[3].clean.notice_days,0);assert.equal(p.body.rows[5].clean.notice_days,14);assert.equal(p.body.rows[6].clean.notice_days,null);
  assert.equal((await req('/candidates','GET',undefined,r)).body.length,4);
  assert.equal((await req('/import/confirm','POST',{id:p.body.id},v)).status,403);
  assert.deepEqual((await req('/import/confirm','POST',{id:p.body.id},r)).body,{imported:4,skipped:0});
  assert.equal((await req('/import/confirm','POST',{id:p.body.id},r)).status,404);
  assert.deepEqual((await req('/import/preview','POST',{csv:sample},r)).body.summary,{valid:0,duplicate:5,invalid:2});
});
test('live availability, policy upload, cited answers and unknown facts',async t=>{
  const {req,recruiter:r,viewer:v}=await fixture(t);
  const ask=async q=>(await req('/chat','POST',{question:q},v)).body;
  const p=await req('/policies','POST',{filename:'demo.md',base64:policy.toString('base64')},r);assert.equal(p.status,201);
  assert.equal((await req('/policies','POST',{filename:'demo.md',base64:policy.toString('base64')},v)).status,403);
  const a=await ask('Who can join soon?');assert.match(a.answer,/Asha Rao/);assert.match(a.answer,/Meera Shah/);assert.match(a.answer,/Unknown notice period: Kabir Ali/);assert.ok(a.sources.some(s=>s.label.startsWith('demo.md')));
  const b=await ask('What is the offer approval policy?');assert.match(b.answer,/hiring-manager approval/i);assert.ok(b.sources.some(s=>s.id.startsWith('P')));
  assert.match((await ask('What is the salary of Asha Rao?')).answer,/don't know/i);
  await req('/candidates/1','PATCH',{notice_days:90},r);
  assert.doesNotMatch((await ask('Who can join within 7 days?')).answer,/Asha Rao/);
  await req('/policies/'+p.body.id,'DELETE',undefined,r);
  assert.ok(!(await ask('What is the offer approval policy?')).sources.some(s=>s.id.startsWith('P')));
});
test('AI action approval, permission, rejection, replay and stale version checks',async t=>{
  const {req,recruiter:r,viewer:v}=await fixture(t);
  const ask=(question,token=r)=>req('/chat','POST',{question},token);
  const stage=async()=> (await req('/candidates','GET',undefined,r)).body.find(c=>c.id===1).stage;
  assert.equal((await ask('Move Asha Rao to Interview',v)).body.action,undefined);
  const a=(await ask('Move Asha Rao to Interview')).body.action;assert.ok(a.id);
  assert.equal(await stage(),'Shortlisted');
  assert.equal((await req('/actions/'+a.id+'/approve','POST',{new_stage:'Hired'},v)).status,403);
  const approved=await req('/actions/'+a.id+'/approve','POST',{new_stage:'Hired'},r);
  assert.equal(approved.status,200);assert.equal(await stage(),'Interview');
  assert.equal((await req('/actions/'+a.id+'/approve','POST',undefined,r)).status,409);
  const b=(await ask('Move Asha Rao to Hired')).body.action;
  assert.equal((await req('/actions/'+b.id+'/reject','POST',undefined,r)).status,200);
  assert.equal(await stage(),'Interview');
  const c=(await ask('Move Asha Rao to Offered')).body.action;
  await req('/candidates/1','PATCH',{skills:'Updated'},r);
  assert.equal((await req('/actions/'+c.id+'/approve','POST',undefined,r)).status,409);
  assert.equal(await stage(),'Interview');
  const log=(await req('/audit','GET',undefined,r)).body;
  assert.ok(log.some(a=>a.event==='ai.approve'));assert.ok(log.some(a=>a.event==='ai.reject'));
  assert.equal((await req('/audit','GET',undefined,v)).status,403);
});
test('persistent database retains changes across server restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'hireflow-test-'));const path=join(dir,'test.sqlite');
  try{
    const app1=createApp({path});app1.listen(0,'127.0.0.1');await once(app1,'listening');
    const base='http://127.0.0.1:'+app1.address().port+'/api';
    const login=await (await fetch(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'recruiter@demo.local',password:'Recruiter123!'})})).json();
    const res=await fetch(base+'/candidates/1',{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+login.token},body:JSON.stringify({stage:'Hired'})});assert.equal(res.status,200);
    await new Promise(r=>app1.close(r));
    const app2=createApp({path});app2.listen(0,'127.0.0.1');await once(app2,'listening');
    const list=await (await fetch('http://127.0.0.1:'+app2.address().port+'/api/candidates',{headers:{Authorization:'Bearer '+login.token}})).json();assert.equal(list.find(c=>c.id===1).stage,'Hired');
    await new Promise(r=>app2.close(r));
  }finally{rmSync(dir,{recursive:true,force:true})}
});
test('optional LLM adapter sends retrieved evidence and validates returned source IDs',async t=>{
  const {createServer}=await import('node:http');
  let captured,invalid=false;
  const mock=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);captured=JSON.parse(Buffer.concat(chunks));
    const evidence=JSON.parse(captured.messages[1].content).evidence;const id=invalid?'P999999':evidence[0].id;
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'Offers require approval ['+id+'].',source_ids:[id]})}}]}));
  });
  mock.listen(0,'127.0.0.1');await once(mock,'listening');
  const keys=['AI_BASE_URL','AI_API_KEY','AI_MODEL'];const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  process.env.AI_BASE_URL='http://127.0.0.1:'+mock.address().port;process.env.AI_API_KEY='mock-only';process.env.AI_MODEL='mock-model';
  try{
    const {req,recruiter:r}=await fixture(t);
    await req('/policies','POST',{filename:'policy.md',base64:policy.toString('base64')},r);
    const result=(await req('/chat','POST',{question:'What is the offer approval policy?'},r)).body;
    assert.equal(result.mode,'LLM + retrieval');assert.ok(result.sources.length);assert.equal(captured.model,'mock-model');
    assert.ok(JSON.parse(captured.messages[1].content).evidence.some(s=>s.text.includes('hiring-manager approval')));
    invalid=true;
    const fallback=(await req('/chat','POST',{question:'What is the offer approval policy?'},r)).body;
    assert.equal(fallback.mode,'local retrieval');assert.ok(!fallback.sources.some(s=>s.id==='P999999'));
  }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}await new Promise(r=>mock.close(r))}
});
