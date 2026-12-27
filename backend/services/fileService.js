const path=require('path');
const starts=(b,h)=>b.subarray(0,h.length/2).toString('hex')===h;
const zip=b=>starts(b,'504b0304')||starts(b,'504b0506');
const jpg=['image/jpeg',b=>starts(b,'ffd8ff')];
const TYPES={
 '.pdf':['application/pdf',b=>starts(b,'255044462d')],
 '.png':['image/png',b=>starts(b,'89504e470d0a1a0a')],
 '.jpg':jpg,'.jpeg':jpg,
 '.zip':['application/zip',zip],
 '.docx':['application/vnd.openxmlformats-officedocument.wordprocessingml.document',b=>zip(b)&&b.includes('word/')],
 '.txt':['text/plain',b=>{if(b.includes(0))return false;try{new TextDecoder('utf-8',{fatal:true}).decode(b);return true}catch{return false}}]
};
exports.inspect=f=>{
  const name=path.basename(Buffer.from(f.originalname,'latin1').toString('utf8').replace(/\\/g,'/')).replace(/[\x00-\x1f]/g,'').slice(-200);
  const t=TYPES[path.extname(name).toLowerCase()];
  return t&&f.size&&t[1](f.buffer)?{name,mime:t[0]}:null;
};
