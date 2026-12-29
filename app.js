const $=id=>document.getElementById(id);
const BOARDS={
 Warung:[["Hello, welcome! What would you like?","Halo, selamat datang! Mau pesan apa?"],["Please wait a moment.","Mohon tunggu sebentar."],["We are sold out today.","Hari ini sudah habis."],["Would you like it spicy or not spicy?","Mau pedas atau tidak pedas?"],["Please pay at the counter.","Silakan bayar di kasir."],["Thank you, please come again!","Terima kasih, silakan datang lagi!"]],
 Klinik:[["Hello, how can I help you?","Halo, ada yang bisa saya bantu?"],["Where does it hurt?","Bagian mana yang sakit?"],["Please take this medicine twice a day after meals.","Minum obat ini dua kali sehari sesudah makan."],["The doctor will see you soon.","Dokter akan memeriksa Anda sebentar lagi."],["Please wait for your queue number.","Mohon tunggu nomor antrean Anda."],["Get well soon.","Semoga lekas sembuh."]],
 Sekolah:[["Good morning! Please come in.","Selamat pagi! Silakan masuk."],["Please open your book to page ten.","Buka buku halaman sepuluh."],["Do you understand? Please ask if not.","Sudah paham? Silakan bertanya kalau belum."],["Great job, well done!","Kerja bagus, hebat!"],["Class is finished, see you tomorrow.","Pelajaran selesai, sampai jumpa besok."],["Please line up quietly.","Silakan berbaris dengan tenang."]],
 Loket:[["Hello, please take a queue number.","Halo, silakan ambil nomor antrean."],["Please show your ID card.","Mohon tunjukkan kartu identitas."],["Please fill in this form.","Mohon isi formulir ini."],["Your document is ready.","Dokumen Anda sudah jadi."],["We open at eight in the morning.","Kami buka jam delapan pagi."],["Thank you for waiting.","Terima kasih sudah menunggu."]]};
let board='Warung',lastText='';
function speak(t,lang='en-US'){if(!t)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang=lang;u.rate=.95;speechSynthesis.speak(u)}
function addHistory(who,en,id){const li=document.createElement('li');li.innerHTML=`<b>${who}:</b> `;li.append(en+(id?` — ${id}`:''));$('history').prepend(li)}
async function refreshLog(){try{const r=await fetch('/api/log'),j=await r.json();$('log').textContent=j.log.length?j.log.map(x=>`${x.at} ${x.kind} request_id=${x.request_id||'-'} ${x.ms}ms ok=${x.ok}`).join('\n'):'No API calls yet.'}catch{}}
fetch('/api/health').then(r=>r.json()).then(j=>{$('status').textContent=j.api_key_configured?`● IRIS 5 ready · ${j.model}`:'○ Phrase-board mode — API key not set on server'}).catch(()=>$('status').textContent='○ Offline phrase-board mode');
function renderTabs(){$('tabs').innerHTML='';Object.keys(BOARDS).forEach(k=>{const b=document.createElement('button');b.textContent=k;b.className=k===board?'on':'';b.onclick=()=>{board=k;renderTabs();renderPhrases()};$('tabs').append(b)})}
function renderPhrases(){$('phrases').innerHTML='';BOARDS[board].forEach(([en,id])=>{const b=document.createElement('button');b.innerHTML='';b.append(en);const s=document.createElement('small');s.textContent=id;b.append(s);b.onclick=()=>reply(en,id,true);$('phrases').append(b)})}
async function reply(en,id,sign){$('reply').innerHTML='';$('reply').append(en);const s=document.createElement('small');s.textContent=id||'';$('reply').append(s);
 addHistory('Staff',en,id);speak(en);if(sign)await produce(en)}
async function pollJob(j,metaEl,label){const t0=Date.now();
 while(j.pending){metaEl.textContent=`${label} · job ${j.request_id||'-'} · ${j.raw_status||'processing'} · ${Math.round((Date.now()-t0)/1000)}s…`;
  await new Promise(r=>setTimeout(r,3000));
  const r=await fetch(`/api/job?kind=${j.kind}&id=${encodeURIComponent(j.request_id)}`);
  j=await r.json();if(!r.ok)throw new Error(j.error+(j.detail?' '+JSON.stringify(j.detail).slice(0,200):''));
  if(Date.now()-t0>10*60*1000)throw new Error('API masih memproses setelah 10 menit — cek request_id di log teknis.');}
 return j}
async function produce(text){$('prodMeta').textContent='Asking Sign-Speak avatar…';
 try{const r=await fetch('/api/produce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
 let j=await r.json();if(!r.ok)throw new Error(j.error+(j.detail?' '+JSON.stringify(j.detail).slice(0,200):''));
 j=await pollJob(j,$('prodMeta'),'Avatar rendering');
 if(j.video_url){$('avatar').src=j.video_url;$('avatar').style.display='block';$('avatar').play().catch(()=>{})}
 $('prodMeta').textContent=`Avatar done in ${(j.ms/1000).toFixed(1)}s · request_id ${j.request_id||'-'}`;
 }catch(e){$('prodMeta').textContent='⚠ '+e.message+' (big text + speech above still work)'}refreshLog()}
$('signBtn').onclick=()=>{const t=$('custom').value.trim();if(t)reply(t,'',true)};
$('showBtn').onclick=()=>{const t=$('custom').value.trim();if(t)reply(t,'',false)};
$('queueBtn').onclick=()=>reply(`Queue number ${$('queue').value}, please come to the counter.`,`Nomor antrean ${$('queue').value}, silakan ke loket.`,true);
$('priceBtn').onclick=()=>{const p=Number($('price').value||0);reply(`The total is ${p.toLocaleString('en-US')} rupiah.`,`Totalnya Rp${p.toLocaleString('id-ID')}.`,true)};
renderTabs();renderPhrases();refreshLog();
// Camera + recording
let stream,chunks=[],recorder;
$('camBtn').onclick=async()=>{try{stream=await navigator.mediaDevices.getUserMedia({video:{width:1280,height:720},audio:false});
 $('cam').srcObject=stream;$('recBtn').disabled=false;$('camHint').textContent='Camera on — frame face + hands';}
 catch(e){$('camHint').textContent='Camera blocked: '+e.message+' — upload a clip instead.'}};
$('recBtn').onclick=()=>{if(recorder&&recorder.state==='recording'){recorder.stop();return}
 chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>chunks.push(e.data);
 recorder.onstop=()=>{$('recBtn').textContent='● Record sign';sendVideo(new Blob(chunks,{type:recorder.mimeType||'video/webm'}),'sign.webm')};
 recorder.start();$('recBtn').textContent='■ Stop & translate'};
$('file').onchange=e=>{const f=e.target.files[0];if(f)sendVideo(f,f.name)};
async function sendVideo(blob,name){$('result').textContent='Translating with IRIS 5…';$('recMeta').textContent='';
 const buf=await blob.arrayBuffer();let bin='';const bytes=new Uint8Array(buf);
 for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
 try{const r=await fetch('/api/recognize',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({data:btoa(bin),mime:blob.type,name})});let j=await r.json();
  if(!r.ok)throw new Error(j.error+(j.detail?' '+JSON.stringify(j.detail).slice(0,200):''));
  j=await pollJob(j,$('recMeta'),'IRIS 5 translating');
  lastText=j.text||'(no speech recognized — try again closer to camera)';
  $('result').textContent=lastText;addHistory('Customer',lastText,'');speak(lastText);
  $('recMeta').textContent=`${j.model} · ${(j.ms/1000).toFixed(1)}s · request_id ${j.request_id||'-'}`;
 }catch(e){$('result').textContent='⚠ '+e.message}$('file').value='';refreshLog()}
$('speakBtn').onclick=()=>speak(lastText);
$('sampleBtn').onclick=async()=>{$('result').textContent='Translating sample ASL clip with IRIS 5…';$('recMeta').textContent='';
 $('sampleBtn').disabled=true;
 try{const r=await fetch('/api/sample-recognize',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  let j=await r.json();if(!r.ok)throw new Error(j.error+(j.detail?' '+JSON.stringify(j.detail).slice(0,200):''));
  j=await pollJob(j,$('recMeta'),'IRIS 5 translating sample');
  lastText=j.text||'(no speech recognized in sample)';
  $('result').textContent=lastText;addHistory('Customer (sample)',lastText,'');speak(lastText);
  $('recMeta').textContent=`${j.model} · ${(j.ms/1000).toFixed(1)}s · request_id ${j.request_id||'-'}`;
 }catch(e){$('result').textContent='⚠ '+e.message}$('sampleBtn').disabled=false;refreshLog()};
