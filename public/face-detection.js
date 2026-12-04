// Detecção local de rostos (não reconhecimento de identidade).
// Carregamento explícito sob demanda: mostra qual etapa falhou sem enviar a imagem.
// Versão estável com dois fornecedores. Uma falha no CDN não bloqueia o teste.
const VERSION='0.10.21';
const PROVIDERS=[
 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+VERSION,
 'https://unpkg.com/@mediapipe/tasks-vision@'+VERSION
];
const MODEL_URL='https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
let detectorPromise=null;
function stepError(stage,error){
 const detail=String(error?.message||error||'Erro desconhecido').slice(0,240);
 return new Error(stage+': '+detail);
}
async function getDetector(onProgress=()=>{}){
 if(!detectorPromise){
  detectorPromise=(async()=>{
   if(typeof WebAssembly==='undefined')throw new Error('O navegador não oferece WebAssembly.');
   onProgress('Etapa 1/3: testando bibliotecas disponíveis...');
   let vision,baseUrl;
   const attempts=[];
   for(const provider of PROVIDERS){
    try{
     const moduleUrl=provider+'/vision_bundle.mjs';
     // Verificação explícita para distinguir HTTP, bloqueio de rede e falha de módulo.
     const probe=await fetch(moduleUrl,{mode:'cors',cache:'force-cache'});
     if(!probe.ok)throw new Error('HTTP '+probe.status);
     const mime=probe.headers.get('content-type')||'';
     if(!/javascript|ecmascript|text\/plain/.test(mime))throw new Error('MIME inesperado: '+mime);
     vision=await import(moduleUrl);
     if(!vision.FilesetResolver||!vision.FaceDetector)throw new Error('Biblioteca sem FaceDetector');
     baseUrl=provider;
     break;
    }catch(error){
     attempts.push(provider.includes('jsdelivr')?'jsDelivr: '+(error?.message||error):'unpkg: '+(error?.message||error));
    }
   }
   if(!vision)throw stepError('Biblioteca/CDN',new Error(attempts.join(' | ')));
   onProgress('Etapa 2/3: baixando modelo de detecção...');
   let model;
   try{
    const response=await fetch(MODEL_URL,{mode:'cors',cache:'force-cache'});
    if(!response.ok)throw new Error('HTTP '+response.status+' ao baixar modelo.');
    model=new Uint8Array(await response.arrayBuffer());
    if(model.byteLength<1000)throw new Error('Arquivo de modelo vazio ou inválido.');
   }catch(error){throw stepError('Modelo (Google)',error);}
   onProgress('Etapa 3/3: iniciando mecanismo de detecção no celular...');
   try{
    const files=await vision.FilesetResolver.forVisionTasks(baseUrl+'/wasm');
    return await vision.FaceDetector.createFromOptions(files,{
     baseOptions:{modelAssetBuffer:model,delegate:'CPU'},
     runningMode:'IMAGE',
     minDetectionConfidence:0.5
    });
   }catch(error){throw stepError('WebAssembly/inicialização',error);}
  })().catch(error=>{detectorPromise=null;throw error;});
 }
 return detectorPromise;
}
export async function detectFacesInImage(image,onProgress){
 if(!image?.naturalWidth||!image?.naturalHeight)throw new Error('Imagem ainda não carregada.');
 const detector=await getDetector(onProgress);
 let result;
 try{result=detector.detect(image);}
 catch(error){throw stepError('Análise da fotografia',error);}
 return (result.detections||[]).map(d=>d.boundingBox)
  .filter(b=>b&&b.width>0&&b.height>0)
  .map(b=>({
    x:Math.max(0,Math.min(1,b.originX/image.naturalWidth)),
    y:Math.max(0,Math.min(1,b.originY/image.naturalHeight)),
    w:Math.max(0,Math.min(1,b.width/image.naturalWidth)),
    h:Math.max(0,Math.min(1,b.height/image.naturalHeight))
  }));
}
