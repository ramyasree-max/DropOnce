require('dotenv').config();
const express=require('express'),helmet=require('helmet'),rateLimit=require('express-rate-limit'),multer=require('multer'),
 QRCode=require('qrcode'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {openDb}=require('./database/db'),shares=require('./services/shareService'),{inspect}=require('./services/fileService');
const TTL=[60,600,3600,86400],MAX={1:1,3:3,5:5,unlimited:null};

function createApp({db=openDb(),dir=path.join(__dirname,'../storage'),limit=100,
  base=process.env.BASE_URL||`http://localhost:${process.env.PORT||3000}`,production=process.env.NODE_ENV==='production'}={}){
  const app=express(),s=shares(db,dir);
  const fail=(res,code,error)=>res.status(code).json({error});
  const view=r=>({type:r.content_type,status:s.state(r),createdAt:r.created_at,expiresAt:r.expires_at,maxViews:r.max_views,
    viewCount:r.view_count,filename:r.original_filename,size:r.file_size});
  const gone=(res,token)=>{const r=s.find(token);
    return r?fail(res,410,s.state(r)==='consumed'?'This link has been used up.':'This link has expired.'):fail(res,404,'This link is not valid.');};
  const options=b=>TTL.includes(Number(b?.expiresIn))&&Object.hasOwn(MAX,String(b.maxViews))?[Number(b.expiresIn),MAX[b.maxViews]]:null;
  const created=(res,c)=>res.status(201).json({...view(c.row),view_count:0,viewCount:0,status:'active',token:c.token,url:`${base}/#s=${c.token}`});
  const owner=req=>/^[\w-]{20,100}$/.test(req.get('x-owner-key')||'')?req.get('x-owner-key'):null;

  app.use(helmet({contentSecurityPolicy:{directives:{upgradeInsecureRequests:null}},hsts:false}));
  app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next();},
    rateLimit({windowMs:60000,limit,standardHeaders:true,legacyHeaders:false,message:{error:'Too many requests. Wait a minute.'}}));
  app.use(express.json({limit:'100kb'}));
  app.get('/api/health',(req,res)=>res.json({ok:true}));
  app.post('/api/shares/message',(req,res)=>{
    const o=options(req.body),m=req.body?.message;
    if(!o||typeof m!=='string'||!m.trim()||m.length>20000)return fail(res,400,'Enter a message (up to 20,000 characters) and pick valid limits.');
    created(res,s.create({content_type:'message',message_content:m},...o,owner(req)));
  });
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:2}}).single('file');
  app.post('/api/shares/file',upload,(req,res)=>{
    const o=options(req.body),f=req.file&&inspect(req.file);
    if(!o||!f)return fail(res,400,'Choose a valid PDF, TXT, PNG, JPG, DOCX or ZIP file and valid limits.');
    const stored=crypto.randomUUID(),full=path.join(s.dir,stored);
    fs.writeFileSync(full,req.file.buffer,{flag:'wx',mode:0o600});
    try{created(res,s.create({content_type:'file',stored_filename:stored,original_filename:f.name,mime_type:f.mime,file_size:req.file.size},...o,owner(req)));}
    catch(e){fs.rmSync(full,{force:true});throw e;}
  });
  app.param('token',(req,res,next,t)=>/^[\w-]{43}$/.test(t)?next():fail(res,404,'This link is not valid.'));
  app.get('/api/shares/:token/info',(req,res)=>{
    const r=s.find(req.params.token);
    r&&s.state(r)==='active'?res.json(view(r)):gone(res,req.params.token);
  });
  app.post('/api/shares/:token/retrieve',(req,res)=>{
    const r=s.consume(req.params.token,'message');
    if(!r)return gone(res,req.params.token);
    res.json({...view(r),message:r.message_content});
    s.cleanup();
  });
  app.get('/api/shares/:token/download',(req,res)=>{
    if(req.method!=='GET')return fail(res,405,'Use GET.');
    const r=s.consume(req.params.token,'file');
    if(!r)return gone(res,req.params.token);
    s.hold(r.id);
    res.download(path.join(s.dir,r.stored_filename),r.original_filename,{acceptRanges:false,dotfiles:'allow'},e=>{
      s.release(r.id);
      if(e&&!res.headersSent)fail(res,500,'The file could not be sent.');
    });
  });
  app.get('/api/shares/:token/qr',async(req,res,next)=>{
    const r=s.find(req.params.token);
    if(!r||s.state(r)!=='active')return gone(res,req.params.token);
    try{res.type('png').send(await QRCode.toBuffer(`${base}/#s=${req.params.token}`,{width:480,margin:2}));}catch(e){next(e);}
  });
  app.get('/api/local/shares',(req,res)=>{
    const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    if(production||!local)return fail(res,403,'History is only available on this computer in development.');
    res.json(owner(req)?s.history(owner(req)).map(view):[]);
  });
  app.use('/api',(req,res)=>fail(res,404,'Not found.'));
  app.use(express.static(path.join(__dirname,'../frontend')));
  app.use((e,req,res,next)=>{
    if(e.code==='LIMIT_FILE_SIZE')return fail(res,413,'The file is over 10 MB.');
    const code=e.status||(e.name==='MulterError'?400:500);
    fail(res,code,code<500?'The request could not be read.':'Something went wrong.');
  });
  return {app,service:s,db};
}
module.exports={createApp};
if(require.main===module){
  const {app,service}=createApp();
  service.cleanup();setInterval(service.cleanup,30000);
  const port=process.env.PORT||3000;
  app.listen(port, '0.0.0.0', () => {
  console.log(`DropOnce running on port ${port}`);
});
