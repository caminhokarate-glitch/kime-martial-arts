// KIME: detecção de localização de rostos, NÃO reconhecimento de identidade.
// Biblioteca e modelo carregados apenas ao clicar no botão, foto processada localmente.
// Uma conexão com os provedores de código/modelo será feita no primeiro uso.
const MEDIA_PIPE_VERSION='0.10.22';
const WASM_URL='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+MEDIA_PIPE_VERSION+'/wasm';
const MODULE_URL='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+MEDIA_PIPE_VERSION+'/vision_bundle.mjs';
const MODEL_URL='https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
let detectorPromise;
async function getDetector(){
 if(!detectorPromise){
  detectorPromise=(async()=>{
   const {FilesetResolver,FaceDetector}=await import(MODULE_URL);
   const files=await FilesetResolver.forVisionTasks(WASM_URL);
   return FaceDetector.createFromOptions(files,{
    baseOptions:{modelAssetPath:MODEL_URL,delegate:'CPU'},
    runningMode:'IMAGE',
    minDetectionConfidence:0.6
   });
  })().catch(e=>{detectorPromise=null;throw e;});
 }
 return detectorPromise;
}
export async function detectFacesInImage(image){
 if(!image?.naturalWidth||!image?.naturalHeight)throw new Error('Imagem não carregada.');
 const detector=await getDetector();
 const detections=detector.detect(image).detections||[];
 return detections.map(item=>item.boundingBox).filter(b=>b&&b.width>0&&b.height>0).map(box=>({
  x:Math.max(0,Math.min(1,box.originX/image.naturalWidth)),
  y:Math.max(0,Math.min(1,box.originY/image.naturalHeight)),
  w:Math.max(0,Math.min(1,box.width/image.naturalWidth)),
  h:Math.max(0,Math.min(1,box.height/image.naturalHeight))
 }));
}
