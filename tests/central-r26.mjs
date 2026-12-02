import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto, randomUUID } from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const source=await readFile(new URL('../server/worker.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
class D1 {
 constructor(){this.sqlite=new DatabaseSync(':memory:');this.failProjection=false}
 prepare(sql){const db=this;return new class {
  constructor(){this.args=[]}
  bind(...args){this.args=args;return this}
  execute(){if(db.failProjection&&sql.startsWith('WITH projection'))throw Error('Injected transactional failure');let st=db.sqlite.prepare(sql);if(/^\s*SELECT\b/i.test(sql))return{results:st.all(...this.args),meta:{changes:0}};let x=st.run(...this.args);return{results:[],meta:{changes:Number(x.changes)}}}
  async run(){return this.execute()}
  async all(){return this.execute()}
  async first(){return this.execute().results[0]??null}
 }()}
 async batch(statements){this.sqlite.exec('BEGIN IMMEDIATE');try{let r=statements.map(x=>x.execute());this.sqlite.exec('COMMIT');return r}catch(e){this.sqlite.exec('ROLLBACK');throw e}}
}
const db=new D1();
const key='TEST_ONLY_'+randomUUID().replaceAll('-','')+'_NOT_PRODUCTION';
const env={NEXO_DB:db,NEXO_ADMIN_KEY:key},origin='https://test-nexo.example',ctx={waitUntil(){}};
async function call(path,body,auth=key){const res=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,ctx);return{status:res.status,data:await res.json()}}
const op=()=> 'op-'+randomUUID();
const check=async(path,body,status=200,auth=key)=>{const r=await call(path,body,auth);assert.equal(r.status,status,JSON.stringify(r.data));return r.data};
const project=(name='Persona prueba')=>({id:'user-existing',name,department:'Mantenimiento',sector:'Taller',role:'Operario',active:true,apps:[{id:'app-one',name:'Programa de prueba',desc:'Ejemplo',color:'#123456',url:'https://example.com/personal',central:false}]});
const state={apps:[{id:'app-one',name:'Programa de prueba',desc:'Ejemplo',color:'#123456',url:'https://example.com/central',enabled:true}],users:[{id:'user-existing',name:'Persona prueba',departmentId:'dep-original',area:'Taller',role:'Operario',active:true,links:[{appId:'app-one',url:'https://example.com/personal',central:false}]},{id:'user-new',name:'Otra persona',departmentId:'dep-original',area:'Taller',role:'Operario',active:true,links:[]}],departments:[{id:'dep-original',name:'Mantenimiento',sectors:['Taller']}],settings:{menu:'https://example.com/menu'},history:[]};
const initial=(s=state,extra={})=>({revision:0,operation:op(),state:s,removed:[],migration:true,backupConfirmed:true,syncPublished:true,...extra});
const save=(revision,s,removed=[])=>({revision,operation:op(),state:s,removed,migration:false});
let health=await check('/api/health',undefined,200,'');assert.equal(health.centralRevision,26);
await check('/api/admin/central',undefined,401,'incorrect');
let blank=await check('/api/admin/central');assert.equal(blank.revision,0);
const nonce='test-only-nonce';const mac=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const token=Buffer.from(await crypto.subtle.sign('HMAC',mac,new TextEncoder().encode('nexo-mobile-v1:'+nonce))).toString('base64url');
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
db.sqlite.prepare('INSERT INTO nexo_containers(id,payload,active,nonce,token_hash,updated_at,last_seen) VALUES(?,?,?,?,?,?,?)').run('user-existing',JSON.stringify(project()),1,nonce,hash,'2026-01-01T00:00:00Z','2026-01-02T00:00:00Z');
await check('/api/admin/central',initial({...state,users:[]}),400);
await check('/api/admin/central',initial(state,{backupConfirmed:false}),400);
await check('/api/admin/central',initial({...state,users:[state.users[1]]}),409);
await check('/api/admin/central',initial({...state,apps:[...state.apps,{...state.apps[0],id:'app-duplicate'}]}),400);
assert.equal((await check('/api/admin/central')).revision,0);
let migration=initial();let r=await check('/api/admin/central',migration);assert.equal(r.revision,1);assert.deepEqual(r.state,state);assert.equal(r.publications.length,1);assert.equal(r.publications[0].published,true);
assert.equal((await check('/api/admin/central',migration)).revision,1);
await check('/api/admin/central',initial(),409);
let preserved=db.sqlite.prepare('SELECT nonce,token_hash,last_seen FROM nexo_containers WHERE id=?').get('user-existing');assert.equal(preserved.nonce,nonce);assert.equal(preserved.token_hash,hash);assert.equal(preserved.last_seen,'2026-01-02T00:00:00Z');
assert.equal((await check('/api/mobile',undefined,200,token)).container.apps[0].url,'https://example.com/personal');
assert.equal((await check('/api/admin/link',{id:'user-existing'})).token,token);
let edited=structuredClone(r.state);edited.users[0].name='Nombre actualizado';let edit=save(1,edited);r=await check('/api/admin/central',edit);assert.equal(r.revision,2);assert.equal((await check('/api/mobile',undefined,200,token)).container.name,'Nombre actualizado');
await check('/api/admin/central',save(1,state),409);
assert.equal((await check('/api/admin/central')).state.users[0].name,'Nombre actualizado');
await check('/api/admin/sync',{container:project()},409);
await check('/api/admin/publish',{container:project()},409);
let rollback=structuredClone(r.state);rollback.users[0].name='No persistir';db.failProjection=true;await check('/api/admin/central',save(2,rollback),500);db.failProjection=false;assert.equal((await check('/api/admin/central')).revision,2);assert.equal((await check('/api/mobile',undefined,200,token)).container.name,'Nombre actualizado');
let changed=structuredClone(r.state);changed.users[0].active=false;r=await check('/api/admin/central',save(2,changed));assert.equal(r.revision,3);await check('/api/mobile',undefined,403,token);
changed.users[0].active=true;r=await check('/api/admin/central',save(3,changed));assert.equal(r.revision,4);assert.equal((await check('/api/admin/link',{id:'user-existing'})).token,token);
let p=await check('/api/admin/publish',{id:'user-new',revision:4,operation:op()});assert.equal(p.snapshot.revision,5);assert.match(p.token,/^[A-Za-z0-9_-]{43}$/);assert.equal(p.snapshot.publications.filter(x=>x.published).length,2);
await check('/api/admin/revoke',{id:'user-new',revision:4,operation:op()},409);
await check('/api/admin/central',save(4,changed),409);
r=await check('/api/admin/revoke',{id:'user-new',revision:5,operation:op()});assert.equal(r.snapshot.revision,6);await check('/api/mobile',undefined,403,p.token);
await check('/api/admin/central',save(6,{...changed,users:[changed.users[1]]}),409);
r=await check('/api/admin/central',save(6,{...changed,users:[changed.users[1]]},['user-existing']));assert.equal(r.revision,7);await check('/api/mobile',undefined,403,token);
assert.equal(r.publications.filter(x=>x.published).length,0);
await check('/api/admin/central',save(7,{...r.state,users:[]}),400);
console.log('PASS: authenticated migration; empty/duplicate/missing guards; preserved IDs, token, personal URLs, last seen; idempotency; shared revision; projection rollback; disabled/reactivated token; publication and revocation CAS; obsolete client protection; explicit removal.');
// Exercise the actual Central draft functions in an isolated browser-like context.
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];new Function(js);
const core=js.slice(js.indexOf('function centralState()'),js.indexOf('function mobilePayload('));
const mem=new Map(),storage={get length(){return mem.size},key(i){return [...mem.keys()][i]},getItem(k){return mem.get(k)??null},setItem(k,v){mem.set(k,v)},removeItem(k){mem.delete(k)}};
const initialState=structuredClone(state);
function client(initialReady=true){
 let apps=initialState.apps,users=initialState.users,departments=initialState.departments,settings=initialState.settings,history=[],selectedUser=null;
 const K='K',U='U',D='D',S='S',H='H',MOB_TRACK='TRACK',originalLocal={},central={supported:true,ready:initialReady,revision:7,busy:false,error:'',draft:null,backupConfirmed:false,initialized:true};
 const mobileServer={endpoint:origin,key,connected:true,busy:false,status:new Map()};
 let api=async()=>{throw Error('network interrupted')};
 const read=(k,f)=>{let v=storage.getItem(k);return v===null?f:JSON.parse(v)},validList=()=>{},validateUsers=()=>{},validateOrg=()=>{},safeUrl=x=>x;
 const registry=()=>({ids:[],removed:[],pending:false}),persistRegistry=()=>{},toast=()=>{},render=()=>{},updateMobileState=()=>{},page='catalog',confirm=()=>true;
 const exported=new Function('ctx','localStorage','initialState', 'with(ctx){'+core+';return {centralState,stageCentral,centralPush,restoreDraft,localDrafts,centralEditable,clearDraft,saveDraft,centralPull};}')(Object.assign({K,U,D,S,H,MOB_TRACK,originalLocal,central,mobileServer,read,validList,validateUsers,validateOrg,safeUrl,registry,persistRegistry,toast,render,updateMobileState,page,confirm,mobileApi:(...a)=>api(...a)}, {get apps(){return apps},set apps(v){apps=v},get users(){return users},set users(v){users=v},get departments(){return departments},set departments(v){departments=v},get settings(){return settings},set settings(v){settings=v},get history(){return history},set history(v){history=v},get selectedUser(){return selectedUser},set selectedUser(v){selectedUser=v}}),storage,initialState);
 return {...exported,central,mobileServer,api(v){api=v}};
}
let x=client(false);assert.throws(()=>x.centralEditable(),/solo lectura/);
x=client();let pending=structuredClone(state);pending.users[0].name='Cambio local';assert.equal(x.stageCentral(pending,'Prueba'),true);await new Promise(r=>setTimeout(r,0));assert.equal(x.localDrafts().length,1);assert.equal(x.central.draft.state.users[0].name,'Cambio local');assert.throws(()=>x.centralEditable(),/solo lectura/);
let y=client(false);assert.equal(y.restoreDraft(),true);assert.equal(y.centralState().users[0].name,'Cambio local');
y.api(async()=>{throw Error('409 conflicto')});await y.centralPush();assert.equal(y.localDrafts().length,1);
y.api(async(path,d)=>({revision:8,state:d.state,publications:[]}));await y.centralPush();assert.equal(y.central.revision,8);assert.equal(y.localDrafts().length,0);assert.equal(y.centralState().users[0].name,'Cambio local');
let z=client();z.saveDraft({revision:7,operation:'op-test1',state,removed:[]});z.saveDraft({revision:7,operation:'op-test2',state,removed:[]});assert.equal(z.localDrafts().length,2);z.clearDraft();assert.equal(z.localDrafts().length,1);
console.log('PASS: Central read-only before load, durable drafts after network failure and reload, conflict retention, successful confirmation, isolated draft keys.');
