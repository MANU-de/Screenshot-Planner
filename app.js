'use strict';
const byId=id=>document.getElementById(id);
const plus=(date,n)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n,12);
const monday=date=>plus(date,-((date.getDay()+6)%7));
const key=date=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map((n,i)=>String(n).padStart(i?2:4,'0')).join('-');
const fmt=(date,opts)=>new Intl.DateTimeFormat('en-GB',opts).format(date);
const today=()=>plus(new Date(),0);
const periods=[['morning','Morning','<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>'],
['afternoon','Afternoon','<path d="M2 18h20M6 22h12M6 15a6 6 0 0 1 12 0M12 4v3M4 8l2 2m14-2-2 2"/>']];
let selected=today(), week=monday(selected), epoch=0, urls=[], viewUrl, active, db;
const allowed=new Set(['image/png','image/jpeg','image/webp','image/gif','image/avif','image/bmp']);
const status=message=>{byId('alert').textContent=message};
function openDb(){return new Promise((resolve,reject)=>{
  const req=indexedDB.open('screenshot-planner',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('pictures',{keyPath:'id'}).createIndex('day','day');
  req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result)};
  req.onerror=()=>reject(req.error); req.onblocked=()=>reject(new Error('Storage unavailable'));
})}
function tx(mode,act){return new Promise((resolve,reject)=>{
  if(!db){reject(new Error('Storage unavailable'));return}
  const t=db.transaction('pictures',mode), req=act(t.objectStore('pictures'));
  t.oncomplete=()=>resolve(req?.result);t.onabort=()=>reject(t.error??new Error('Save interrupted'));t.onerror=()=>reject(t.error);
})}
const create=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label)n.textContent=label;return n};
function nav(){
  const last=plus(week,6);const left=fmt(week,{day:'numeric',month:week.getMonth()===last.getMonth()&&week.getFullYear()===last.getFullYear()?undefined:'short',year:week.getFullYear()===last.getFullYear()?undefined:'numeric'});const right=fmt(last,{day:'numeric',month:'short',year:'numeric'});
  byId('week-range').textContent=left+' to '+right;
  const nodes=Array.from({length:7},(_,i)=>{
    const date=plus(week,i), b=create('button','day-button');b.type='button';
    b.setAttribute('aria-label',fmt(date,{dateStyle:'full'}));b.setAttribute('aria-pressed',String(key(date)===key(selected)));
    if(key(date)===key(today()))b.setAttribute('aria-current','date');
    b.append(create('span','',fmt(date,{weekday:'short'})),create('strong','',String(date.getDate())));
    b.onclick=()=>{selected=date;refresh();byId('days').children[i].focus()}; return b;
  });byId('days').replaceChildren(...nodes);
  byId('selected').textContent=fmt(selected,{weekday:'long',day:'numeric',month:'long'})+(key(selected)===key(today())?' · Today':'');
}
function preview(row){
  active=row;if(viewUrl)URL.revokeObjectURL(viewUrl);viewUrl=URL.createObjectURL(row.blob);
  byId('view-title').textContent=row.name;const pic=byId('full-image');pic.src=viewUrl;pic.alt=row.name;
  const link=byId('download');link.href=viewUrl;link.download=row.name;
  byId('viewer').showModal();
}
async function refresh(quiet=false){
  const turn=++epoch, day=key(selected);if(!quiet)status('');nav();byId('slots').replaceChildren();byId('counts').textContent='';
  urls.forEach(u=>URL.revokeObjectURL(u));urls=[];
  let records=[];
  try{records=await tx('readonly',s=>s.index('day').getAll(day));}catch{if(turn===epoch)status('Storage is unavailable. Try opening the planner in a regular browser tab.')}
  if(turn!==epoch)return;
  records.sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));
  byId('counts').textContent=records.length+' screenshot'+(records.length===1?'':'s');
  for(const [id,title,svg] of periods){
    const sec=create('section','slot '+id);sec.setAttribute('aria-labelledby',id+'-heading');
    const header=create('header','period'), icon=create('span','icon');icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">'+svg+'</svg>';
    const heading=create('h3','',title);heading.id=id+'-heading';header.append(icon,heading);sec.append(header);
    const rows=records.filter(r=>r.period===id);
    if(!rows.length)sec.append(create('div','empty','No screenshots yet'));
    else{
      const list=create('div','tiles');
      for(const row of rows){
        const b=create('button','tile');b.type='button';b.setAttribute('aria-label','Open '+row.name);
        const pic=create('img');pic.alt='';pic.loading='lazy';const u=URL.createObjectURL(row.blob);urls.push(u);pic.src=u;
        b.append(pic,create('span','',row.name));b.onclick=()=>preview(row);list.append(b);
      }sec.append(list)
    }
    const input=create('input');input.type='file';input.multiple=true;input.accept='image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp';input.hidden=true;
    const add=create('button','add','+ Add screenshots');add.type='button';add.setAttribute('aria-label','Add screenshots to '+title);add.disabled=!db;add.onclick=()=>input.click();
    input.onchange=async()=>{
      const files=Array.from(input.files??[]);input.value='';if(!files.length)return;
      const valid=files.filter(f=>allowed.has(f.type)&&f.size>0&&f.size<=20*1024*1024);
      if(!valid.length){status('Choose a supported image under 20 MB, such as a PNG or JPEG.');return}
      add.disabled=true;
      try{
        await tx('readwrite',s=>{for(const blob of valid)s.add({id:crypto.randomUUID(),day,period:id,blob,name:blob.name,created:Date.now()})});
        await refresh(true);status(valid.length+' saved to '+title+' on '+fmt(new Date(day+'T12:00:00'),{day:'numeric',month:'short'})+(valid.length<files.length?'. Unsupported or oversized files were skipped.':'.'));
      }catch{add.disabled=false;status('Couldn’t save the screenshots. Check available browser storage and try again.')}
    };sec.append(input,add);byId('slots').append(sec)
  }
}
function shift(n){week=plus(week,n*7);selected=plus(selected,n*7);refresh()}
byId('prev').onclick=()=>shift(-1);byId('next').onclick=()=>shift(1);byId('today').onclick=()=>{selected=today();week=monday(selected);refresh()};
byId('close').onclick=()=>byId('viewer').close();
byId('viewer').onclose=()=>{if(viewUrl)URL.revokeObjectURL(viewUrl);viewUrl=undefined;active=undefined;byId('full-image').removeAttribute('src');byId('download').removeAttribute('href')};
byId('remove').onclick=async()=>{if(!active||!confirm('Remove this screenshot from the planner?'))return;
  try{await tx('readwrite',s=>s.delete(active.id));byId('viewer').close();await refresh(true);status('Screenshot removed.')}catch{byId('viewer').close();status('Couldn’t remove the screenshot. Try again.')}
};
(async()=>{try{db=await openDb()}catch{}await refresh()})();
