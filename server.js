'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||8787, KEY=process.env.SIGN_SPEAK_API_KEY||'';
const API=(process.env.SIGN_SPEAK_API_BASE||'https://api.sign-speak.com/v1').replace(/\/$/,'');
const MODEL=process.env.IRIS_MODEL||'iris.5.glance';
const SAMPLE_URL=process.env.SAMPLE_VIDEO_URL||'https://www.sign-speak.com/landing/signcaption-demo.mp4';
const PUB=__dirname; // flat layout: static files sit next to server.js for easy GitHub/Render deploy
const DENY=new Set(['/server.js','/package.json','/render.yaml','/README.md','/.gitignore']);
const hits=new Map(), log=[];
function send(res,code,obj){const b=Buffer.from(JSON.stringify(obj));res.writeHead(code,{'Content-Type':'application/json','Content-Length':b.length,'Cache-Control':'no-store'});res.end(b)}
function rate(req){const ip=req.socket.remoteAddress||'x',now=Date.now(),a=(hits.get(ip)||[]).filter(t=>now-t<60000);a.push(now);hits.set(ip,a);return a.length<=20}
function body(req,limit=40*1024*1024){return new Promise((resolve,reject)=>{let n=0;const c=[];req.on('data',d=>{n+=d.length;if(n>limit){reject(Object.assign(new Error('File terlalu besar (maks 40 MB).'),{status:413}));req.destroy()}else c.push(d)});req.on('end',()=>resolve(Buffer.concat(c)));req.on('error',reject)})}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function pickText(j){if(!j||typeof j!=='object')return '';
 const direct=j.text||j.transcript||j.translation||j.output_text||j.result?.text||j.data?.text||j.output?.text;
 if(typeof direct==='string'&&direct.trim())return direct.trim();
 const segs=j.segments||j.captions||j.result?.segments||j.data?.segments||j.output?.segments;
 if(Array.isArray(segs))return segs.map(s=>s.text||s.transcript||s.prediction||'').filter(Boolean).join(' ').trim();
 if(Array.isArray(j.prediction))return j.prediction.map(s=>s.prediction||s.text||'').filter(Boolean).join(' ').trim();
 return ''}
function pickVideo(j){if(!j||typeof j!=='object')return '';
 const c=[j.video_url,j.url,j.output_url,j.result?.video_url,j.result?.url,j.data?.video_url,j.data?.url,j.output?.video_url,j.output?.url,
  Array.isArray(j.output)?j.output[0]?.url:null,Array.isArray(j.data)?j.data[0]?.url:null];
 return c.find(x=>typeof x==='string'&&/^https?:\/\//.test(x))||''}
function jobId(j){return j&&(j.id||j.job_id||j.request_id||j.batch_id||j.data?.id)||''}
function done(j){const s=String(j&&(j.status||j.state)||'').toLowerCase();return ['completed','complete','succeeded','success','done','finished'].includes(s)||!!pickText(j)||!!pickVideo(j)}
async function api(pathname,opts={}){const extra=(opts.method==='POST')?{'Idempotency-Key':crypto.randomUUID()}:{};const r=await fetch(API+pathname,{...opts,headers:{Authorization:'Bearer '+KEY,...extra,...(opts.headers||{})}});
 const ct=r.headers.get('content-type')||'';let data;
 if(ct.includes('application/json'))data=await r.json().catch(()=>({}));
 else{const t=await r.text().catch(()=> '');try{data=JSON.parse(t)}catch{data={raw:t.slice(0,500)}}}
 return{status:r.status,data,requestId:r.headers.get('x-request-id')||jobId(data)}}
async function poll(kind,id){ // kind: translations|generations
 for(let i=0;i<45;i++){await sleep(i<5?2000:4000);
  const r=await api(`/sign/${kind}/${encodeURIComponent(id)}`);
  if(r.status>=400)throw Object.assign(new Error('Polling gagal: '+JSON.stringify(r.data).slice(0,300)),{status:502});
  if(done(r.data))return r;
  const s=String(r.data.status||r.data.state||'').toLowerCase();
  if(['failed','error','cancelled','canceled'].includes(s))throw Object.assign(new Error('Job API gagal: '+JSON.stringify(r.data).slice(0,300)),{status:502});
 }
 throw Object.assign(new Error('API masih memproses. Coba lagi / cek request_id di log.'),{status:504})}
function record(kind,id,ms,ok){log.unshift({kind,request_id:id||null,ms,ok,at:new Date().toISOString()});log.splice(20)}
async function recognizeVideo(video,mime,name){
 if(video.length>25*1024*1024)throw Object.assign(new Error('Video maks 25 MB untuk inline data. Potong klipnya jadi 3-15 detik.'),{status:413});
 const t0=Date.now();
 const r0=await api('/sign/translations',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({model:MODEL,input:{data:video.toString('base64'),content_type:mime||'video/webm'}})});
 let r=r0;
 if(r.status>=400){record('recognize',r.requestId,Date.now()-t0,false);
  throw Object.assign(new Error('Sign-Speak menolak request'),{status:502,detail:r.data,request_id:r.requestId})}
 if(!done(r.data)&&jobId(r.data))r=await poll('translations',jobId(r.data));
 const text=pickText(r.data);record('recognize',jobId(r.data)||r.requestId,Date.now()-t0,!!text);
 return{text,segments:r.data.segments||null,request_id:jobId(r.data)||r.requestId,model:MODEL,ms:Date.now()-t0,raw_status:r.data.status||null,usage:r.data.usage||null};
}
async function recognize(req,res){
 const buf=await body(req);let j;try{j=JSON.parse(buf)}catch{return send(res,400,{error:'JSON tidak valid'})}
 if(!j.data)return send(res,400,{error:'Video kosong'});
 const video=Buffer.from(String(j.data).replace(/^data:[^,]+,/ ,''),'base64');
 if(video.length<1000)return send(res,400,{error:'Video terlalu pendek/kosong'});
 if(!KEY)return send(res,503,{error:'SIGN_SPEAK_API_KEY belum dipasang di server. Papan frasa tetap bisa dipakai.',code:'no_key'});
 send(res,200,await recognizeVideo(video,j.mime,j.name));
}
async function sampleRecognize(req,res){
 await body(req,1024*1024).catch(()=>{});
 if(!KEY)return send(res,503,{error:'SIGN_SPEAK_API_KEY belum dipasang di server. Papan frasa tetap bisa dipakai.',code:'no_key'});
 // Preferred: let Sign-Speak fetch the sample clip by URL (documented input.url shape)
 const t0=Date.now();
 let r=await api('/sign/translations',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({model:MODEL,input:{url:SAMPLE_URL}})});
 if(r.status===400||r.status===422){ // fall back to downloading + uploading the clip
   const dl=await fetch(SAMPLE_URL);if(!dl.ok)throw new Error('Klip contoh tidak bisa diambil: HTTP '+dl.status);
   const video=Buffer.from(await dl.arrayBuffer());
   if(video.length>40*1024*1024)throw new Error('Klip contoh terlalu besar');
   return send(res,200,{...(await recognizeVideo(video,dl.headers.get('content-type')||'video/mp4','sample.mp4')),sample:true});
 }
 if(r.status>=400){record('recognize',r.requestId,Date.now()-t0,false);
  return send(res,502,{error:'Sign-Speak menolak request',detail:r.data,request_id:r.requestId})}
 if(!done(r.data)&&jobId(r.data))r=await poll('translations',jobId(r.data));
 const text=pickText(r.data);record('recognize',jobId(r.data)||r.requestId,Date.now()-t0,!!text);
 send(res,200,{text,segments:r.data.segments||null,request_id:jobId(r.data)||r.requestId,model:MODEL,ms:Date.now()-t0,raw_status:r.data.status||null,usage:r.data.usage||null,sample:true});
}
async function produce(req,res){
 const buf=await body(req,1024*1024);let j;try{j=JSON.parse(buf)}catch{return send(res,400,{error:'JSON tidak valid'})}
 const text=String(j.text||'').trim().slice(0,500);
 if(!text)return send(res,400,{error:'Teks kosong'});
 if(!KEY)return send(res,503,{error:'SIGN_SPEAK_API_KEY belum dipasang di server. Teks besar + suara tetap jalan.',code:'no_key'});
 const variants=[{model:process.env.AVATAR_MODEL||'avatar.1',input:text}];
 const t0=Date.now();let r;
 for(const v of variants){r=await api('/sign/generations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
   if(r.status<400)break; if(r.status!==400&&r.status!==422)break;}
 if(r.status>=400){record('produce',r.requestId,Date.now()-t0,false);return send(res,502,{error:'Sign-Speak menolak request avatar',detail:r.data,request_id:r.requestId})}
 if(!done(r.data)&&jobId(r.data))r=await poll('generations',jobId(r.data));
 const url=pickVideo(r.data);record('produce',jobId(r.data)||r.requestId,Date.now()-t0,!!url);
 send(res,200,{video_url:url,request_id:jobId(r.data)||r.requestId,ms:Date.now()-t0,raw_status:r.data.status||null,usage:r.data.usage||null});
}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://x');
  if(u.pathname.startsWith('/api/')&&!rate(req))return send(res,429,{error:'Terlalu banyak request, tunggu sebentar.'});
  if(u.pathname==='/api/health')return send(res,200,{ok:true,api_key_configured:!!KEY,model:MODEL,api_base:API});
  if(u.pathname==='/api/log')return send(res,200,{log});
  if(u.pathname==='/api/recognize'&&req.method==='POST')return await recognize(req,res);
  if(u.pathname==='/api/sample-recognize'&&req.method==='POST')return await sampleRecognize(req,res);
  if(u.pathname==='/api/produce'&&req.method==='POST')return await produce(req,res);
  let p=u.pathname==='/'?'/index.html':u.pathname;
  if(DENY.has(p)||p.startsWith('/test/')){res.writeHead(404);return res.end('Not found')}
  const file=path.join(PUB,path.normalize(p));
  if(!file.startsWith(PUB)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);return res.end('Not found')}
  res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
  fs.createReadStream(file).pipe(res);
 }catch(e){send(res,e.status||500,{error:e.message||'Server error',detail:e.detail||undefined,request_id:e.request_id||undefined})}
});
if(require.main===module)server.listen(PORT,()=>console.log(`CounterBridge http://localhost:${PORT} key=${KEY?'set':'MISSING'} model=${MODEL}`));
module.exports={server,pickText,pickVideo,jobId,done};
