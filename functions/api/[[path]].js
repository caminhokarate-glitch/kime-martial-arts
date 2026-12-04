// Cloudflare Pages Functions API — disabled until D1 and Cloudflare Access are configured.
// Every endpoint fails closed if authentication configuration is absent.
// WARNING: do not publish or collect personal data before completing deployment/security review.
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const fail=(message,status=400)=>json({error:message},status);
const clean=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const validId=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/i.test(v);
const dateOk=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().startsWith(v);
const allowedStatus=new Set(["pending","present","absent","justified"]);
const base64url=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function verifiedIdentity(request,env){
 const team=clean(env.ACCESS_TEAM_DOMAIN,160).replace(/^https?:\/\//,"").replace(/\/$/,"");
 const aud=clean(env.ACCESS_AUD,160);
 if(!team.endsWith(".cloudflareaccess.com")||!aud)throw new Error("access-not-configured");
 const token=request.headers.get("CF-Access-Jwt-Assertion");
 if(!token)throw new Error("missing-token");
 const parts=token.split(".");
 if(parts.length!==3)throw new Error("bad-token");
 let header,payload;
 try{header=JSON.parse(new TextDecoder().decode(base64url(parts[0])));payload=JSON.parse(new TextDecoder().decode(base64url(parts[1])));}catch{throw new Error("bad-token");}
 if(header.alg!=="RS256"||typeof header.kid!=="string")throw new Error("invalid-algorithm");
 const issuer="https://"+team;
 const at=Math.floor(Date.now()/1000);
 if(payload.iss!==issuer||!Array.isArray(payload.aud)||!payload.aud.includes(aud)||typeof payload.exp!=="number"||payload.exp<=at||typeof payload.nbf==="number"&&payload.nbf>at+60)throw new Error("invalid-claims");
 if(typeof payload.email!=="string"||!payload.email.includes("@"))throw new Error("no-email");
 const certs=await fetch(issuer+"/cdn-cgi/access/certs",{cf:{cacheTtl:300,cacheEverything:true}});
 if(!certs.ok)throw new Error("keys-unavailable");
 const jwks=await certs.json();
 const jwk=Array.isArray(jwks.keys)?jwks.keys.find(k=>k.kid===header.kid&&k.kty==="RSA"):null;
 if(!jwk)throw new Error("key-not-found");
 const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 const sigOk=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,base64url(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
 if(!sigOk)throw new Error("invalid-signature");
 return payload.email.toLowerCase();
}
async function body(req){
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw new Error("JSON obrigatório");
 const size=Number(req.headers.get("content-length")||"0");
 if(size>16000)throw new Error("Corpo muito grande");
 const txt=await req.text();if(txt.length>16000)throw new Error("Corpo muito grande");
 try{return JSON.parse(txt);}catch{throw new Error("JSON inválido");}
}
export async function onRequest({request,env}){
 if(!env.DB||!env.ACCESS_TEAM_DOMAIN||!env.ACCESS_AUD||!env.ADMIN_EMAILS)return fail("API ainda não configurada.",503);
 const origin=new URL(request.url).origin;
 if(request.headers.get("origin")&&request.headers.get("origin")!==origin)return fail("Origem não autorizada.",403);
 if(!["GET","POST","PUT"].includes(request.method))return fail("Método não permitido.",405);
 let email;
 try{email=await verifiedIdentity(request,env);}catch{return fail("Acesso não autorizado.",401);}
 const admins=String(env.ADMIN_EMAILS).split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
 let role;
 if(admins.includes(email))role="admin";
 else{
  const user=await env.DB.prepare("SELECT role FROM users WHERE email = ?").bind(email).first();
  if(user&&["admin","professor"].includes(user.role))role=user.role;
 }
 if(!role)return fail("Usuário sem permissão.",403);
 const segments=new URL(request.url).pathname.replace(/^\/api\/?/,"").split("/").filter(Boolean);
 const route=segments.join("/");
 try{
  if(route==="me"&&request.method==="GET")return json({email,role});
  if(route==="classes"&&request.method==="GET"){
   const rows=await env.DB.prepare("SELECT id,name,modality,schedule,active FROM classes ORDER BY name").all();
   return json({items:rows.results});
  }
  if(route==="classes"&&request.method==="POST"){
   if(role!=="admin")return fail("Apenas administradores.",403);
   const b=await body(request),name=clean(b.name,80),modality=clean(b.modality,40),schedule=clean(b.schedule,100);
   if(!name||!modality)return fail("Nome e modalidade são obrigatórios.");
   // Defesa adicional contra envios repetidos; não substitui restrição UNIQUE atômica no banco.
   const existing=await env.DB.prepare("SELECT id FROM classes WHERE lower(trim(name))=lower(?) AND lower(trim(modality))=lower(?) AND lower(trim(coalesce(schedule,'')))=lower(?) LIMIT 1").bind(name,modality,schedule).first();
   if(existing)return fail("Essa turma já está cadastrada.",409);
   const id=crypto.randomUUID();
   await env.DB.prepare("INSERT INTO classes (id,name,modality,schedule) VALUES (?,?,?,?)").bind(id,name,modality,schedule).run();
   return json({id},201);
  }
  if(route==="students"&&request.method==="GET"){
   const rows=await env.DB.prepare("SELECT id,display_name AS name,class_id AS classId,active FROM students ORDER BY display_name").all();
   return json({items:rows.results});
  }
  if(route==="students"&&request.method==="POST"){
   if(role!=="admin")return fail("Apenas administradores.",403);
   const b=await body(request),name=clean(b.name,100),classId=clean(b.classId,50);
   if(!name||!validId(classId))return fail("Nome ou turma inválidos.");
   const klass=await env.DB.prepare("SELECT id FROM classes WHERE id=? AND active=1").bind(classId).first();
   if(!klass)return fail("Turma não encontrada.",404);
   const id=crypto.randomUUID();
   await env.DB.prepare("INSERT INTO students(id,display_name,class_id) VALUES (?,?,?)").bind(id,name,classId).run();
   return json({id},201);
  }
  if(route==="sessions"&&request.method==="GET"){
   const klass=clean(new URL(request.url).searchParams.get("classId"),50),date=clean(new URL(request.url).searchParams.get("date"),10);
   if(!validId(klass)||!dateOk(date))return fail("Turma ou data inválida.");
   const ses=await env.DB.prepare("SELECT id,class_id AS classId,lesson_date AS date FROM sessions WHERE class_id=? AND lesson_date=?").bind(klass,date).first();
   const records=ses?(await env.DB.prepare("SELECT student_id AS studentId,status,reason,updated_at AS updatedAt FROM attendance WHERE session_id=?").bind(ses.id).all()).results:[];
   return json({session:ses,records});
  }
  if(route==="sessions"&&request.method==="POST"){
   const b=await body(request),classId=clean(b.classId,50),date=clean(b.date,10);
   if(!validId(classId)||!dateOk(date))return fail("Turma ou data inválida.");
   const today=new Date().toISOString().slice(0,10);
   if(date>today)return fail("Não é permitido registrar aulas futuras.");
   const klass=await env.DB.prepare("SELECT id FROM classes WHERE id=? AND active=1").bind(classId).first();
   if(!klass)return fail("Turma não encontrada.",404);
   const sessionId=crypto.randomUUID();
   await env.DB.prepare("INSERT OR IGNORE INTO sessions(id,class_id,lesson_date,created_by) VALUES(?,?,?,(SELECT id FROM users WHERE email=? LIMIT 1))").bind(sessionId,classId,date,email).run();
   const ses=await env.DB.prepare("SELECT id,class_id AS classId,lesson_date AS date FROM sessions WHERE class_id=? AND lesson_date=?").bind(classId,date).first();
   return json({session:ses},201);
  }
  if(segments.length===3&&segments[0]==="sessions"&&segments[2]==="attendance"&&request.method==="PUT"){
   const sessionId=segments[1];
   if(!validId(sessionId))return fail("Sessão inválida.");
   const session=await env.DB.prepare("SELECT id,class_id AS classId FROM sessions WHERE id=?").bind(sessionId).first();
   if(!session)return fail("Aula não encontrada.",404);
   const b=await body(request),studentId=clean(b.studentId,50),status=clean(b.status,20),reason=clean(b.reason,200);
   if(!validId(studentId)||!allowedStatus.has(status))return fail("Aluno ou situação inválidos.");
   if(status==="justified"&&!reason)return fail("Informe justificativa.");
   const student=await env.DB.prepare("SELECT id FROM students WHERE id=? AND class_id=? AND active=1").bind(studentId,session.classId).first();
   if(!student)return fail("Aluno não pertence à turma.",403);
   const old=await env.DB.prepare("SELECT status,reason FROM attendance WHERE session_id=? AND student_id=?").bind(sessionId,studentId).first();
   const nextReason=status==="justified"?reason:null;
   if(old?.status===status&&(old?.reason??null)===nextReason)return json({updated:false});
   const changes=[
    env.DB.prepare("INSERT INTO attendance(session_id,student_id,status,reason,updated_by,updated_at) VALUES(?,?,?,?,(SELECT id FROM users WHERE email=? LIMIT 1),CURRENT_TIMESTAMP) ON CONFLICT(session_id,student_id) DO UPDATE SET status=excluded.status,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(sessionId,studentId,status,nextReason,email),
    env.DB.prepare("INSERT INTO attendance_audit(id,session_id,student_id,previous_status,next_status,reason,changed_by) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),sessionId,studentId,old?.status??"pending",status,nextReason,email)
   ];
   await env.DB.batch(changes);
   return json({updated:true});
  }
  if(route==="dashboard"&&request.method==="GET"){
   const p=new URL(request.url).searchParams;
   const today=clean(p.get("date"),10),m=clean(p.get("month"),7);
   if(!dateOk(today)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||!today.startsWith(m))return fail("Data ou mês inválido.");
   const daily=await env.DB.prepare(`SELECT
    SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS present,
    SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
    SUM(CASE WHEN a.status='justified' THEN 1 ELSE 0 END) AS justified
    FROM attendance a JOIN sessions se ON se.id=a.session_id
    WHERE se.lesson_date=?`).bind(today).first();
   const monthly=await env.DB.prepare(`SELECT s.id,s.display_name AS name,c.name AS className,
    SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
    SUM(CASE WHEN a.status='justified' THEN 1 ELSE 0 END) AS justified
    FROM students s JOIN classes c ON c.id=s.class_id
    JOIN attendance a ON a.student_id=s.id
    JOIN sessions se ON se.id=a.session_id
    WHERE s.active=1 AND se.lesson_date>=? AND se.lesson_date<?
    GROUP BY s.id HAVING SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END)>=3
    ORDER BY absent DESC,s.display_name`).bind(m+"-01",m+"-32").all();
   return json({date:today,month:m,today:{present:daily?.present??0,absent:daily?.absent??0,justified:daily?.justified??0},alerts:monthly.results});
  }
  if(route==="reports/daily"&&request.method==="GET"){
   const p=new URL(request.url).searchParams,day=clean(p.get("date"),10),classId=clean(p.get("classId"),50);
   if(!dateOk(day)||(classId&&!validId(classId)))return fail("Data ou turma inválida.");
   const lessons=await env.DB.prepare(`SELECT se.id,se.lesson_date AS date,c.id AS classId,c.name AS className,c.modality
     FROM sessions se JOIN classes c ON c.id=se.class_id
     WHERE se.lesson_date=? AND (?='' OR c.id=?)
     ORDER BY c.name,se.id`).bind(day,classId,classId).all();
   const roster=await env.DB.prepare(`SELECT se.id AS sessionId,s.id AS studentId,s.display_name AS name,
     COALESCE(a.status,'pending') AS status,
     CASE WHEN a.status='justified' THEN a.reason ELSE NULL END AS reason,
     a.updated_at AS updatedAt
     FROM sessions se
     JOIN students s ON s.class_id=se.class_id AND s.active=1
     LEFT JOIN attendance a ON a.session_id=se.id AND a.student_id=s.id
     WHERE se.lesson_date=? AND (?='' OR se.class_id=?)
     ORDER BY s.display_name,s.id`).bind(day,classId,classId).all();
   return json({date:day,lessons:lessons.results,records:roster.results});
  }
  if(route==="reports"&&request.method==="GET"){
   const p=new URL(request.url).searchParams;const m=clean(p.get("month"),7),c=clean(p.get("classId"),50);
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||c&&!validId(c))return fail("Filtros inválidos.");
   const safe=await env.DB.prepare(`SELECT s.id,s.display_name AS name,c.name AS className,
    COUNT(se.id) AS lessons,
    SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS present,
    SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
    SUM(CASE WHEN a.status='justified' THEN 1 ELSE 0 END) AS justified,
    SUM(CASE WHEN se.id IS NOT NULL AND (a.status IS NULL OR a.status='pending') THEN 1 ELSE 0 END) AS pending
    FROM students s JOIN classes c ON c.id=s.class_id
    LEFT JOIN sessions se ON se.class_id=s.class_id AND se.lesson_date>=? AND se.lesson_date<?
    LEFT JOIN attendance a ON a.session_id=se.id AND a.student_id=s.id
    WHERE s.active=1 AND (?='' OR s.class_id=?)
    GROUP BY s.id ORDER BY c.name,s.display_name`).bind(m+"-01",m+"-32",c,c).all();
   return json({month:m,items:safe.results});
  }
  return fail("Rota não encontrada.",404);
 }catch(e){
  if(e.message&&/JSON|Corpo|justificativa/.test(e.message))return fail(e.message);
  console.error("KIME API error",e.message);
  return fail("Erro interno da API.",500);
 }
}
