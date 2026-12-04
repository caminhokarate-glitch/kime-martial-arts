'use strict';
// KIME: interface experimental ligada ao D1. Apenas dados fictícios até revisão de privacidade.
const $=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Belem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let classes=[],students=[],role=null,currentSession=null,attendanceRecords={};
$('attendance-date').value=today();
$('report-month').value=today().slice(0,7);
const message=(s,error=false)=>{const e=$('kime-message');e.textContent=s;e.style.color=error?'#ffb5a8':'#a6e2ff';};
async function api(path,method='GET',body){
  const response=await fetch('/api'+path,{method,credentials:'same-origin',
    headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  let data;try{data=await response.json();}catch{throw new Error('Resposta inesperada do servidor ('+response.status+').');}
  if(!response.ok)throw new Error(data.error||'Falha na API ('+response.status+').');
  return data;
}
async function guarded(job){try{return await job();}catch(e){message(e.message||'Erro inesperado.',true);return null;}}
const setOptions=(element,placeholder,first='')=>{
 const old=element.value;element.replaceChildren();element.add(new Option(placeholder,first));
 for(const c of classes)element.add(new Option(c.name+' · '+c.modality,c.id));
 if([...element.options].some(x=>x.value===old))element.value=old;
};
function render(){
 setOptions($('student-class'),'Selecione uma turma');
 setOptions($('attendance-class'),'Selecione uma turma');
 setOptions($('report-class'),'Todas as turmas');
 $('class-list').innerHTML=classes.length?'<div class="list">'+classes.map(c=>'<div class="item"><div><strong>'+escapeHTML(c.name)+'</strong><br><small>'+escapeHTML(c.modality)+' · '+escapeHTML(c.schedule||'Horário não informado')+'</small></div><span class="badge">'+students.filter(s=>s.classId===c.id).length+' alunos</span></div>').join('')+'</div>':'Nenhuma turma registrada no D1.';
 $('student-list').innerHTML=students.length?'<div class="list">'+students.map(s=>'<div class="item"><div><strong>'+escapeHTML(s.name)+'</strong><br><small>'+escapeHTML(classes.find(c=>c.id===s.classId)?.name||'Turma desconhecida')+'</small></div><span class="badge">'+(s.active?'Ativo':'Inativo')+'</span></div>').join('')+'</div>':'Nenhum aluno registrado no D1.';
 $('stats').innerHTML=[['Alunos cadastrados',students.length],['Turmas',classes.length],['Presentes hoje','—'],['Faltosos hoje','—']].map(([name,value])=>'<div class="stat"><b>'+value+'</b><span>'+escapeHTML(name)+'</span></div>').join('');
 $('alerts').textContent='Carregando alertas mensais...';
 const restricted=role!=='admin';
 for(const name of ['class-form','student-form']){
  const b=$(name).querySelector('button[type=submit]');b.disabled=restricted;
 }
}
async function updateDashboard(){
 const date=today(),month=date.slice(0,7);
 const d=await api('/dashboard?'+new URLSearchParams({date,month}));
 $('stats').innerHTML=[
  ['Alunos cadastrados',students.filter(s=>s.active).length],
  ['Turmas',classes.filter(c=>c.active).length],
  ['Presentes hoje',d.today.present],
  ['Faltas injustificadas hoje',d.today.absent]
 ].map(([label,value])=>'<div class="stat"><b>'+Number(value)+'</b><span>'+escapeHTML(label)+'</span></div>').join('');
 $('alerts').innerHTML=d.alerts.length
  ?'<p>Alunos com três ou mais faltas injustificadas em '+escapeHTML(month)+':</p>'+
    d.alerts.map(a=>'<p><strong>'+escapeHTML(a.name)+'</strong> · '+escapeHTML(a.className)+
    ' — '+Number(a.absent)+' injustificadas, '+Number(a.justified)+' justificadas</p>').join('')
  :'<p>Nenhum aluno atingiu três faltas injustificadas neste mês.</p>';
}
async function load(){
 const [me,cl,st]=await Promise.all([api('/me'),api('/classes'),api('/students')]);
 role=me.role;classes=cl.items;students=st.items;render();
 $('kime-user').textContent='Acesso: '+role;
 message('Dados carregados do banco Cloudflare D1.');
 await updateDashboard();
}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>{
 document.querySelectorAll('nav button').forEach(n=>n.classList.toggle('active',n===b));
 document.querySelectorAll('section.page').forEach(p=>p.classList.toggle('active',p.id===b.dataset.page));
 message('');
}));
// Bloqueia cliques repetidos até o servidor confirmar o cadastro.
let savingClass=false;
$('class-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(savingClass)return;
 const form=e.currentTarget,button=form.querySelector('button[type="submit"]');
 const f=new FormData(form);
 const name=String(f.get('name')||'').trim();
 const modality=String(f.get('modality')||'').trim();
 const schedule=String(f.get('schedule')||'').trim();
 if(!name||!modality)return message('Informe o nome e a modalidade.',true);
 if(classes.some(x=>x.name.trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR') &&
    x.modality.trim().toLocaleLowerCase('pt-BR')===modality.toLocaleLowerCase('pt-BR') &&
    (x.schedule||'').trim().toLocaleLowerCase('pt-BR')===schedule.toLocaleLowerCase('pt-BR'))){
   return message('Essa turma já está cadastrada. Confira a lista antes de criar outra.',true);
 }
 savingClass=true;button.disabled=true;
 const previous=button.textContent;button.textContent='Salvando...';
 try{
  await api('/classes','POST',{name,modality,schedule});
  form.reset();
  message('Turma salva no D1.');
  try{await load();message('Turma salva no D1.');}
  catch(e){message('Turma salva, mas a lista não atualizou. Recarregue a página antes de tentar novamente.',true);}
 }catch(e){message(e.message||'Não foi possível salvar a turma.',true);}
 finally{savingClass=false;button.disabled=role!=='admin';button.textContent=previous;}
});
$('student-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget);
 if(!f.get('classId'))return message('Selecione uma turma.',true);
 const done=await guarded(()=>api('/students','POST',{name:f.get('name'),classId:f.get('classId')}));
 if(!done)return;e.currentTarget.reset();await guarded(load);message('Aluno salvo no D1.');
});
$('load-attendance').addEventListener('click',async()=>{
 const classId=$('attendance-class').value,date=$('attendance-date').value;
 if(!classId||!date)return message('Selecione turma e data.',true);
 const result=await guarded(async()=>{
  const created=await api('/sessions','POST',{classId,date});
  const found=await api('/sessions?classId='+encodeURIComponent(classId)+'&date='+date);
  return {session:created.session,records:found.records};
 });
 if(!result)return;
 currentSession=result.session;
 attendanceRecords=Object.fromEntries(result.records.map(r=>[r.studentId,r]));
 renderAttendance();
 message('Aula aberta no banco D1.');
});
// A fonte de verdade da chamada é sempre o D1. Não exibimos como "salvo" o que ainda está no formulário.
const attendanceLabels={
 pending:'Pendente',present:'Presente',absent:'Falta injustificada',justified:'Falta justificada'
};
function savedBadge(record){
 if(!record)return '<span class="attendance-pill attendance-pill-unregistered">○ Não registrado</span>';
 const status=Object.hasOwn(attendanceLabels,record.status)?record.status:'pending';
 return '<span class="attendance-pill status-'+status+'">'+escapeHTML(attendanceLabels[status])+' · Salvo</span>';
}
function attendanceSummary(){
 if(!currentSession)return;
 const members=students.filter(s=>s.classId===currentSession.classId&&s.active);
 const counters={present:0,absent:0,justified:0,pending:0};
 for(const s of members){
  const r=attendanceRecords[s.id];
  const k=r && Object.hasOwn(counters,r.status)?r.status:'pending';
  counters[k]++;
 }
 $('attendance-summary').innerHTML=[
  ['Presentes',counters.present,'present'],['Faltas',counters.absent,'absent'],
  ['Justificadas',counters.justified,'justified'],['Pendentes / não registrados',counters.pending,'pending']
 ].map(([label,value,status])=>'<div class="attendance-count status-'+status+'"><strong>'+value+'</strong><span>'+label+'</span></div>').join('');
}
function markDirty(studentId){
 const select=[...document.querySelectorAll('.att-status')].find(e=>e.dataset.id===studentId);
 const reason=[...document.querySelectorAll('.att-reason')].find(e=>e.dataset.id===studentId);
 const saved=attendanceRecords[studentId]||null;
 const originalStatus=saved?.status||'pending';
 const originalReason=saved?.reason||'';
 const dirty=select.value!==originalStatus || (select.value==='justified'&&reason.value.trim()!==originalReason);
 const row=select.closest('.attendance-row');
 row.classList.toggle('attendance-dirty',dirty);
 const info=row.querySelector('.attendance-pending');
 info.hidden=!dirty;
 const badge=row.querySelector('.attendance-saved');
 badge.innerHTML=savedBadge(saved);
 const unsaved=[...document.querySelectorAll('.attendance-row.attendance-dirty')].length;
 $('attendance-dirty-count').textContent=unsaved?'● '+unsaved+' alteração(ões) não salva(s)':'Nenhuma alteração pendente de salvamento.';
 $('save-att').disabled=unsaved===0;
}
function renderAttendance(){
 if(!currentSession)return;
 const members=students.filter(s=>s.classId===currentSession.classId&&s.active);
 const statuses=[['pending','Pendente'],['present','Presente'],['absent','Falta injustificada'],['justified','Falta justificada']];
 $('attendance-panel').innerHTML=
  '<div class="attendance-heading"><div><h2>Chamada · '+escapeHTML(currentSession.date)+'</h2>'+
  '<p class="subtitle">O indicador colorido mostra o último registro confirmado no banco D1. Alterações feitas no formulário precisam ser salvas.</p></div>'+
  '<span class="attendance-online">● D1 conectado</span></div>'+
  '<div class="attendance-summary" id="attendance-summary"></div>'+
  (!members.length?'<p>Não há alunos ativos nesta turma.</p>':'')+
  members.map(s=>{
   const record=attendanceRecords[s.id]||null;
   const status=record?.status||'pending';
   return '<div class="attendance-row" data-student-id="'+escapeHTML(s.id)+'">'+
   '<div class="attendance-identity"><strong>'+escapeHTML(s.name)+'</strong>'+
   '<div class="attendance-saved">'+savedBadge(record)+'</div>'+
   '<small class="attendance-pending" hidden>● Alteração não salva</small></div>'+
   '<label>Selecionar situação<select class="att-status" data-id="'+escapeHTML(s.id)+'">'+
   statuses.map(([v,label])=>'<option value="'+v+'" '+(status===v?'selected':'')+'>'+label+'</option>').join('')+
   '</select></label><label>Motivo (somente se justificada)'+
   '<input class="att-reason" data-id="'+escapeHTML(s.id)+'" maxlength="200" value="'+escapeHTML(record?.reason||'')+
   '" placeholder="Não informe detalhes médicos"></label></div>';
  }).join('')+
  '<div class="attendance-actionbar"><div id="attendance-dirty-count" role="status" aria-live="polite">Nenhuma alteração pendente de salvamento.</div>'+
  '<button class="primary" id="save-att" disabled>Salvar alterações no D1</button></div>'+
  '<p id="attendance-feedback" class="attendance-feedback" role="status" aria-live="polite">Registro exibido conforme os dados consultados no banco.</p>';
 attendanceSummary();
 document.querySelectorAll('.att-status,.att-reason').forEach(el=>el.addEventListener(
  el.classList.contains('att-status')?'change':'input',()=>markDirty(el.dataset.id)
 ));
 $('save-att').onclick=saveAttendance;
}
let savingAttendance=false;
async function saveAttendance(){
 if(savingAttendance||!currentSession)return;
 const sessionId=currentSession.id;
 const inputs=[...document.querySelectorAll('.att-status')];
 const updates=inputs.map(sel=>{
  const studentId=sel.dataset.id,status=sel.value;
  const reason=[...document.querySelectorAll('.att-reason')].find(el=>el.dataset.id===studentId).value.trim();
  return {studentId,status,reason:status==='justified'?reason:''};
 });
 const changes=updates.filter(record=>{
  const old=attendanceRecords[record.studentId]||{status:'pending',reason:''};
  return old.status!==record.status||(old.reason||'')!==record.reason;
 });
 if(!changes.length)return;
 if(changes.some(x=>x.status==='justified'&&!x.reason)){
  const text='Informe o motivo de todas as faltas justificadas antes de salvar.';
  $('attendance-feedback').textContent=text; $('attendance-feedback').dataset.kind='error';
  return message(text,true);
 }
 savingAttendance=true;
 const button=$('save-att'),loadButton=$('load-attendance');
 button.disabled=true;loadButton.disabled=true;
 button.textContent='Salvando no D1...';
 document.querySelectorAll('.att-status,.att-reason').forEach(el=>el.disabled=true);
 $('attendance-feedback').textContent='Salvando '+changes.length+' alteração(ões). Não feche esta página.';
 $('attendance-feedback').dataset.kind='pending';
 let savedCount=0,failed=false;
 try{
  for(const record of changes){
   await api('/sessions/'+encodeURIComponent(sessionId)+'/attendance','PUT',record);
   savedCount++;
  }
 }catch(e){
  failed=true;
  $('attendance-feedback').textContent='Falha ao salvar: '+(e.message||'erro de rede')+'. Vamos conferir o que foi gravado.';
  $('attendance-feedback').dataset.kind='error';
 }
 // Busca novamente o estado persistido: mesmo em salvamento parcial a tela mostrará o que o D1 retornou.
 try{
  const sess=await api('/sessions?'+new URLSearchParams({classId:currentSession.classId,date:currentSession.date}));
  if(currentSession.id!==sessionId)return;
  attendanceRecords=Object.fromEntries(sess.records.map(r=>[r.studentId,r]));
  renderAttendance();
  const confirmation=failed
   ?'Alguns registros podem não ter sido salvos. Estado atualizado pelo D1. Confira os indicadores e salve novamente o que faltar.'
   :'✓ '+savedCount+' alteração(ões) confirmada(s) no banco D1.';
  $('attendance-feedback').textContent=confirmation;
  $('attendance-feedback').dataset.kind=failed?'error':'success';
  message(confirmation,failed);
 }catch(e){
  $('attendance-feedback').textContent='Não foi possível reconferir os registros no D1. Reabra a chamada antes de fazer novas alterações.';
  $('attendance-feedback').dataset.kind='error';
  message('Falha na conferência após salvar. Reabra a chamada.',true);
  button.textContent='Salvar alterações no D1';
  document.querySelectorAll('.att-status,.att-reason').forEach(el=>el.disabled=false);
  for(const x of changes)markDirty(x.studentId);
 }finally{
  savingAttendance=false;loadButton.disabled=false;
  try{await updateDashboard();}catch{message('Chamada processada; o painel não atualizou. Recarregue a página.',true);}
 }
}
$('generate-report').onclick=()=>guarded(async()=>{
 const m=$('report-month').value,c=$('report-class').value;
 if(!m)return message('Selecione um mês.',true);
 const params=new URLSearchParams({month:m});if(c)params.set('classId',c);
 const data=await api('/reports?'+params);
 let lines=['KIME MARTIAL ARTS','RELATÓRIO MENSAL','Mês: '+m,'Turma: '+(classes.find(x=>x.id===c)?.name||'Todas'),''];
 for(const s of data.items)lines.push(s.name+' ('+s.className+') — Presenças: '+s.present+' | Faltas: '+s.absent+' | Justificadas: '+s.justified);
 if(!data.items.length)lines.push('Nenhum aluno encontrado.');
 lines.push('','Relatório em fase de testes. Não usar para decisões oficiais.');
 $('report-output').textContent=lines.join('\n');message('Relatório consultado no D1.');
});
$('copy-report').onclick=()=>guarded(async()=>{await navigator.clipboard.writeText($('report-output').textContent);message('Relatório copiado.');});
$('share-report').onclick=async()=>{
 const text=$('report-output').textContent;
 if(navigator.share){try{await navigator.share({text});}catch{}}
 else window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');
};
$('print-report').onclick=()=>window.print();
guarded(load);
