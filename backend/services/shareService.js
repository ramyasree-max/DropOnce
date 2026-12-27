const crypto=require('crypto'),fs=require('fs'),path=require('path');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
module.exports=(db,dir)=>{
  fs.mkdirSync(dir,{recursive:true});
  const busy=new Map();
  const find=t=>db.prepare('SELECT * FROM shares WHERE token_hash=?').get(hash(t));
  const state=r=>r.status==='active'&&r.expires_at<=Date.now()?'expired':r.status;
  const log=(id,s)=>db.prepare('INSERT INTO share_access_logs(share_id,accessed_at,access_status) VALUES(?,?,?)').run(id,Date.now(),s);
  function create(data,ttl,max,owner){
    const token=crypto.randomBytes(32).toString('base64url'),now=Date.now();
    const row={message_content:null,stored_filename:null,original_filename:null,mime_type:null,file_size:null,...data,
      token_hash:hash(token),owner_hash:owner?hash(owner):null,created_at:now,expires_at:now+ttl*1000,max_views:max};
    const k=Object.keys(row);
    db.prepare(`INSERT INTO shares(${k}) VALUES(${k.map(x=>'@'+x)})`).run(row);
    return {token,row};
  }
  // One UPDATE statement, so two requests cannot both take the last access.
  function consume(token,type){
    const r=db.prepare(`UPDATE shares SET view_count=view_count+1,
      status=CASE WHEN max_views IS NOT NULL AND view_count+1>=max_views THEN 'consumed' ELSE 'active' END
      WHERE token_hash=? AND content_type=? AND status='active' AND expires_at>?
      AND (max_views IS NULL OR view_count<max_views) RETURNING *`).get(hash(token),type,Date.now());
    if(r)log(r.id,'granted');
    return r;
  }
  function cleanup(){
    db.prepare("UPDATE shares SET status='expired' WHERE status='active' AND expires_at<=?").run(Date.now());
    for(const r of db.prepare("SELECT id,stored_filename f FROM shares WHERE status!='active' AND (message_content IS NOT NULL OR stored_filename IS NOT NULL)").all()){
      if(busy.has(r.id))continue;
      try{if(r.f)fs.rmSync(path.join(dir,r.f),{force:true});}catch{continue;}
      db.prepare('UPDATE shares SET message_content=NULL,stored_filename=NULL WHERE id=?').run(r.id);
    }
  }
  const hold=id=>busy.set(id,(busy.get(id)||0)+1);
  const release=id=>{const n=busy.get(id)-1;n?busy.set(id,n):busy.delete(id);cleanup();};
  const history=owner=>db.prepare('SELECT * FROM shares WHERE owner_hash=? ORDER BY id DESC LIMIT 100').all(hash(owner));
  return {dir,create,consume,cleanup,find,state,hold,release,history};
};
