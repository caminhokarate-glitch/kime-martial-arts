'use strict';
const STORAGE='kime-mvp-demo-v1';
const empty=()=>({classes:[],students:[],sessions:[]});
let state;
try { const saved=JSON.parse(localStorage.getItem(STORAGE)); state=saved && Array.isArray(saved.classes) && Array.isArray(saved.students) && Array.isArray(saved.sessions) ? saved : empty(); } catch { state=empty(); }
const $=id=>document.getElementById(id);
const id=()=>crypto.randomUUID();
const save=()=>localStorage.setItem(STORAGE,JSON.stringify(state));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>new Date();
const localDate=()=>{const d=now();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const month=()=>localDate().slice(0,7);
$('attendance-date').value=localDate();$('report-month').value=month();
function options(el,placeholder,all=false){const previous=el.value;el.replaceChildren();el.add(new Option(placeholder,all?'':''));state.classes.forEach(c=>el.add(new Option(c.name+' · '+c.modality,c.id)));if([...el.options].some(o=>o.value===previous))el.value=previous;}
function refresh(){
 options($('student-class'),'Selecione uma turma');options($('attendance-class'),'Selecione uma turma');options($('report-class'),'Todas as turmas',true);
 $('class-list').innerHTML=state.classes.length?'<div class="list">'+state.classes.map(c=>'<div class="item"><div><strong>'+esc(c.name)+'</strong><br><small>'+esc(c.modality)+' · '+esc(c.schedule||'Horário não informado')+'</small></div><span class="badge">'+state.students.filter(s=>s.classId===c.id).length+' alunos</span></div>').join('')+'</div>':'Nenhuma turma cadastrada.';
 $('student-list').innerHTML=state.students.length?'<div class="list">'+state.students.map(s=>'<div class="item"><div><strong>'+esc(s.name)+'</strong><br><small>'+esc(state.classes.find(c=>c.id===s.classId)?.name||'Turma não encontrada')+'</small></div><span class="badge">Ativo</span></div>').join('')+'</div>':'Nenhum aluno cadastrado.';
 const today=localDate();const sessions=state.sessions.filter(s=>s.date===today);
 const counts=sessions.flatMap(s=>Object.values(s.records));
 const nums=[state.students.length,state.classes.length,counts.filter(r=>r.status==='present').length,counts.filter(r=>r.status==='absent').length];
 $('stats').innerHTML=['Alunos cadastrados','Turmas','Presentes hoje','Faltas injustificadas hoje'].map((s,i)=>'<div class="stat"><b>'+nums[i]+'</b><span>'+s+'</span></div>').join('');
 const m=month();const alertList=state.students.map(s=>({name:s.name,n:state.sessions.filter(a=>a.date.startsWith(m)).map(a=>a.records[s.id]).filter(r=>r?.status==='absent').length})).filter(x=>x.n>=3);
 $('alerts').innerHTML=alertList.length?alertList.map(a=>'<p>'+esc(a.name)+' — '+a.n+' faltas injustificadas neste mês</p>').join(''):'Nenhum alerta no mês atual.';
}
document.querySelectorAll('nav button').forEach(btn=>btn.onclick=()=>{document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===btn));document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===btn.dataset.page));refresh();});
$('class-form').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);state.classes.push({id:id(),name:f.get('name').trim(),modality:f.get('modality'),schedule:f.get('schedule').trim()});save();e.target.reset();refresh();};
$('student-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);if(!state.classes.some(c=>c.id===f.get('classId')))return alert('Selecione uma turma válida.');state.students.push({id:id(),name:f.get('name').trim(),classId:f.get('classId')});save();e.target.reset();refresh();};
let active=null;
$('load-attendance').onclick=()=>{
 const classId=$('attendance-class').value,date=$('attendance-date').value;
 if(!state.classes.some(c=>c.id===classId)||!/^\d{4}-\d{2}-\d{2}$/.test(date))return alert('Selecione a turma e a data.');
 if(date>localDate())return alert('Não é permitido registrar aulas futuras.');
 let session=state.sessions.find(s=>s.classId===classId && s.date===date);
 if(!session){session={id:id(),classId,date,records:{},audit:[]};state.sessions.push(session);}
 active=session.id;
 const students=state.students.filter(s=>s.classId===classId);
 for(const student of students)if(!session.records[student.id])session.records[student.id]={status:'pending',reason:'',updatedAt:null};
 save();renderAttendance();
};
function renderAttendance(){
 const session=state.sessions.find(s=>s.id===active);if(!session)return;
 const students=state.students.filter(s=>s.classId===session.classId);
 $('attendance-panel').innerHTML='<h2>Chamada · '+esc(session.date)+'</h2><p class="subtitle">Todos começam como pendentes. Revise individualmente e salve.</p>'+(!students.length?'<p>Essa turma não possui alunos.</p>':'')+students.map(s=>{
 const r=session.records[s.id]||{status:'pending',reason:''};return '<div class="attendance-row"><strong>'+esc(s.name)+'</strong><label>Situação<select data-student="'+esc(s.id)+'" class="attendance-status"><option value="pending" '+(r.status==='pending'?'selected':'')+'>Pendente</option><option value="present" '+(r.status==='present'?'selected':'')+'>Presente</option><option value="absent" '+(r.status==='absent'?'selected':'')+'>Falta injustificada</option><option value="justified" '+(r.status==='justified'?'selected':'')+'>Falta justificada</option></select></label><label>Motivo (se justificada)<input class="attendance-reason" data-student="'+esc(s.id)+'" maxlength="200" value="'+esc(r.reason)+'" placeholder="Não registre dados médicos sensíveis"></label></div>';
 }).join('')+'<div class="actions"><button id="save-attendance" class="primary">Salvar chamada</button></div>';
 $('save-attendance').onclick=()=>{
 const change=[];
 for(const select of document.querySelectorAll('.attendance-status')){
 const sid=select.dataset.student,status=select.value;const reason=document.querySelector('.attendance-reason[data-student="'+sid+'"]').value.trim();
 if(status==='justified'&&!reason)return alert('Informe o motivo da falta justificada.');
 const old=session.records[sid]||{status:'pending',reason:''};
 if(old.status!==status||old.reason!==(status==='justified'?reason:''))change.push({sid,status,reason:status==='justified'?reason:'',old});
 }
 for(const c of change){session.records[c.sid]={status:c.status,reason:c.reason,updatedAt:new Date().toISOString()};session.audit.push({studentId:c.sid,from:c.old.status,to:c.status,reason:c.reason,at:new Date().toISOString(),actor:'Usuário local não autenticado'});}
 save();refresh();alert('Chamada salva. '+change.length+' registro(s) atualizado(s).');};
}
function reportText(){
 const m=$('report-month').value,cid=$('report-class').value;
 if(!/^\d{4}-\d{2}$/.test(m))return 'Selecione um mês válido.';
 const students=state.students.filter(s=>!cid||s.classId===cid);
 const sessions=state.sessions.filter(s=>s.date.startsWith(m)&&(!cid||s.classId===cid));
 const title=cid?(state.classes.find(c=>c.id===cid)?.name||'Turma não encontrada'):'Todas as turmas';
 const lines=['KIME MARTIAL ARTS','RELATÓRIO DE FREQUÊNCIA','Mês: '+m,'Turma: '+title,'Aulas registradas: '+sessions.length,''];
 for(const s of students){
 const rs=sessions.filter(a=>a.classId===s.classId).map(a=>a.records[s.id]?.status||'pending');
 lines.push(s.name+' — Presenças: '+rs.filter(x=>x==='present').length+' | Faltas: '+rs.filter(x=>x==='absent').length+' | Justificadas: '+rs.filter(x=>x==='justified').length+' | Pendentes: '+rs.filter(x=>x==='pending').length);
 }
 if(!students.length)lines.push('Nenhum aluno para os filtros selecionados.');
 lines.push('','Relatório demonstrativo · Dados locais, não validados.');
 return lines.join('\n');
}
$('generate-report').onclick=()=>{$('report-output').textContent=reportText();};
$('copy-report').onclick=async()=>{try{await navigator.clipboard.writeText($('report-output').textContent);alert('Texto copiado.');}catch{alert('Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.');}};
$('share-report').onclick=()=>{const text=$('report-output').textContent;if(navigator.share){navigator.share({text}).catch(()=>{});}else{window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');}};
$('print-report').onclick=()=>{if($('report-output').textContent.startsWith('Selecione'))$('report-output').textContent=reportText();window.print();};
refresh();