// NEXO R9. Desplegar como Cloudflare Worker con NEXO_DB (D1) y NEXO_ADMIN_KEY (secreto aleatorio).
const ORIGIN='https://romanfreebiker.github.io', ROOT=ORIGIN+'/nexo/movil/', VERSION='NEXO-R9';
const UI_REV='22';
const ASSETS={'/':'installer-r22.html','/index.html':'installer-r22.html','/instalar.html':'installer-r22.html','/inicio.html':'launcher-r22.html','/manifest.webmanifest':'manifest-r22.webmanifest','/sw.js':'sw-r22.js','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png','/card.png':'card.png','/card-r22.jpg':'card-r15.jpg'};
const enc=new TextEncoder();
const die=(status,message)=>{throw Object.assign(Error(message),{status})};
const bearer=r=>(r.headers.get('Authorization')||'').match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1]||'';
const b64=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function equal(a,b){if(!a||!b)return false;let x=await hash(a),y=await hash(b),d=0;for(let i=0;i<x.length;i++)d|=x.charCodeAt(i)^y.charCodeAt(i);return d===0}
async function tokenFor(key,nonce){let k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('nexo-mobile-v1:'+nonce))))}
function cors(r){let o=r.headers.get('Origin');return o===ORIGIN||o===new URL(r.url).origin?{'Access-Control-Allow-Origin':o,'Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'}:{}}
function reply(r,x,status=200){return new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...cors(r)}})}
function str(v,max,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim())die(400,'Datos de contenedor inválidos');return v.trim()}
function id(v){let x=str(v,120,true);if(!/^[A-Za-z0-9_-]+$/.test(x))die(400,'Identificador inválido');return x}
function url(v){let s=str(v,4096,true),u;try{u=new URL(s)}catch{die(400,'Enlace inválido')}if(u.protocol!=='https:'||u.username||u.password)die(400,'Solo enlaces HTTPS sin credenciales');return u.href}
function clean(v){if(!v||typeof v.active!=='boolean'||!Array.isArray(v.apps)||v.apps.length>150)die(400,'Contenedor inválido');let seen=new Set(),apps=v.apps.map(a=>{let k=id(a.id);if(seen.has(k)||!/^#[0-9a-f]{6}$/i.test(a.color))die(400,'Aplicación inválida o duplicada');seen.add(k);return {id:k,name:str(a.name,60,true),desc:str(a.desc||'',160),color:a.color,url:url(a.url),central:a.central===true}});return {id:id(v.id),name:str(v.name,80,true),department:str(v.department||'',80),sector:str(v.sector||'',80),role:str(v.role||'',80),active:v.active,apps}}
async function jsonBody(r){if(r.method!=='POST')die(405,'Método no permitido');if(!(r.headers.get('Content-Type')||'').includes('application/json'))die(415,'Se requiere JSON');let s=await r.text();if(s.length>1000000)die(413,'Solicitud demasiado grande');try{return JSON.parse(s)}catch{die(400,'JSON inválido')}}
async function initialize(db){await db.prepare("CREATE TABLE IF NOT EXISTS nexo_containers (id TEXT PRIMARY KEY, payload TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, nonce TEXT, token_hash TEXT UNIQUE, updated_at TEXT NOT NULL, last_seen TEXT)").run()}
async function asset(r,p){
 const u=new URL(r.url),f=(p==='/'||p==='/index.html')&&u.searchParams.get('launch')==='nexo'?ASSETS['/inicio.html']:ASSETS[p];
 // Versioned filenames avoid stale HTML without compatibility-dependent fetch options.
 let a;try{a=await fetch(ROOT+f)}catch(e){console.error('NEXO asset fetch failed',f,String(e));return new Response('NEXO: no se pudo cargar el archivo '+f,{status:502,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}})}
 if(!a.ok){console.error('NEXO upstream status',f,a.status);return new Response('NEXO: archivo no disponible ('+a.status+')',{status:503,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}})}
 const type=f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.webmanifest')?'application/manifest+json':f.endsWith('.js')?'application/javascript; charset=utf-8':f.endsWith('.jpg')?'image/jpeg':'image/png';
 return new Response(r.method==='HEAD'?null:a.body,{headers:{'Content-Type':type,'Cache-Control':type.startsWith('image/')?'public, max-age=300':'no-store, max-age=0, must-revalidate','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",...(p==='/sw.js'?{'Service-Worker-Allowed':'/'}:{})}})
}
export default {async fetch(r,env,ctx){let p=new URL(r.url).pathname;try{
 if((r.method==='GET'||r.method==='HEAD')&&Object.hasOwn(ASSETS,p))return await asset(r,p);
 if(!p.startsWith('/api/'))die(404,'No encontrado');
 if(r.method==='OPTIONS')return Object.keys(cors(r)).length?new Response(null,{status:204,headers:cors(r)}):reply(r,{error:'Origen no autorizado'},403);
 let configured=!!env.NEXO_DB&&/^[A-Za-z0-9_-]{32,128}$/.test(env.NEXO_ADMIN_KEY||'');
 if(p==='/api/health'&&r.method==='GET')return reply(r,{service:VERSION,configured,uiRevision:22,installerSeparated:true});
 if(!configured)die(503,'Configura NEXO_DB y NEXO_ADMIN_KEY');
 let db=env.NEXO_DB,key=env.NEXO_ADMIN_KEY,now=new Date().toISOString();
 if((p==='/api/mobile'||p==='/api/mobile/verify')&&r.method==='GET'){
  let t=bearer(r);if(t.length!==43)die(401,'Acceso no disponible');
  await initialize(db);let h=await hash(t),row=await db.prepare('SELECT payload,updated_at,last_seen FROM nexo_containers WHERE token_hash=? AND active=1').bind(h).first();
  if(!row)die(403,'Acceso no disponible. Contacta con Central.');
  if(p==='/api/mobile/verify')return reply(r,{active:true});
  if(!row.last_seen||Date.now()-Date.parse(row.last_seen)>300000)ctx.waitUntil(db.prepare('UPDATE nexo_containers SET last_seen=? WHERE token_hash=? AND active=1').bind(now,h).run());
  return reply(r,{container:JSON.parse(row.payload),updatedAt:row.updated_at});
 }
 if(!p.startsWith('/api/admin/'))die(404,'No encontrado');
 if(!await equal(bearer(r),key))die(401,'Clave de Central incorrecta');
 await initialize(db);
 if(p==='/api/admin/status'&&r.method==='GET'){let q=await db.prepare('SELECT id,active,token_hash IS NOT NULL AS published,updated_at,last_seen FROM nexo_containers').all();return reply(r,{service:VERSION,containers:q.results.map(x=>({id:x.id,active:!!x.active,published:!!x.published,updatedAt:x.updated_at,lastSeen:x.last_seen}))})}
 let d=await jsonBody(r);
 if(p==='/api/admin/publish'){
  let c=clean(d.container);if(!c.active)die(409,'Activa el contenedor primero');
  let n=b64(crypto.getRandomValues(new Uint8Array(32))),t=await tokenFor(key,n),h=await hash(t);
  await db.prepare('INSERT INTO nexo_containers(id,payload,active,nonce,token_hash,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,active=excluded.active,nonce=COALESCE(nexo_containers.nonce,excluded.nonce),token_hash=COALESCE(nexo_containers.token_hash,excluded.token_hash),updated_at=excluded.updated_at').bind(c.id,JSON.stringify(c),1,n,h,now).run();
  let row=await db.prepare('SELECT nonce,token_hash FROM nexo_containers WHERE id=? AND active=1').bind(c.id).first();
  if(!row?.nonce)die(409,'Acceso retirado');let token=await tokenFor(key,row.nonce);if(await hash(token)!==row.token_hash)die(409,'Clave de Central cambiada. Retira y genera un acceso nuevo.');
  return reply(r,{id:c.id,token,updatedAt:now});
 }
 if(p==='/api/admin/sync'){let c=clean(d.container),q=await db.prepare('UPDATE nexo_containers SET payload=?,active=?,updated_at=? WHERE id=? AND token_hash IS NOT NULL').bind(JSON.stringify(c),c.active?1:0,now,c.id).run();return reply(r,{id:c.id,published:!!q.meta.changes,updatedAt:now})}
 if(p==='/api/admin/link'){let k=id(d.id),row=await db.prepare('SELECT nonce,token_hash,active FROM nexo_containers WHERE id=?').bind(k).first();if(!row?.nonce||!row.active)die(409,'Contenedor no publicado o desactivado');let t=await tokenFor(key,row.nonce);if(await hash(t)!==row.token_hash)die(409,'Clave de Central cambiada. Retira y genera un acceso nuevo.');return reply(r,{id:k,token:t})}
 if(p==='/api/admin/revoke'){let k=id(d.id);await db.prepare("UPDATE nexo_containers SET active=0,nonce=NULL,token_hash=NULL,payload='{}',last_seen=NULL,updated_at=? WHERE id=?").bind(now,k).run();return reply(r,{id:k,revoked:true})}
 die(404,'No encontrado');
 }catch(e){return reply(r,{error:e.status?e.message:'Error del servidor NEXO'},e.status||500)}
}};
