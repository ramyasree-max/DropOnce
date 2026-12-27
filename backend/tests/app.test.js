const {test,before,after}=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),request=require('supertest');
const {createApp}=require('../server'),{openDb}=require('../database/db');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'drop-')),dir=path.join(tmp,'files');
let db,app,service;
before(()=>({app,service,db}=createApp({db:openDb(path.join(tmp,'t.db')),dir,limit:1000,production:false})));
after(()=>{db.close();fs.rmSync(tmp,{recursive:true,force:true});});
const OWNER='a'.repeat(32);
const make=(maxViews=1)=>request(app).post('/api/shares/message').set('x-owner-key',OWNER).send({message:'secret',expiresIn:60,maxViews});
const get=t=>request(app).post(`/api/shares/${t}/retrieve`);
const file=(buf,name)=>request(app).post('/api/shares/file').field('expiresIn','60').field('maxViews','1').attach('file',buf,name);

test('create, hash token, retrieve once, delete content',async()=>{
  const {body,status}=await make();assert.equal(status,201);
  assert(!JSON.stringify(db.prepare('SELECT * FROM shares').all()).includes(body.token));
  assert.equal((await get(body.token)).body.message,'secret');
  assert.equal((await get(body.token)).status,410);
  assert.equal(db.prepare('SELECT count(*) n FROM shares WHERE message_content IS NOT NULL').get().n,0);
});
test('simultaneous one-time access: one winner',async()=>{
  const {body}=await make();
  const r=await Promise.all(Array.from({length:8},()=>get(body.token)));
  assert.equal(r.filter(x=>x.status===200).length,1);
});
test('multiple-access limit',async()=>{
  const {body}=await make(3);
  for(const code of [200,200,200,410])assert.equal((await get(body.token)).status,code);
});
test('expiry and cleanup, idempotent',async()=>{
  const {body}=await make('unlimited');
  db.prepare("UPDATE shares SET expires_at=0 WHERE status='active'").run();
  assert.equal((await get(body.token)).status,410);
  service.cleanup();service.cleanup();
  assert.equal(db.prepare('SELECT count(*) n FROM shares WHERE message_content IS NOT NULL').get().n,0);
});
test('file upload, download once, file removed',async()=>{
  const {body,status}=await file(Buffer.from('hello'),'note.txt');assert.equal(status,201);
  const url=`/api/shares/${body.token}/download`;
  assert.equal((await request(app).head(url)).status,405);
  const d=await request(app).get(url);assert.equal(String(d.body),'hello');assert.match(d.headers['content-disposition'],/note\.txt/);
  assert.equal((await request(app).get(url)).status,410);
  await new Promise(r=>setTimeout(r,100));assert.deepEqual(fs.readdirSync(dir),[]);
});
test('invalid files, inputs and tokens are rejected',async()=>{
  assert.equal((await file(Buffer.from('MZ'),'a.exe')).status,400);
  assert.equal((await file(Buffer.from('not a png'),'a.png')).status,400);
  assert.equal((await file(Buffer.alloc(10*1024*1024+1,65),'big.txt')).status,413);
  assert.equal((await make(2)).status,400);
  assert.equal((await get('x'.repeat(43))).status,404);
});
test('QR code and history isolation',async()=>{
  const {body}=await make();
  assert.equal((await request(app).get(`/api/shares/${body.token}/qr`)).type,'image/png');
  const hist=k=>request(app).get('/api/local/shares').set('x-owner-key',k);
  assert((await hist(OWNER)).body.length>0);
  assert.deepEqual((await hist('b'.repeat(32))).body,[]);
});
test('rate limit',async()=>{
  const a=createApp({db,dir,limit:2}).app;
  for(const code of [200,200,429])assert.equal((await request(a).get('/api/health')).status,code);
});
