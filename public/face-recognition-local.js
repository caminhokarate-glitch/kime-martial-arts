// KIME — protótipo local de reconhecimento facial para testes com ADULTOS autorizados.
// Não use em crianças, adolescentes ou chamadas reais sem revisão LGPD, segurança e precisão.
// Os vetores biométricos são criptografados antes de ir ao armazenamento local do navegador.
// Não sincroniza entre dispositivos. O PIN/frase não é armazenado. Nunca carrega imagem para API.
const KEY='kime.face.test.local.v1';
const API_VERSION='1.7.15';
const ROOT='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@'+API_VERSION;
const MODEL_ROOT=ROOT+'/model';
let key=null,db=null,modelsPromise=null,scriptPromise=null;
const te=new TextEncoder(),td=new TextDecoder();
const b64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
const bytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
function stored(){try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch{return null;}}
async function derive(pass,salt){
 const raw=await crypto.subtle.importKey('raw',te.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function decrypt(record,secret){
 const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(record.iv)},secret,bytes(record.data));
 const data=JSON.parse(td.decode(result));
 if(data.version!==1||!Array.isArray(data.items))throw new Error('Formato de perfis inválido');
 return data;
}
async function save(){
 if(!key||!db)throw new Error('Identificação bloqueada');
 const existing=stored(),salt=existing?.salt||b64(random(16)),iv=random(12);
 const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,te.encode(JSON.stringify(db)));
 localStorage.setItem(KEY,JSON.stringify({version:1,salt,iv:b64(iv),data:b64(new Uint8Array(result))}));
}
export async function unlock(pass){
 if(!crypto?.subtle||!localStorage)throw new Error('Navegador não oferece criptografia local');
 if(pass.length<10)throw new Error('Use uma frase de acesso com pelo menos 10 caracteres');
 const existing=stored(),salt=existing?.salt||b64(random(16));
 const secret=await derive(pass,bytes(salt));
 let data={version:1,items:[]};
 if(existing){
  try{data=await decrypt(existing,secret);}
  catch{throw new Error('Frase incorreta ou dados locais corrompidos');}
 }else{
  const iv=random(12);
  const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},secret,te.encode(JSON.stringify(data)));
  localStorage.setItem(KEY,JSON.stringify({version:1,salt,iv:b64(iv),data:b64(new Uint8Array(result))}));
 }
 key=secret;db=data;
 return data.items.length;
}
export function isUnlocked(){return Boolean(key&&db);}
export function lock(){key=null;db=null;}
export function erase(){
 lock();localStorage.removeItem(KEY);
}
const PROVIDERS=[
 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@'+API_VERSION,
 'https://unpkg.com/@vladmandic/face-api@'+API_VERSION
];
let activeProvider=null;
function loadScript(){
 if(window.faceapi)return Promise.resolve({api:window.faceapi,provider:activeProvider||PROVIDERS[0]});
 if(!scriptPromise){
  scriptPromise=(async()=>{
   const errors=[];
   for(const provider of PROVIDERS){
    try{
     const moduleUrl=provider+'/dist/face-api.js';
     // Script é carregado apenas quando o usuário autoriza o protótipo.
     const api=await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.async=true;script.src=moduleUrl;
      script.onload=()=>window.faceapi?resolve(window.faceapi):reject(new Error('Biblioteca não inicializada'));
      script.onerror=()=>reject(new Error('Falha de rede/CDN'));
      document.head.append(script);
     });
     activeProvider=provider;
     return {api,provider};
    }catch(error){errors.push(provider.includes('jsdelivr')?'jsDelivr: '+error.message:'unpkg: '+error.message);}
   }
   throw new Error('Falha ao carregar modelo de reconhecimento. '+errors.join('; '));
  })().catch(error=>{scriptPromise=null;throw error;});
 }
 return scriptPromise;
}
async function models(onProgress=()=>{}){
 if(!modelsPromise)modelsPromise=(async()=>{
  onProgress('Carregando biblioteca de reconhecimento facial...');
  const {api,provider}=await loadScript();
  const names=[
    ['Detector',api.nets.tinyFaceDetector],
    ['Pontos do rosto',api.nets.faceLandmark68TinyNet],
    ['Comparação facial',api.nets.faceRecognitionNet]
  ];
  for(const [name,net] of names){
   onProgress('Carregando '+name.toLowerCase()+'...');
   try{await net.loadFromUri(provider+'/model');}
   catch(error){throw new Error('Falha em '+name+': '+String(error.message||error).slice(0,180));}
  }
  return api;
 })().catch(e=>{modelsPromise=null;throw e;});
 return modelsPromise;
}
const inBounds=(box,x,y)=>x>=box.x&&y>=box.y&&x<=box.x+box.width&&y<=box.y+box.height;
async function descriptors(image,progress){
 const api=await models(progress);
 const found=await api.detectAllFaces(
   image,new api.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:0.55})
  ).withFaceLandmarks(true).withFaceDescriptors();
 return found.map(entry=>({
  box:{x:entry.detection.box.x/image.naturalWidth,
       y:entry.detection.box.y/image.naturalHeight,
       width:entry.detection.box.width/image.naturalWidth,
       height:entry.detection.box.height/image.naturalHeight},
  vector:Array.from(entry.descriptor)
 }));
}
function distance(a,b){
 if(!a||!b||a.length!==128||b.length!==128)return Infinity;
 let n=0;
 for(let i=0;i<128;i++){const d=a[i]-b[i];n+=d*d;}
 return Math.sqrt(n);
}
export async function enroll(image,x,y,classId,studentId,progress){
 if(!isUnlocked())return {enrolled:false,reason:'Modo local não ativado'};
 const faces=await descriptors(image,progress);
 const face=faces.filter(f=>inBounds(f.box,x,y)).sort((a,b)=>
  (a.box.width*a.box.height)-(b.box.width*b.box.height))[0];
 if(!face)return {enrolled:false,reason:'Rosto não localizado no ponto marcado. Tente uma foto frontal e nítida.'};
 const existing=db.items.filter(i=>i.classId===classId&&i.studentId===studentId);
 // Máximo três exemplos por aluno; cadastro inicial não constitui autorização legal.
 if(existing.length>=3)db.items.splice(db.items.indexOf(existing[0]),1);
 db.items.push({classId,studentId,vector:face.vector});
 await save();
 return {enrolled:true,total:db.items.filter(i=>i.classId===classId&&i.studentId===studentId).length};
}
export async function recognize(image,classId,progress){
 if(!isUnlocked())return {accepted:[],uncertain:[],count:0};
 const known=db.items.filter(i=>i.classId===classId);
 if(!known.length)return {accepted:[],uncertain:[],count:0};
 const found=await descriptors(image,progress);
 const accepted=[],uncertain=[],claimed=new Set();
 for(const face of found){
  const distances=new Map();
  for(const item of known){
   const d=distance(face.vector,item.vector);
   distances.set(item.studentId,Math.min(d,distances.get(item.studentId)??Infinity));
  }
  const ordered=[...distances.entries()].sort((a,b)=>a[1]-b[1]);
  const [studentId,best]=ordered[0]||[];
  const second=ordered[1]?.[1]??Infinity;
  const candidate={studentId,box:face.box,distance:best};
  // Conservative initial threshold; must be calibrated with representative consented tests.
  if(studentId&&best<=0.38&&(second-best)>=0.10&&!claimed.has(studentId)){
   claimed.add(studentId);accepted.push(candidate);
  }else uncertain.push(candidate);
 }
 return {accepted,uncertain,count:found.length};
}
export function savedCount(){return db?.items.length||0;}
