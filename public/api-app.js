'use strict';
// KIME: interface experimental ligada ao D1. Apenas dados fictícios até revisão de privacidade.
const $=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Belem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let classes=[],students=[],role=null,currentSession=null,attendanceRecords={};
$('attendance-date').value=today();
$('report-day').value=today();
$('pdf-report-day').value=today();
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

/* Capture local e efêmera para ajudar a conferência da chamada.
   Não cria template facial, não faz reconhecimento nem persiste/upload de imagem. */
let photoStream=null,photoGeneration=0;
let photoTagging=false,photoTags=[],detectedFaces=[],detectingFaces=false;

let recognitionModulePromise=null,autoRecognitionBusy=false;
async function recognitionModule(){
 if(!recognitionModulePromise)recognitionModulePromise=import('./face-recognition-local.js')
   .catch(e=>{recognitionModulePromise=null;throw e;});
 return recognitionModulePromise;
}
function recognitionStatus(msg,error=false){
 const el=$('photo-recognition-status');
 el.textContent=msg;
 el.dataset.kind=error?'error':'info';
}
async function runAutomaticRecognition(){
 if(autoRecognitionBusy||!currentSession||$('photo-preview').hidden)return;
 const rec=await recognitionModule();
 if(!rec.isUnlocked())return;
 if(document.querySelector('.attendance-row.attendance-dirty')){
  return recognitionStatus('Há alterações manuais não salvas. Conclua-as antes de reconhecer automaticamente.',true);
 }
 autoRecognitionBusy=true;
 const generation=photoGeneration,sessionId=currentSession.id,classId=currentSession.classId;
 try{
  recognitionStatus('Comparando rostos com referências criptografadas deste aparelho...');
  const result=await rec.recognize($('photo-preview'),classId,msg=>recognitionStatus(msg));
  if(generation!==photoGeneration||currentSession?.id!==sessionId)return;
  let saved=0,skipped=0,failed=0;
  for(const candidate of result.accepted){
   if(generation!==photoGeneration||currentSession?.id!==sessionId)break;
   const student=students.find(s=>s.id===candidate.studentId&&s.classId===classId&&s.active);
   if(!student){skipped++;continue;}
   const previous=attendanceRecords[student.id]?.status||'pending';
   // Nunca sobrescrever uma falta/justificativa já confirmada; exige conferência manual.
   if(previous==='absent'||previous==='justified'){skipped++;continue;}
   try{
    if(previous!=='present'){
     await api('/sessions/'+encodeURIComponent(sessionId)+'/attendance','PUT',
       {studentId:student.id,status:'present',reason:''});
    }
    if(!photoTags.some(t=>t.studentId===student.id)){
     photoTags.push({studentId:student.id,
       x:Math.min(1,candidate.box.x+candidate.box.width/2),
       y:Math.min(1,candidate.box.y+candidate.box.height/2)});
    }
    saved++;
   }catch(e){failed++;console.warn('Automatic presence failed:',e.message);}
  }
  if(generation!==photoGeneration||currentSession?.id!==sessionId)return;
  if(saved||failed){
   const fresh=await api('/sessions?'+new URLSearchParams({classId,date:currentSession.date}));
   if(currentSession?.id!==sessionId)return;
   attendanceRecords=Object.fromEntries(fresh.records.map(r=>[r.studentId,r]));
   renderAttendance();renderPhotoTags();
   try{await updateDashboard();}catch{}
  }
  const messageText=saved+' pessoa(s) reconhecida(s) e presença(s) conferida(s) no D1. '+
   result.uncertain.length+' rosto(s) sem identificação segura. '+
   skipped+' registro(s) mantido(s) para revisão. '+
   (failed?failed+' erro(s) de gravação.':'');
  recognitionStatus(messageText,Boolean(failed));
  photoStatus('Reconhecimento local concluído; confira os casos pendentes. Não identificados não recebem falta.');
 }catch(e){
  recognitionStatus('Falha no reconhecimento local: '+(e.message||'Erro desconhecido')+'. A chamada manual continua disponível.',true);
 }finally{autoRecognitionBusy=false;}
}
$('photo-recognition-unlock').addEventListener('click',async()=>{
 const button=$('photo-recognition-unlock');
 if(!$('photo-recognition-consent').checked){
  return recognitionStatus('Confirme que o teste será exclusivamente com adulto autorizado.',true);
 }
 const pass=$('photo-recognition-pass').value;
 button.disabled=true;button.textContent='Preparando...';
 try{
  const rec=await recognitionModule();
  const count=await rec.unlock(pass);
  $('photo-recognition-pass').value='';
  $('photo-recognition-consent').checked=false;
  recognitionStatus('Identificação local ativa. '+count+' referência(s) desbloqueada(s). Associe manualmente o primeiro rosto; as próximas fotos serão comparadas automaticamente.');
  await runAutomaticRecognition();
 }catch(error){recognitionStatus(error.message||'Falha ao desbloquear perfis.',true);}
 finally{button.disabled=false;button.textContent='Ativar uma vez neste aparelho';}
});
$('photo-recognition-retry').addEventListener('click',async()=>{
 const rec=await recognitionModule();
 if(!rec.isUnlocked())return recognitionStatus('Primeiro ative o reconhecimento neste aparelho com sua frase de acesso.',true);
 if($('photo-preview').hidden)return recognitionStatus('Carregue uma foto antes de reconhecer.',true);
 await runAutomaticRecognition();
});
$('photo-recognition-erase').addEventListener('click',async()=>{
 if(!confirm('Apagar definitivamente todas as referências biométricas de teste deste navegador?'))return;
 try{
  const rec=await recognitionModule();rec.erase();
  recognitionStatus('Referências locais de reconhecimento apagadas. A chamada no D1 não foi alterada.');
 }catch(e){recognitionStatus('Falha ao apagar dados locais: '+e.message,true);}
});

function resetPhotoTags(){
 closeQuickStudentForm();
 photoTagging=false;photoTags=[];detectedFaces=[];
 $('photo-detection').hidden=true;
 $('photo-recognition-panel').hidden=true;
 $('photo-detected-faces').replaceChildren();
 $('photo-detection-status').textContent='A detecção local identifica apenas rostos, não nomes.';
 $('photo-association').hidden=true;
 $('photo-tag-stage').hidden=true;
 $('photo-markers').replaceChildren();
 $('photo-associated-list').replaceChildren();
 $('photo-add-marker').textContent='Marcar rosto na foto';
 $('photo-tap-hint').textContent='Escolha um aluno, depois toque em “Marcar rosto na foto”.';
}
function refreshPhotoStudents(){
 const select=$('photo-student-select');
 select.replaceChildren(new Option('Selecione o aluno',''));
 if(!currentSession)return;
 for(const s of students.filter(x=>x.classId===currentSession.classId&&x.active)){
  select.add(new Option(s.name,s.id));
 }
}
// Cadastro rápido dentro da chamada: mantém foto, marcações e alterações ainda não salvas.
function closeQuickStudentForm(){
 $('photo-new-student-form').hidden=true;
 $('photo-new-student-form').style.display='';
 $('photo-new-student-toggle').hidden=false;
 $('photo-new-student-toggle').setAttribute('aria-expanded','false');
 $('photo-new-student-name').value='';
 $('photo-new-student-feedback').textContent='';
}
function openQuickStudentForm(){
 const form=$('photo-new-student-form'),toggle=$('photo-new-student-toggle');
 // Abrir o formulário deve funcionar mesmo se a sessão ou a permissão estiverem incompletas.
 // Somente o botão de salvar depende de autorização da API.
 form.hidden=false;
 form.style.display='block';
 toggle.hidden=true;
 toggle.setAttribute('aria-expanded','true');
 const schoolClass=classes.find(c=>c.id===currentSession?.classId);
 $('photo-new-student-class').textContent=currentSession
  ?'Turma: '+(schoolClass?.name||'Turma selecionada')+' — vínculo automático.'
  :'Abra a chamada para selecionar a turma antes do cadastro.';
 const allowed=currentSession && role==='admin';
 $('photo-new-student-submit').disabled=!allowed;
 $('photo-new-student-feedback').textContent=!currentSession
  ?'Abra uma chamada antes de salvar o aluno.'
  :role!=='admin'
   ?'Sua conta não tem permissão para cadastrar alunos. Solicite ao administrador.'
   :'Informe o nome do novo aluno para cadastrá-lo na turma desta chamada.';
 photoStatus('Formulário de cadastro rápido aberto.');
 requestAnimationFrame(()=>{
  form.scrollIntoView({block:'center',behavior:'smooth'});
  if(allowed)$('photo-new-student-name').focus({preventScroll:true});
 });
}
$('photo-new-student-toggle').onclick=openQuickStudentForm;
$('photo-new-student-cancel').addEventListener('click',closeQuickStudentForm);
let quickStudentSaving=false;
$('photo-new-student-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(quickStudentSaving||!currentSession)return;
 if(role!=='admin')return photoStatus('Somente administradores podem cadastrar alunos.',true);
 const form=e.currentTarget,button=$('photo-new-student-submit');
 const name=$('photo-new-student-name').value.trim();
 const classId=currentSession.classId;
 if(!name)return;
 const existing=students.find(s=>s.classId===classId&&s.name.trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));
 if(existing){
  $('photo-new-student-feedback').textContent='Este nome já existe na turma. Selecione-o na lista.';
  refreshPhotoStudents();
  $('photo-student-select').value=existing.id;
  return;
 }
 quickStudentSaving=true;button.disabled=true;button.textContent='Cadastrando...';
 $('photo-new-student-feedback').textContent='Salvando aluno no banco D1...';
 try{
  const saved=await api('/students','POST',{name,classId});
  if(!saved?.id)throw new Error('Servidor não confirmou o identificador do aluno.');
  // Atualiza os dados locais sem substituir a foto nem apagar as marcações da chamada.
  students.push({id:saved.id,name,classId,active:1});
  const draft=[...document.querySelectorAll('.att-status')].map(select=>({
   id:select.dataset.id,
   status:select.value,
   reason:[...document.querySelectorAll('.att-reason')].find(input=>input.dataset.id===select.dataset.id)?.value||''
  }));
  renderAttendance();
  for(const item of draft){
   const select=[...document.querySelectorAll('.att-status')].find(el=>el.dataset.id===item.id);
   const reason=[...document.querySelectorAll('.att-reason')].find(el=>el.dataset.id===item.id);
   if(select&&reason){select.value=item.status;reason.value=item.reason;markDirty(item.id);}
  }
  refreshPhotoStudents();
  $('photo-student-select').value=saved.id;
  renderPhotoTags();
  closeQuickStudentForm();
  // Atualiza listas e indicadores sem executar render(), que poderia alterar a chamada aberta.
  const members=students.filter(s=>s.classId===classId);
  const entry=document.createElement('div');
  entry.className='item';
  entry.textContent=name+' · '+(classes.find(c=>c.id===classId)?.name||'Turma');
  $('student-list').append(entry);
  photoStatus('Aluno cadastrado no D1 e selecionado. Agora toque em “Marcar rosto na foto”.');
  message('Aluno cadastrado e disponível nesta chamada.');
 }catch(error){
  $('photo-new-student-feedback').textContent='Não foi possível cadastrar: '+(error.message||'erro desconhecido')+'. Confira antes de tentar novamente.';
  photoStatus('Cadastro não confirmado. A chamada e a fotografia foram preservadas.',true);
 }finally{
  quickStudentSaving=false;button.disabled=false;button.textContent='Cadastrar e selecionar';
 }
});
function renderPhotoTags(){
 const markers=$('photo-markers');markers.replaceChildren();
 const list=$('photo-associated-list');list.replaceChildren();
 for(const tag of photoTags){
  const member=students.find(s=>s.id===tag.studentId);
  if(!member)continue;
  const marker=document.createElement('span');
  marker.className='photo-marker';
  marker.style.left=(tag.x*100).toFixed(2)+'%';
  marker.style.top=(tag.y*100).toFixed(2)+'%';
  marker.textContent=String(photoTags.indexOf(tag)+1);
  marker.title=member.name;
  markers.append(marker);
  const row=document.createElement('div');row.className='photo-tag-item';
  const label=document.createElement('span');label.textContent=(photoTags.indexOf(tag)+1)+'. '+member.name+' — presença confirmada no D1';
  const remove=document.createElement('button');remove.type='button';remove.textContent='Remover marcação';
  remove.addEventListener('click',()=>{
   photoTags=photoTags.filter(t=>t!==tag);
   renderPhotoTags();
   photoStatus('Marcação visual removida; a presença já salva permanece no D1. Para corrigi-la, altere a situação na chamada.');
  });
  row.append(label,remove);list.append(row);
 }
}
$('photo-add-marker').addEventListener('click',()=>{
 const select=$('photo-student-select');
 if(!select.value)return photoStatus('Primeiro selecione o aluno correspondente.',true);
 if(photoTags.some(t=>t.studentId===select.value))return photoStatus('Esse aluno já foi marcado na foto. Remova a marcação anterior para trocar.',true);
 photoTagging=true;
 $('photo-tag-stage').classList.add('photo-tap-ready');
 $('photo-tap-hint').textContent='Agora toque no centro do rosto de '+select.selectedOptions[0].text+'.';
});
// Confirmação manual de identidade; a detecção apenas localiza rostos.
let photoPresenceSaving=false;
async function confirmFaceForSelectedStudent(x,y){
 if(photoPresenceSaving||savingAttendance||!currentSession)return;
 const studentId=$('photo-student-select').value;
 const sessionId=currentSession.id;
 const student=students.find(s=>s.id===studentId&&s.classId===currentSession.classId);
 if(!student)return photoStatus('Selecione primeiro o nome correspondente ao rosto.',true);
 if(photoTags.some(t=>t.studentId===studentId))return photoStatus('Aluno já marcado nesta foto.',true);
 photoPresenceSaving=true;
 photoStatus('Salvando presença de '+student.name+' no D1...');
 try{
  await api('/sessions/'+encodeURIComponent(sessionId)+'/attendance','PUT',{studentId,status:'present',reason:''});
  if(currentSession?.id!==sessionId)return;
  const fresh=await api('/sessions?'+new URLSearchParams({classId:currentSession.classId,date:currentSession.date}));
  if(currentSession?.id!==sessionId)return;
  attendanceRecords=Object.fromEntries(fresh.records.map(r=>[r.studentId,r]));
  if(attendanceRecords[studentId]?.status!=='present')throw new Error('Presença não confirmada após consulta ao banco.');
  photoTags.push({studentId,x,y});
  photoTagging=false;$('photo-tag-stage').classList.remove('photo-tap-ready');
  $('photo-student-select').value='';
  $('photo-tap-hint').textContent='Presença confirmada no D1. Selecione outro aluno e toque no rosto correspondente.';
  renderPhotoTags();
  renderAttendance();
  photoStatus('✓ '+student.name+' — Presente, confirmado e salvo no D1.');
  // Criar referência apenas quando modo de teste adulto foi ativado de forma explícita.
  try{
   const rec=await recognitionModule();
   if(rec.isUnlocked()){
    recognitionStatus('Cadastrando referência facial local criptografada...');
    const enrolled=await rec.enroll($('photo-preview'),x,y,currentSession.classId,studentId,msg=>recognitionStatus(msg));
    recognitionStatus(enrolled.enrolled
      ?'Referência local de '+student.name+' gravada com criptografia. Nas próximas fotos, a associação será sugerida automaticamente.'
      :'Presença salva, mas a referência facial não foi criada: '+enrolled.reason,!enrolled.enrolled);
   }
  }catch(e){recognitionStatus('Presença salva, mas o perfil facial não pôde ser criado: '+(e.message||'erro'),true);}
  message('Presença de '+student.name+' salva automaticamente.');
  try{await updateDashboard();}catch{}
 }catch(error){
  photoStatus('Não foi possível confirmar a presença: '+(error.message||'erro de rede')+'. Reabra a chamada para conferir antes de repetir.',true);
 }finally{photoPresenceSaving=false;}
}
$('photo-preview').addEventListener('click',event=>{
 if(!photoTagging)return;
 const rect=event.currentTarget.getBoundingClientRect();
 const x=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
 const y=Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
 return confirmFaceForSelectedStudent(x,y);
});
function renderDetectedFaces(){
 const overlay=$('photo-detected-faces');
 overlay.replaceChildren();
 for(const [index,face] of detectedFaces.entries()){
  const control=document.createElement('button');
  control.type='button';
  control.className='photo-face-box';
  control.style.left=(face.x*100)+'%';
  control.style.top=(face.y*100)+'%';
  control.style.width=(Math.min(face.w,1-face.x)*100)+'%';
  control.style.height=(Math.min(face.h,1-face.y)*100)+'%';
  control.setAttribute('aria-label','Rosto localizado '+(index+1)+'. Selecione um aluno e toque para associar.');
  control.textContent=String(index+1);
  control.addEventListener('click',async()=>{
   const x=face.x+face.w/2,y=face.y+face.h/2;
   await confirmFaceForSelectedStudent(x,y);
  });
  overlay.append(control);
 }
}
$('photo-detect-faces').addEventListener('click',async()=>{
 const image=$('photo-preview'),button=$('photo-detect-faces');
 if(detectingFaces||image.hidden)return;
 // Somente fotos de teste autorizadas; detectar rosto não concede autorização biométrica.
 detectingFaces=true;button.disabled=true;
 $('photo-detection-status').textContent='Carregando detector e localizando rostos no próprio celular...';
 const generation=photoGeneration;
 try{
  const detector=await import('./face-detection.js');
  const found=await detector.detectFacesInImage(image,(progress)=>{
   if(generation===photoGeneration)$('photo-detection-status').textContent=progress;
  });
  if(generation!==photoGeneration)return;
  detectedFaces=found;renderDetectedFaces();
  $('photo-detection-status').textContent=found.length
   ?found.length+' rosto(s) localizado(s). Escolha um aluno e toque no retângulo do rosto para registrar presença.'
   :'Nenhum rosto localizado nesta foto. Confira enquadramento/luz ou use “Marcar rosto na foto”.';
 }catch(error){
  if(generation!==photoGeneration)return;
  detectedFaces=[];renderDetectedFaces();
  const detail=String(error?.message||'Falha não identificada').slice(0,270);
  $('photo-detection-status').textContent='Não foi possível iniciar o detector. '+detail+' — Use marcação manual enquanto corrigimos. A foto não foi enviada ao servidor.';
  console.warn('Face detector unavailable:',detail);
 }finally{detectingFaces=false;button.disabled=false;}
});
function photoStatus(text,isError=false){
 const status=$('photo-status');
 status.textContent=text;
 status.dataset.kind=isError?'error':'info';
}
function stopCamera(){
 if(photoStream){for(const track of photoStream.getTracks())track.stop();photoStream=null;}
 const video=$('photo-video');video.pause();video.srcObject=null;video.hidden=true;
 $('photo-capture').disabled=true;
}
function discardPhoto(){
 resetPhotoTags();
 photoGeneration++;
 stopCamera();
 const img=$('photo-preview');img.onload=null;img.onerror=null;img.removeAttribute('src');img.hidden=true;
 $('photo-upload').value='';
 $('photo-discard').disabled=true;
 photoStatus('Foto descartada. Nenhuma imagem foi salva no D1.');
}
async function showPhoto(blob){
 resetPhotoTags();
 const generation=++photoGeneration;
 const img=$('photo-preview');
 img.hidden=true;
 img.removeAttribute('src');
 $('photo-discard').disabled=true;
 photoStatus('Preparando prévia da foto no celular...');
 try{
  // FileReader avoids blob URL invalidation when a mobile browser switches to the camera/gallery app.
  const dataUrl=await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));
   reader.readAsDataURL(blob);
  });
  if(generation!==photoGeneration)return;
  await new Promise((resolve,reject)=>{
   img.onload=resolve;
   img.onerror=()=>reject(new Error('O navegador não conseguiu abrir este formato de imagem.'));
   img.src=dataUrl;
  });
  if(generation!==photoGeneration)return;
  img.hidden=false;
  $('photo-tag-stage').hidden=false;
  $('photo-association').hidden=false;
  $('photo-detection').hidden=false;
  $('photo-recognition-panel').hidden=false;
  refreshPhotoStudents();
  $('photo-discard').disabled=false;
  stopCamera();
  photoStatus('Foto carregada para conferência manual. A imagem não foi enviada ao servidor.');
  runAutomaticRecognition().catch(e=>recognitionStatus('Falha ao preparar reconhecimento: '+e.message,true));
 }catch(error){
  if(generation!==photoGeneration)return;
  img.removeAttribute('src');img.hidden=true;
  photoStatus(error.message||'Não foi possível mostrar a foto. Experimente JPG ou PNG.',true);
 }
}
$('photo-open-camera').onclick=async()=>{
 if(!$('photo-panel').hidden&&currentSession){
  discardPhoto();
  if(!navigator.mediaDevices?.getUserMedia){
   return photoStatus('Este navegador não oferece câmera nesta conexão. Use “Escolher foto para teste”.',true);
  }
  try{
   photoStatus('Solicitando permissão de câmera ao navegador...');
   photoStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
   const video=$('photo-video');
   video.srcObject=photoStream;video.hidden=false;
   await video.play();
   $('photo-capture').disabled=false;
   photoStatus('Câmera ativa. Enquadre a turma e clique em “Fotografar”.');
  }catch(e){
   stopCamera();
   photoStatus('Não foi possível abrir a câmera. Confira a permissão do navegador ou escolha uma imagem de teste.',true);
  }
 }
};
$('photo-capture').onclick=()=>{
 const video=$('photo-video');
 if(!photoStream||!video.videoWidth||!video.videoHeight)return photoStatus('A câmera ainda não está pronta.',true);
 const canvas=document.createElement('canvas');
 const scale=Math.min(1,1600/video.videoWidth);
 canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
 canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
 const context=canvas.getContext('2d',{alpha:false});
 if(!context)return photoStatus('Não foi possível processar a fotografia.',true);
 context.drawImage(video,0,0,canvas.width,canvas.height);
 canvas.toBlob(blob=>{
  canvas.width=canvas.height=0;
  if(!blob)return photoStatus('Falha ao capturar a imagem.',true);
  showPhoto(blob);
 },'image/jpeg',0.85);
};
$('photo-upload').onchange=event=>{
 const file=event.target.files?.[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){
  event.target.value='';return photoStatus('Selecione JPEG, PNG ou WebP com até 10 MB.',true);
 }
 showPhoto(file);
};
$('photo-discard').onclick=discardPhoto;
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)stopCamera();
});
// Sair desta página libera a foto mantida somente em memória; não há armazenamento permanente.

const setOptions=(element,placeholder,first='')=>{
 const old=element.value;element.replaceChildren();element.add(new Option(placeholder,first));
 for(const c of classes)element.add(new Option(c.name+' · '+c.modality,c.id));
 if([...element.options].some(x=>x.value===old))element.value=old;
};
function render(){
 setOptions($('student-class'),'Selecione uma turma');
 setOptions($('attendance-class'),'Selecione uma turma');
 setOptions($('report-class'),'Todas as turmas');
 setOptions($('pdf-report-class'),'Todas as turmas');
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
 if(b.dataset.page!=='attendance')discardPhoto();
 message('');
 if(window.matchMedia('(max-width: 800px)').matches){
   window.scrollTo({top:0,behavior:'instant'});
 }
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
 discardPhoto();
 $('photo-panel').hidden=false;
 currentSession=result.session;
 refreshPhotoStudents();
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

const localDateBR=date=>date.split('-').reverse().join('/');
const statusLabels={present:'PRESENTE',absent:'FALTA INJUSTIFICADA',justified:'FALTA JUSTIFICADA',pending:'PENDENTE'};
const reportClassLabel=id=>classes.find(c=>c.id===id)?.name||'Todas as turmas';
let dailyReportText='',dailyReportKey='';
function dailySummary(data){
 const counts={present:0,absent:0,justified:0,pending:0};
 for(const entry of data.records){
  const status=Object.hasOwn(counts,entry.status)?entry.status:'pending';
  counts[status]++;
 }
 return counts;
}
function buildDailyText(data,classId){
 const counts=dailySummary(data);
 const lines=[
  '🥋 KIME KARATE SOCIAL',
  'CHAMADA DO DIA — '+localDateBR(data.date),
  'Turma: '+reportClassLabel(classId),
  ''
 ];
 if(!data.lessons.length){
  lines.push('Nenhuma aula registrada para esta data e turma.');
 } else {
  for(const lesson of data.lessons){
   lines.push('TURMA: '+lesson.className+' — '+lesson.modality);
   const rows=data.records.filter(x=>x.sessionId===lesson.id);
   if(!rows.length)lines.push('Nenhum aluno ativo nesta turma.');
   for(const student of rows){
    const label=statusLabels[student.status]||'PENDENTE';
    lines.push((student.status==='present'?'✅ ':student.status==='absent'?'❌ ':student.status==='justified'?'🟦 ':'⏳ ')+student.name+' — '+label);
   }
   lines.push('');
  }
 }
 lines.push('Resumo: '+counts.present+' presente(s), '+counts.absent+' falta(s) injustificada(s), '+
   counts.justified+' justificada(s), '+counts.pending+' pendente(s).');
 lines.push('Situações pendentes não são consideradas faltas.');
 lines.push('Relatório experimental. Confira antes de compartilhar.');
 return lines.join('\n');
}
function buildMonthlyText(data,classId){
 const lines=['KIME MARTIAL ARTS','RELATÓRIO MENSAL','Mês: '+data.month.split('-').reverse().join('/'),
  'Turma: '+reportClassLabel(classId),''];
 if(!data.items.length)lines.push('Nenhum aluno ativo encontrado para os filtros.');
 for(const s of data.items){
  lines.push(s.name+' ('+s.className+') — Aulas: '+s.lessons+' | Presenças: '+s.present+
   ' | Faltas injustificadas: '+s.absent+' | Justificadas: '+s.justified+' | Pendentes: '+s.pending);
 }
 lines.push('','Dados experimentais. Pendentes não equivalem a faltas.');
 return lines.join('\n');
}
function clearDailyReport(){
 dailyReportText='';dailyReportKey='';
 $('copy-report').disabled=true;$('share-report').disabled=true;
 $('report-output').textContent='Selecione “Consultar chamada do dia” para atualizar os dados do D1.';
}
$('report-day').addEventListener('change',clearDailyReport);
$('report-class').addEventListener('change',clearDailyReport);
$('generate-report').onclick=()=>guarded(async()=>{
 const day=$('report-day').value,classId=$('report-class').value;
 if(!day)return message('Selecione a data da aula.',true);
 $('copy-report').disabled=true;$('share-report').disabled=true;
 $('report-output').textContent='Consultando aula no D1...';
 const params=new URLSearchParams({date:day});if(classId)params.set('classId',classId);
 try{
  const data=await api('/reports/daily?'+params);
  dailyReportText=buildDailyText(data,classId);
  dailyReportKey=day+'|'+classId;
  $('report-output').textContent=dailyReportText;
  $('copy-report').disabled=!data.lessons.length;
  $('share-report').disabled=!data.lessons.length;
  message(data.lessons.length?'Chamada diária consultada no D1.':'Não há aula registrada nessa data para os filtros escolhidos.');
 }catch(e){
  clearDailyReport();$('report-output').textContent='Falha ao consultar a chamada.';
  throw e;
 }
});
async function ensureDailyFresh(){
 if(!dailyReportText || dailyReportKey!==$('report-day').value+'|'+$('report-class').value){
  throw new Error('Consulte a chamada da data selecionada antes de compartilhar.');
 }
 return dailyReportText;
}
$('copy-report').onclick=()=>guarded(async()=>{
 const text=await ensureDailyFresh();
 await navigator.clipboard.writeText(text);
 message('Texto da aula copiado. Escolha a conversa no WhatsApp e cole.');
});
$('share-report').onclick=()=>guarded(async()=>{
 const text=await ensureDailyFresh();
 if(navigator.share){
  try{await navigator.share({text});}
  catch(e){if(e.name!=='AbortError')throw e;}
 }else{
  window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');
 }
});
const pdfType=$('pdf-report-type'),pdfStatus=$('pdf-report-status');
pdfType.addEventListener('change',()=>{
 const monthly=pdfType.value==='monthly';
 $('pdf-day-field').hidden=monthly;
 $('pdf-month-field').hidden=!monthly;
 pdfStatus.textContent='';
});
$('print-report').onclick=async()=>{
 const button=$('print-report'),type=pdfType.value,classId=$('pdf-report-class').value;
 button.disabled=true;button.textContent='Preparando relatório...';
 pdfStatus.textContent='Consultando o banco D1 para preparar o documento.';
 try{
  let title='',metadata='',body='';
  if(type==='daily'){
   const day=$('pdf-report-day').value;
   if(!day)throw new Error('Selecione a data da aula.');
   const p=new URLSearchParams({date:day});if(classId)p.set('classId',classId);
   const data=await api('/reports/daily?'+p);
   if(!data.lessons.length)throw new Error('Nenhuma aula registrada nesta data e turma.');
   title='Relatório por aula';
   metadata='Data da aula: '+localDateBR(day)+' · Turma: '+reportClassLabel(classId);
   const summary=dailySummary(data);
   const columns=['Aluno','Situação','Motivo da justificativa'];
   const rows=data.lessons.flatMap(lesson=>{
    const studentsForLesson=data.records.filter(x=>x.sessionId===lesson.id);
    return studentsForLesson.map(student=>[
     (classId?'':lesson.className+' — ')+student.name,
     statusLabels[student.status]||'PENDENTE',
     student.status==='justified'?(student.reason||'Justificada'):'—'
    ]);
   });
   body=reportTable(columns,rows);
   body+='<p><strong>Resumo:</strong> '+summary.present+' presente(s), '+summary.absent+
     ' falta(s) injustificada(s), '+summary.justified+' falta(s) justificada(s), '+summary.pending+' pendente(s).</p>';
  }else{
   const month=$('report-month').value;
   if(!month)throw new Error('Selecione o mês de referência.');
   const p=new URLSearchParams({month});if(classId)p.set('classId',classId);
   const data=await api('/reports?'+p);
   title='Relatório mensal';
   metadata='Mês: '+month.split('-').reverse().join('/')+' · Turma: '+reportClassLabel(classId);
   body=reportTable(
    ['Aluno','Turma','Aulas','Presenças','Faltas','Justificadas','Pendentes'],
    data.items.map(s=>[s.name,s.className,s.lessons,s.present,s.absent,s.justified,s.pending])
   );
  }
  const print=$('print-report-document');
  print.innerHTML='<h1>KIME MARTIAL ARTS</h1><h2>'+escapeHTML(title)+'</h2><p>'+escapeHTML(metadata)+'</p>'+
    body+'<p class="print-note">Relatório experimental gerado a partir do Cloudflare D1. Registros pendentes não são faltas.</p>';
  pdfStatus.textContent='Relatório preparado. Na janela de impressão, selecione Salvar como PDF.';
  window.print();
 }catch(e){
  pdfStatus.textContent='Não foi possível gerar o relatório: '+(e.message||'erro desconhecido');
  message(pdfStatus.textContent,true);
 }finally{button.disabled=false;button.textContent='Gerar PDF / Imprimir';}
};
function reportTable(cols,rows){
 const head='<thead><tr>'+cols.map(col=>'<th>'+escapeHTML(col)+'</th>').join('')+'</tr></thead>';
 const body='<tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+escapeHTML(v)+'</td>').join('')+'</tr>').join('')+'</tbody>';
 return '<table class="print-table">'+head+body+'</table>'+(rows.length?'':'<p>Nenhum aluno encontrado.</p>');
}
guarded(load);
