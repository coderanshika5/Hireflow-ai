'use strict';
const $=s=>document.querySelector(s);
const html=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stages=['Applied','Shortlisted','Interview','Offered','Hired','Rejected'];
const nav=[['Dashboard','▦'],['Jobs','▣'],['Candidates','♙'],['Import CSV','⇧'],['Policies','▤'],['AI Assistant','✳'],['Audit log','☷']];
let auth=sessionStorage.getItem('hireflow-token'),user,view='Dashboard',jobs=[],candidates=[],policies=[],audit=[],preview=null,messages=[],busyChat=false,filters={q:'',stage:'',job:''};
let toastTimer;
const canEdit=()=>user?.role==='recruiter';
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500)}
async function api(path,method='GET',data){
  const r=await fetch('/api'+path,{method,headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const b=await r.json();if(!r.ok){if(r.status===401&&path!=='/login'){auth=null;user=null;sessionStorage.removeItem('hireflow-token');loginPage()}throw Error(b.error||'Request failed')}return b;
}
const options=(list,selected)=>list.map(v=>'<option value="'+html(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+html(v)+'</option>').join('');
const jobOptions=selected=>jobs.map(j=>'<option value="'+j.id+'" '+(String(j.id)===String(selected)?'selected':'')+'>'+html(j.title)+'</option>').join('');
const badge=v=>'<span class="pill '+html(v)+'">'+html(v)+'</span>';
const brand='<div class="brand"><span class="brandmark">↗</span><span>HireFlow <em>AI</em></span></div>';
const empty=s=>'<div class="empty">'+html(s)+'</div>';
const btn=(label,action,id='',cls='secondary small')=>'<button type="button" class="'+cls+'" data-action="'+action+'" data-id="'+html(id)+'">'+html(label)+'</button>';
const notice=c=>c.notice_days==null?'Unknown':c.notice_days===0?'Immediate':c.notice_days+' days';
function loginPage(){
  $('#app').innerHTML='<div class="login"><section class="login-art">'+brand+'<div class="eyebrow">Recruiting, made clearer</div><h1>Less spreadsheet.<br>More hiring.</h1><p>A simple workspace to organize jobs, clean candidate data and ask questions with evidence.</p><div class="row"><span class="pill">Live records</span><span class="pill">Cited answers</span><span class="pill">Safe AI actions</span></div></section><section class="login-side"><div class="login-card"><div class="eyebrow">Welcome to your workspace</div><h1>Sign in</h1><p class="subtitle">Choose a demo account or enter your credentials.</p><form id="login-form"><label>Email<input type="email" name="email" required autocomplete="username" placeholder="recruiter@demo.local"></label><label>Password<input type="password" name="password" required autocomplete="current-password" placeholder="Enter password"></label><button class="primary">Sign in →</button><p class="error" id="login-error" role="alert"></p></form><div class="demo"><small>DEMO ACCESS</small>'+btn('Recruiter · Edit data and approve actions','demo','recruiter','secondary')+btn('Viewer · Read-only access','demo','viewer','secondary')+'<small>Fictional candidate data. Do not use real applicant information in this demo.</small></div></div></section></div>';
  $('#login-form').onsubmit=async e=>{e.preventDefault();const form=e.target,submit=form.querySelector('button');submit.disabled=true;try{const b=Object.fromEntries(new FormData(form));const r=await api('/login','POST',b);auth=r.token;user=r.user;sessionStorage.setItem('hireflow-token',auth);view='Dashboard';messages=[];preview=null;filters={q:'',stage:'',job:''};await refresh();render()}catch(err){$('#login-error').textContent=err.message}finally{submit.disabled=false}};
}
async function refresh(){[jobs,candidates,policies]=await Promise.all(['/jobs','/candidates','/policies'].map(p=>api(p)));if(canEdit())audit=await api('/audit');else audit=[]}
function render(){
  const descriptions={Dashboard:'A clear view of your hiring pipeline.',Jobs:'Create and manage open positions.',Candidates:'Search records, update details, and move candidates through stages.','Import CSV':'Turn inconsistent spreadsheet rows into clean candidate records.',Policies:'Upload hiring documents for source-backed assistant answers.','AI Assistant':'Ask questions about your actual recruiting data and uploaded policies.','Audit log':'A record of changes and approved assistant actions.'};
  $('#app').innerHTML='<div class="layout"><aside class="sidebar">'+brand+'<div><div class="nav-label">WORKSPACE</div><nav class="nav">'+nav.filter(([n])=>n!=='Audit log'||canEdit()).map(([n,i])=>'<button data-action="nav" data-id="'+n+'" class="'+(n===view?'active':'')+'" title="'+n+'" aria-label="'+n+'"><span class="nav-symbol" aria-hidden="true">'+i+'</span><span class="nav-text">'+n+'</span></button>').join('')+'</nav></div><div class="user-box"><div class="row"><span class="avatar">'+html(user.name[0])+'</span><span class="user-name"><strong>'+html(user.name)+'</strong><br><small class="pill '+user.role+'">'+user.role+'</small></span></div>'+btn('Sign out','logout','','secondary small')+'</div></aside><main class="main"><header class="topbar"><div><div class="eyebrow">Recruitment workspace</div><h1>'+view+'</h1><p class="subtitle">'+descriptions[view]+'</p></div>'+badge(user.role)+'</header><div id="page"></div></main></div>';
  const page=$('#page');
  if(view==='Dashboard')dashboard(page);if(view==='Jobs')jobPage(page);if(view==='Candidates')candidatePage(page);if(view==='Import CSV')importPage(page);if(view==='Policies')policyPage(page);if(view==='AI Assistant')chatPage(page);if(view==='Audit log')auditPage(page);
}
function dashboard(el){
  const stats=[['Open jobs',jobs.filter(j=>j.status==='Open').length,'Active positions'],['Candidates',candidates.length,'Across all jobs'],['Interviewing',candidates.filter(c=>c.stage==='Interview').length,'In interview stage'],['Available soon',candidates.filter(c=>!['Rejected','Hired'].includes(c.stage)&&c.notice_days!=null&&c.notice_days<=15).length,'Known notice ≤ 15 days (default)']];
  el.innerHTML='<div class="cards">'+stats.map(([a,b,c])=>'<div class="card"><small>'+a+'</small><div class="metric">'+b+'</div><small>'+c+'</small></div>').join('')+'</div><section class="panel"><div class="panel-head"><div><h2>Hiring pipeline</h2><p class="subtitle">Live candidate stages</p></div>'+btn('View candidates','nav','Candidates')+'</div><div class="pipeline">'+stages.map(s=>{const list=candidates.filter(c=>c.stage===s);return '<div class="lane"><div class="lane-title">'+badge(s)+'<span class="count">'+list.length+'</span></div>'+list.map(c=>'<div class="lane-item"><strong>'+html(c.name)+'</strong><small>'+html(c.job_title)+' · '+notice(c)+'</small>'+(canEdit()?'<select aria-label="Stage for '+html(c.name)+'" data-stage-id="'+c.id+'">'+options(stages,c.stage)+'</select>':'')+'</div>').join('')+(!list.length?'<p class="hint statusline">No candidates</p>':'')+'</div>'}).join('')+'</div></section><section class="panel"><div class="panel-head"><div><h2>Recruiting assistant</h2><p class="subtitle">Get evidence-backed answers and propose safe updates.</p></div>'+btn('Open assistant →','nav','AI Assistant','primary')+'</div><div class="row">'+['Who can join soon?','What is our interview policy?','Move Asha Rao to Interview'].map(q=>btn(q,'ask',q)).join('')+'</div></section>';
}
function jobPage(el){
  el.innerHTML='<section class="panel"><div class="panel-head"><h2>All positions <span class="count">('+jobs.length+')</span></h2>'+(canEdit()?btn('+ New job','job-edit','','primary'):'')+'</div><div class="job-grid">'+jobs.map(j=>'<article class="card job-card"><div class="row between">'+badge(j.status)+'<small>#'+j.id+'</small></div><h2>'+html(j.title)+'</h2><small>'+html(j.department)+' · '+html(j.location)+'</small><p>'+html(j.description||'No description')+'</p><footer><span class="muted">'+j.candidate_count+' candidates</span>'+(canEdit()?'<div class="row">'+btn('Edit','job-edit',j.id)+btn('Delete','job-delete',j.id,'danger small')+'</div>':'')+'</footer></article>').join('')+'</div>'+(!jobs.length?empty('No positions yet. Create a new job to get started.'):'')+'</section>';
}
function candidatePage(el){
  el.innerHTML='<section class="panel"><div class="panel-head"><h2>Candidate directory <span class="count">('+candidates.length+')</span></h2>'+(canEdit()?btn('+ Candidate','candidate-edit','','primary'):'')+'</div><div class="toolbar"><input id="search" value="'+html(filters.q)+'" placeholder="Search name, email, skills…" aria-label="Search candidates"><select id="stage-filter" aria-label="Filter stage"><option value="">All stages</option>'+options(stages,filters.stage)+'</select><select id="job-filter" aria-label="Filter job"><option value="">All jobs</option>'+jobOptions(filters.job)+'</select></div><div id="candidate-table"></div></section>';
  const update=()=>{filters={q:$('#search').value,stage:$('#stage-filter').value,job:$('#job-filter').value};candidateTable()};
  $('#search').oninput=update;$('#stage-filter').onchange=update;$('#job-filter').onchange=update;candidateTable();
}
function candidateTable(){
  const list=candidates.filter(c=>(!filters.q||[c.name,c.email,c.skills,c.job_title].join(' ').toLowerCase().includes(filters.q.toLowerCase()))&&(!filters.stage||c.stage===filters.stage)&&(!filters.job||String(c.job_id)===filters.job));
  $('#candidate-table').innerHTML=list.length?'<div class="table-wrap"><table><thead><tr><th>Candidate</th><th>Role</th><th>Stage</th><th>Notice</th><th>Experience</th><th>Actions</th></tr></thead><tbody>'+list.map(c=>'<tr><td><strong>'+html(c.name)+'</strong><small>'+html(c.email)+'</small></td><td>'+html(c.job_title)+'<small>'+html(c.skills||'—')+'</small></td><td>'+badge(c.stage)+'</td><td>'+notice(c)+'</td><td>'+(c.experience==null?'Unknown':c.experience+' yr')+'</td><td><div class="row">'+btn(canEdit()?'Edit':'View','candidate-edit',c.id)+(canEdit()?btn('Delete','candidate-delete',c.id,'danger small'):'')+'</div></td></tr>').join('')+'</tbody></table></div>':empty('No candidates match these filters.');
}
function importPage(el){
  el.innerHTML='<section class="panel"><div class="panel-head"><h2>Upload spreadsheet</h2><a href="/samples/messy-candidates.csv" download>Download messy sample ↓</a></div><p class="hint">Required columns: Name, Email, Job, Stage. Optional: Phone, Notice Period, Skills, Experience. Job titles must already exist.</p>'+(canEdit()?'<div class="file-area statusline"><label>Select CSV file<input id="csv-file" type="file" accept=".csv,text/csv"></label><div class="row">'+btn('Preview and clean','preview','','primary')+btn('Try sample CSV','sample-preview')+'</div><small>No data is saved until you confirm the preview. Unknown notice periods remain unknown, not zero.</small></div>':empty('Viewer access: only recruiters can import data.'))+'</section><div id="preview-area"></div>';
  renderPreview();
}
function renderPreview(){
  if(!preview||!$('#preview-area'))return;
  const s=preview.summary;
  $('#preview-area').innerHTML='<section class="panel"><div class="panel-head"><h2>Cleaning results</h2>'+btn('Import '+s.valid+' valid rows','confirm-import','','primary')+'</div><div class="cards">'+[['Total',preview.rows.length],['Valid',s.valid],['Duplicates',s.duplicate],['Invalid',s.invalid]].map(([k,v])=>'<div class="card"><small>'+k+'</small><div class="metric">'+v+'</div></div>').join('')+'</div><div class="table-wrap"><table><thead><tr><th>Row</th><th>Candidate / email</th><th>Result</th><th>Cleaned values / notes</th></tr></thead><tbody>'+preview.rows.map(r=>'<tr><td>'+r.row+'</td><td><strong>'+html(r.clean?.name||r.raw.name)+'</strong><small>'+html(r.clean?.email||r.raw.email)+'</small></td><td>'+badge(r.status)+'</td><td>'+(r.clean?html(r.clean.stage)+' · '+notice(r.clean)+'<br>':'')+html(r.reason||r.changes.join(' · ')||'No changes needed')+'</td></tr>').join('')+'</tbody></table></div><p class="hint statusline">Duplicates and invalid rows are skipped. Correct invalid rows in the CSV and upload again.</p></section>';
  const button=$('[data-action="confirm-import"]');if(button)button.disabled=!s.valid;
}
function policyPage(el){
  el.innerHTML='<section class="panel"><div class="panel-head"><h2>Policy library</h2><a href="/samples/hiring-policy.md" download>Download sample policy ↓</a></div>'+(canEdit()?'<div class="file-area"><label>Choose a policy document<input id="policy-file" type="file" accept=".txt,.md,.pdf"></label><div class="row">'+btn('Upload document','policy-upload','','primary')+btn('Upload sample policy','policy-sample')+'</div><small>TXT / Markdown / text-based PDF, max 2 MB. PDF needs Poppler on the server.</small></div>':'<p class="hint">Viewer access: documents can be read through the assistant.</p>')+'</section><section class="panel"><h2>Uploaded documents</h2><div class="statusline">'+(policies.length?policies.map(p=>'<div class="row between card"><div><strong>▤ '+html(p.filename)+'</strong><p class="hint">'+p.excerpt_count+' excerpts · '+html(p.uploaded_at)+' UTC</p></div>'+(canEdit()?btn('Remove','policy-delete',p.id,'danger small'):'')+'</div>').join(''):empty('No policy uploaded. Add one to enable policy retrieval.'))+'</div></section>';
}
function chatPage(el){
  el.innerHTML='<section class="panel chat-panel"><div class="chat-intro"><div class="row between"><h2>✳ HireFlow Assistant</h2>'+badge('Evidence-first')+'</div><p>Answers use live records and retrieved policy excerpts. Stage changes require recruiter permission and explicit approval.</p></div><div class="chat-messages" id="chat-messages"></div><div class="suggestions">'+['Who can join soon?','Who can join within 7 days?','What is our offer approval policy?','Move Asha Rao to Interview'].map(q=>btn(q,'ask',q)).join('')+'</div><form class="chat-input" id="chat-form"><input name="question" required maxlength="2000" placeholder="Ask about candidates or policies…" aria-label="Your question"><button class="primary" '+(busyChat?'disabled':'')+'>Send ↑</button></form></section>';
  $('#chat-form').onsubmit=e=>{e.preventDefault();const input=e.target.elements.question;const q=input.value.trim();if(q){input.value='';ask(q)}};
  renderMessages();
}
function renderMessages(){
  const el=$('#chat-messages');if(!el)return;
  el.innerHTML=messages.length?messages.map(m=>'<div class="message '+m.role+'">'+html(m.answer)+(m.mode?'<div class="hint">Mode: '+html(m.mode)+'</div>':'')+(m.sources?.length?'<div class="source-list"><strong>Sources</strong>'+m.sources.map(s=>'<details><summary>['+html(s.id)+'] '+html(s.label)+'</summary><p>'+html(s.text)+'</p></details>').join('')+'</div>':'')+(m.action?'<div class="action"><div class="row between"><strong>✦ Proposed stage change</strong>'+badge(m.action.state||'Pending')+'</div><strong>'+html(m.action.name)+'</strong><div class="row">'+badge(m.action.old_stage)+' → '+badge(m.action.new_stage)+'</div>'+(m.action.state?'<p class="action-state">'+html(m.action.state)+'</p>':'<small>Only this update will be executed. Expires in 10 minutes.</small><div class="row">'+btn('Approve update','approve',m.action.id,'primary')+btn('Reject','reject',m.action.id,'secondary')+'</div>')+'</div>':'')+'</div>').join(''):'<div class="empty">Hello! Ask me who can join soon, what your hiring policy says, or request a stage change.</div>';
  if(busyChat)el.insertAdjacentHTML('beforeend','<div class="message assistant">Checking live data…</div>');el.scrollTop=el.scrollHeight;
}
async function ask(q){
  if(busyChat)return;view='AI Assistant';messages.push({role:'user',answer:q});busyChat=true;render();
  try{const b=await api('/chat','POST',{question:q});messages.push({role:'assistant',...b})}catch(e){messages.push({role:'assistant',answer:e.message})}
  finally{busyChat=false;if(view==='AI Assistant'&&user)render()}
}
function auditPage(el){
  el.innerHTML='<section class="panel"><div class="panel-head"><h2>Recent events</h2><small>Last 100 entries · UTC</small></div>'+(audit.length?'<div class="table-wrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Event</th><th>Details</th></tr></thead><tbody>'+audit.map(a=>'<tr><td>'+html(a.time)+'</td><td>'+html(a.actor)+'</td><td>'+html(a.event)+'</td><td class="audit-detail">'+html(a.detail)+'</td></tr>').join('')+'</tbody></table></div>':empty('No events yet. Changes will appear here.'))+'</section>';
}
function field(name,label,value='',type='text',required=false){return '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+html(value??'')+'" '+(required?'required':'')+(type==='number'?' min="0" step="0.1"':'')+'></label>'}
function selectField(name,label,opts){return '<label>'+label+'<select name="'+name+'" required>'+opts+'</select></label>'}
function modal(title,fields,onSave,readOnly=false){
  $('#modal-title').textContent=title;$('#modal-fields').innerHTML=fields;$('#modal-error').textContent='';
  const submit=$('#modal-form button[type=submit]');submit.hidden=readOnly;
  if(readOnly)$('#modal-fields').querySelectorAll('input,textarea,select').forEach(x=>x.disabled=true);
  $('#modal').showModal();
  $('#modal-form').onsubmit=async e=>{e.preventDefault();if(readOnly)return;submit.disabled=true;try{await onSave(Object.fromEntries(new FormData(e.target)));$('#modal').close();await refresh();render();toast('Saved successfully')}catch(err){$('#modal-error').textContent=err.message}finally{submit.disabled=false}};
}
$('#close-modal').onclick=$('#cancel-modal').onclick=()=>$('#modal').close();
function editJob(id){
  const j=jobs.find(x=>x.id===Number(id))||{status:'Open'};
  modal(id?'Edit job':'Create job',field('title','Job title',j.title,'text',true)+field('department','Department',j.department,'text',true)+field('location','Location',j.location,'text',true)+selectField('status','Status',options(['Open','Closed'],j.status))+'<label>Description<textarea name="description">'+html(j.description||'')+'</textarea></label>',b=>api('/jobs'+(id?'/'+id:''),id?'PATCH':'POST',b));
}
function editCandidate(id){
  const c=candidates.find(x=>x.id===Number(id))||{stage:'Applied',job_id:jobs[0]?.id};
  if(!jobs.length){toast('Create a job first');return}
  modal(id?(canEdit()?'Edit candidate':'Candidate details'):'Add candidate',field('name','Full name',c.name,'text',true)+field('email','Email',c.email,'email',true)+field('phone','Phone (optional)',c.phone)+selectField('job_id','Job',jobOptions(c.job_id))+selectField('stage','Hiring stage',options(stages,c.stage))+field('notice_days','Notice period in days (blank = unknown)',c.notice_days,'number')+field('experience','Years of experience (optional)',c.experience,'number')+field('skills','Skills (optional)',c.skills),b=>api('/candidates'+(id?'/'+id:''),id?'PATCH':'POST',b),!canEdit());
}
async function uploadPolicy(file){
  if(!file)throw Error('Choose a document first');if(file.size>2_000_000)throw Error('Maximum file size is 2 MB');
  const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  await api('/policies','POST',{filename:file.name,base64:btoa(binary)});await refresh();render();toast('Policy uploaded and indexed');
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-action]');if(!button)return;const {action,id}=button.dataset;
  const lock=()=>button.disabled=true;
  try{
    if(action==='demo'){const f=$('#login-form');f.elements.email.value=id+'@demo.local';f.elements.password.value=id==='recruiter'?'Recruiter123!':'Viewer123!';f.requestSubmit();return}
    if(action==='nav'){view=id;render();return}
    if(action==='logout'){await api('/logout','POST');auth=null;user=null;messages=[];preview=null;sessionStorage.removeItem('hireflow-token');loginPage();return}
    if(action==='ask'){await ask(id);return}
    if(action==='job-edit'){editJob(id);return}
    if(action==='candidate-edit'){editCandidate(id);return}
    if(['job-delete','candidate-delete','policy-delete'].includes(action)){
      if(!confirm('Delete this record? This cannot be undone.'))return;
      lock();await api('/'+({'job-delete':'jobs','candidate-delete':'candidates','policy-delete':'policies'}[action])+'/'+id,'DELETE');await refresh();render();toast('Deleted');return;
    }
    if(action==='preview'||action==='sample-preview'){
      lock();const file=$('#csv-file').files[0];if(action==='preview'&&!file)throw Error('Choose a CSV file first');
      if(file&&file.size>500000&&action==='preview')throw Error('CSV maximum size is 500 KB');
      const csv=action==='sample-preview'?await (await fetch('/samples/messy-candidates.csv')).text():await file.text();
      preview=await api('/import/preview','POST',{csv});renderPreview();return;
    }
    if(action==='confirm-import'){
      if(!preview)return;lock();const r=await api('/import/confirm','POST',{id:preview.id});preview=null;await refresh();render();toast(r.imported+' imported, '+r.skipped+' newly duplicate rows skipped');return;
    }
    if(action==='policy-upload'||action==='policy-sample'){
      lock();const file=action==='policy-sample'?new File([await (await fetch('/samples/hiring-policy.md')).text()],'hiring-policy.md',{type:'text/markdown'}):$('#policy-file').files[0];await uploadPolicy(file);return;
    }
    if(action==='approve'||action==='reject'){
      lock();const r=await api('/actions/'+id+'/'+action,'POST');const msg=messages.find(m=>m.action?.id===id);if(msg)msg.action.state=r.status;await refresh();render();toast(r.status==='approved'?'Stage updated and audited':'No changes made');return;
    }
  }catch(err){toast(err.message)}finally{button.disabled=false}
});
document.addEventListener('change',async e=>{
  if(!e.target.matches('[data-stage-id]'))return;const input=e.target;input.disabled=true;
  try{await api('/candidates/'+input.dataset.stageId,'PATCH',{stage:input.value});await refresh();render();toast('Stage updated')}catch(err){toast(err.message);render()}finally{input.disabled=false}
});
(async()=>{if(auth){try{user=await api('/me');await refresh();render();return}catch{sessionStorage.removeItem('hireflow-token');auth=null;user=null}}loginPage()})();
