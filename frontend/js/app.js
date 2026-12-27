const view=document.getElementById('view'),toast=document.getElementById('toast');let timer,toastTimer;
let key=localStorage.getItem('owner');if(!key){key=crypto.randomUUID();localStorage.setItem('owner',key);}
// All user-supplied text goes through textContent, never innerHTML.
const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};
const say=t=>{toast.textContent=t;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.textContent='',4000);};
async function api(url,opts={}){
  const r=await fetch('/api'+url,{...opts,headers:{'x-owner-key':key,...opts.headers}}),d=await r.json();
  if(!r.ok)throw Error(d.error);return d;
}
const card=(...k)=>el('div',{className:'card'},...k);
const limit=d=>d.maxViews?`${d.viewCount} of ${d.maxViews} accesses used`:`${d.viewCount} accesses, unlimited until expiry`;
function countdown(ms){
  const n=el('p',{className:'dim'});
  const tick=()=>{const s=Math.max(0,Math.ceil((ms-Date.now())/1000));n.textContent=s?`Expires in ${Math.floor(s/3600)}h ${Math.floor(s/60)%60}m ${s%60}s`:'Expired';};
  tick();timer=setInterval(tick,1000);return n;
}
function home(){
  view.append(el('h1',{textContent:'Share privately. Disappear automatically.'}),
    el('p',{textContent:'Send a message or file with a link that stops working after a time or access limit you choose.'}),
    el('div',{className:'row'},el('a',{className:'btn',href:'#create',textContent:'Create a temporary share'}),
      el('a',{className:'btn alt',href:'#create',textContent:'Create message'}),el('a',{className:'btn alt',href:'#file',textContent:'Share file'})),
    card(el('h2',{textContent:'How it works'}),el('ol',{},...['Write a message or add a file.','Pick when it expires and how often it can be opened.','Send the link or QR code.'].map(t=>el('li',{textContent:t})))),
    card(el('h2',{textContent:'How your share is protected'}),el('p',{textContent:'Links use random 256-bit tokens, and only their hashes are stored. The server enforces every limit and deletes used or expired content. Content is not end-to-end encrypted.'})));
}
function create(isFile){
  const msg=el('textarea',{rows:6,maxLength:20000,placeholder:'Your message'});
  const input=el('input',{type:'file',accept:'.pdf,.txt,.png,.jpg,.jpeg,.docx,.zip'});
  const drop=el('label',{id:'drop'},'Drop a file here or choose one (10 MB maximum)',input);
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');input.files=e.dataTransfer.files;};
  const pick=(list)=>el('select',{},...list.map(([v,t])=>el('option',{value:v,textContent:t})));
  const ttl=pick([[600,'10 minutes'],[60,'1 minute'],[3600,'1 hour'],[86400,'24 hours']]);
  const max=pick([[1,'Once'],[3,'3 times'],[5,'5 times'],['unlimited','Unlimited until expiry']]);
  const btn=el('button',{className:'btn',textContent:'Generate share'});
  const form=el('form',{className:'card'},isFile?drop:el('label',{},'Message',msg),el('label',{},'Expires after',ttl),el('label',{},'Can be opened',max),btn);
  form.onsubmit=async e=>{
    e.preventDefault();
    let body,headers={};
    if(isFile){
      const f=input.files[0];if(!f||f.size>10485760)return say('Choose a file of 10 MB or less.');
      body=new FormData();body.append('expiresIn',ttl.value);body.append('maxViews',max.value);body.append('file',f);
    }else{
      if(!msg.value.trim())return say('Enter a message first.');
      body=JSON.stringify({message:msg.value,expiresIn:ttl.value,maxViews:max.value});headers={'content-type':'application/json'};
    }
    btn.disabled=true;btn.textContent='Generating…';
    try{created(await api(`/shares/${isFile?'file':'message'}`,{method:'POST',body,headers}));}
    catch(x){say(x.message);btn.disabled=false;btn.textContent='Generate share';}
  };
  view.append(el('div',{className:'row'},el('a',{href:'#create',textContent:'Message'}),el('a',{href:'#file',textContent:'File'})),form);
}
function created(d){
  const qr=`/api/shares/${d.token}/qr`;
  view.replaceChildren(card(el('h2',{textContent:'Share created'}),el('input',{readOnly:true,value:d.url}),
    el('button',{className:'btn',textContent:'Copy link',onclick:()=>navigator.clipboard.writeText(d.url).then(()=>say('Link copied'),()=>say('Copy failed. Select the link and copy it.'))}),
    el('p',{textContent:`Type: ${d.type}. Status: ${d.status}. Access limit: ${d.maxViews||'unlimited'}. The link stops working at that limit or at expiry.`}),
    countdown(d.expiresAt),el('img',{className:'qr',src:qr,alt:'QR code for the share link'}),el('br'),el('a',{href:qr,download:'droponce-qr.png',textContent:'Download QR code'})));
}
async function recipient(token){
  try{
    const d=await api(`/shares/${token}/info`),box=card(el('h2',{textContent:d.type==='file'?'A file was shared with you':'A message was shared with you'}),countdown(d.expiresAt),el('p',{textContent:limit(d)}));
    const btn=el('button',{className:'btn',textContent:d.type==='file'?'Download file':'View message'});
    btn.onclick=async()=>{
      btn.disabled=true;
      try{
        if(d.type==='file'){location.assign(`/api/shares/${token}/download`);say('Download requested. This counts as one access.');}
        else{const m=await api(`/shares/${token}/retrieve`,{method:'POST'});btn.replaceWith(el('pre',{textContent:m.message}),el('p',{textContent:limit(m)}));}
      }catch(x){say(x.message);}
    };
    if(d.filename)box.append(el('p',{textContent:d.filename}));
    box.append(btn);view.append(box);
  }catch(x){view.append(card(el('h2',{textContent:x.message}),el('a',{href:'#create',textContent:'Create a new share'})));}
}
async function history(){
  view.append(el('h2',{textContent:'Shares created in this browser'}));
  try{
    const list=await api('/local/shares');
    if(!list.length)view.append(card('No shares yet. ',el('a',{href:'#create',textContent:'Create one'})));
    for(const d of list)view.append(card(el('b',{textContent:`${d.type}: ${d.status}`}),el('div',{textContent:limit(d)}),
      el('div',{className:'dim',textContent:`Created ${new Date(d.createdAt).toLocaleString()}. Expires ${new Date(d.expiresAt).toLocaleString()}.`})));
  }catch(x){say(x.message);}
}
function route(){
  clearInterval(timer);view.replaceChildren();const h=location.hash.slice(1);
  if(h.startsWith('s='))recipient(encodeURIComponent(h.slice(2)));
  else if(h==='create'||h==='file')create(h==='file');
  else if(h==='history')history();else home();
}
onhashchange=route;route();
