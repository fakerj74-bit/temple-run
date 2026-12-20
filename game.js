// Surface any runtime error inside the page itself (sandbox has no console)
window.addEventListener('error', function(e){
  var b=document.getElementById('boot');
  if(b){ b.textContent='⚠️ JS error: '+e.message; b.style.color='#ff8080'; }
});


/* ============================================================
   TEMPLE RUN — pure-canvas 3-lane endless runner
   ============================================================ */
const c = document.getElementById('c');
const ctx = c.getContext('2d');
let W=0, H=0, DPR=1;
function resize(){ DPR=Math.min(devicePixelRatio||1,2); W=innerWidth; H=innerHeight;
  c.width=W*DPR; c.height=H*DPR; ctx.setTransform(DPR,0,0,DPR,0,0); }
addEventListener('resize',resize); resize();

// ---------- storage ----------
const SAVE='templeRunSave_v1';
let save = Object.assign({best:0,coins:0,char:0,owned:[0],sound:true}, load());
function load(){ try{return JSON.parse(localStorage.getItem(SAVE))||{}}catch(e){return{}} }
function persist(){ try{localStorage.setItem(SAVE,JSON.stringify(save))}catch(e){} }

// ---------- audio ----------
let AC=null;
function actx(){ if(!AC){ try{AC=new (window.AudioContext||window.webkitAudioContext)()}catch(e){} } return AC; }
function beep(freq,dur,type='square',vol=.08,slide=0){
  if(!save.sound) return; const a=actx(); if(!a) return;
  if(a.state==='suspended') a.resume();
  const o=a.createOscillator(), g=a.createGain(); o.type=type; o.frequency.value=freq;
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(40,freq+slide), a.currentTime+dur);
  g.gain.setValueAtTime(vol,a.currentTime); g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+dur);
  o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime+dur);
}
function sfxJump(){beep(420,.16,'square',.07,300)} function sfxCoin(){beep(880,.09,'square',.06,400)}
function sfxHit(){beep(160,.35,'sawtooth',.12,-100)} function sfxPower(){beep(600,.3,'sine',.09,600)}
function sfxBuy(){beep(700,.12,'square',.07,300);setTimeout(()=>beep(1000,.14,'square',.06,200),100)}
function toggleSound(){ save.sound=!save.sound; persist(); document.getElementById('soundBtn').textContent=save.sound?'🔊':'🔇'; toast(save.sound?'Sound on':'Sound off'); }

// ---------- characters ----------
const CHARS=[
  {emoji:'🏃',name:'Explorer',cost:0},
  {emoji:'🧗',name:'Climber',cost:150},
  {emoji:'🥷',name:'Ninja',cost:300},
  {emoji:'🧙',name:'Wizard',cost:600},
  {emoji:'🤖',name:'Robot',cost:1000},
];
function renderChars(){
  const el=document.getElementById('charPick'); el.innerHTML='';
  CHARS.forEach((ch,i)=>{
    const owned=save.owned.includes(i);
    const d=document.createElement('div');
    d.className='char'+(save.char===i?' sel':''); d.innerHTML=ch.emoji;
    d.onclick=()=>{ if(owned){ save.char=i; persist(); renderChars(); beep(600,.1,'sine',.06);} else { toast('Unlock in shop for '+ch.cost+' 🪙'); } };
    el.appendChild(d);
  });
}

// ---------- shop ----------
const POWERS=[
  {id:'magnet',emoji:'🧲',name:'Coin Magnet',desc:'Pull coins toward you',cost:200},
  {id:'shield',emoji:'🛡️',name:'Shield',desc:'Start with one extra life',cost:350},
  {id:'boost',emoji:'🚀',name:'Start Boost',desc:'Begin with a speed boost',cost:500},
];
function renderShop(){
  document.getElementById('shopCoins').textContent=save.coins;
  const el=document.getElementById('shopList'); el.innerHTML='';
  CHARS.slice(1).forEach((ch,i)=>{
    const idx=i+1, owned=save.owned.includes(idx);
    const d=document.createElement('div'); d.className='shop-item'+(owned?' owned':'');
    d.innerHTML=`<div class="emoji">${ch.emoji}</div><div class="info"><b>${ch.name}</b><small>${owned?'Owned – tap to equip':'Character'}</small></div><div class="cost">${owned?'✓':ch.cost+' 🪙'}</div>`;
    d.onclick=()=>{ if(owned){save.char=idx;persist();sfxBuy();renderShop();renderChars();toast(ch.name+' equipped');}
      else if(save.coins>=ch.cost){save.coins-=ch.cost;save.owned.push(idx);save.char=idx;persist();sfxBuy();renderShop();renderChars();toast(ch.name+' unlocked!');}
      else toast('Not enough coins!'); };
    el.appendChild(d);
  });
  POWERS.forEach(p=>{
    const owned=save.owned.includes('p_'+p.id);
    const d=document.createElement('div'); d.className='shop-item'+(owned?' owned':'');
    d.innerHTML=`<div class="emoji">${p.emoji}</div><div class="info"><b>${p.name}</b><small>${p.desc}</small></div><div class="cost">${owned?'✓':p.cost+' 🪙'}</div>`;
    d.onclick=()=>{ if(owned){toast('Already owned!');}
      else if(save.coins>=p.cost){save.coins-=p.cost;save.owned.push('p_'+p.id);persist();sfxBuy();renderShop();toast(p.name+' unlocked!');}
      else toast('Not enough coins!'); };
    el.appendChild(d);
  });
}
function showShop(){ renderShop(); document.getElementById('menu').classList.add('hidden'); document.getElementById('shop').classList.remove('hidden'); }
function closeShop(){ document.getElementById('shop').classList.add('hidden'); document.getElementById('menu').classList.remove('hidden'); }
function showMenu(){ document.getElementById('over').classList.add('hidden'); document.getElementById('menu').classList.remove('hidden'); renderChars();
  document.getElementById('bestMenu').textContent=save.best; document.getElementById('coinsMenu').textContent=save.coins; }
function toast(t){ const e=document.getElementById('toast'); e.textContent=t; e.style.opacity=1; clearTimeout(toast.t); toast.t=setTimeout(()=>e.style.opacity=0,1400); }

// ---------- game state ----------
let state='menu'; // menu, play, over
let player, entities, particles, distance, speed, score, coinsRun, combo, comboTimer;
let shake, flash, tijd, spawnZ, powerTimer, magTimer, shield, invuln, boostTimer;
let lives, hudLives;
let jumpVel, jumpY, sliding, slideTimer;

function reset(){
  player={lane:1, x:0};
  entities=[]; particles=[]; distance=0; speed=9; score=0; coinsRun=0; combo=0; comboTimer=0;
  shake=0; flash=0; spawnZ=14; tijd=0; magTimer=0; powerTimer=0;
  shield=save.owned.includes('p_shield'); invuln=0; boostTimer=save.owned.includes('p_boost')?3:0;
  jumpVel=0; jumpY=0; sliding=false; slideTimer=0;
  lives=3; hudLives=3;
}
function startGame(){
  if(actx() && AC.state==='suspended') AC.resume();
  reset(); state='play';
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('over').classList.add('hidden');
  document.getElementById('shop').classList.add('hidden');
  document.getElementById('hud').style.display='block';
  updateHUD();
}

// ---------- input ----------
function moveLeft(){ if(state!=='play')return; const t=Math.max(0,player.lane-1); if(t!==player.lane){player.lane=t; sfxJump();} }
function moveRight(){ if(state!=='play')return; const t=Math.min(2,player.lane+1); if(t!==player.lane){player.lane=t; sfxJump();} }
function jump(){ if(state!=='play')return; if(jumpY<=0 && !sliding){ jumpVel=1.3; sfxJump(); } }
function slide(){ if(state!=='play')return; if(jumpY<=0){ sliding=true; slideTimer=.75; beep(220,.12,'sine',.05,-60);} }
addEventListener('keydown',e=>{
  let handled=true;
  if(['ArrowLeft','a','A'].includes(e.key)) moveLeft();
  else if(['ArrowRight','d','D'].includes(e.key)) moveRight();
  else if(['ArrowUp','w','W',' '].includes(e.key)) jump();
  else if(['ArrowDown','s','S'].includes(e.key)) slide();
  else handled=false;
  if(handled){ e.preventDefault(); if(actx()&&AC.state==='suspended')AC.resume(); }
});
let tsx,tsy;
c.addEventListener('touchstart',e=>{ const t=e.changedTouches[0]; tsx=t.clientX; tsy=t.clientY; e.preventDefault(); },{passive:false});
c.addEventListener('touchend',e=>{ if(state!=='play')return; const t=e.changedTouches[0]; const dx=t.clientX-tsx, dy=t.clientY-tsy;
  if(Math.abs(dx)>Math.abs(dy)) dx>0?moveRight():moveLeft(); else dy<0?jump():slide();
  e.preventDefault(); },{passive:false});
let msx,msy;
c.addEventListener('mousedown',e=>{msx=e.clientX;msy=e.clientY});
c.addEventListener('mouseup',e=>{ if(state!=='play')return; const dx=e.clientX-msx,dy=e.clientY-msy;
  if(Math.hypot(dx,dy)<10) return;
  if(Math.abs(dx)>Math.abs(dy)) dx>0?moveRight():moveLeft(); else dy<0?jump():slide(); });

// ---------- spawning ----------
function spawn(){
  const z=spawnZ;
  const r=Math.random();
  let type;
  if(r<.38) type='coin';
  else if(r<.53) type='coinrow';
  else if(r<.68) type='barrier';
  else if(r<.79) type='lowbar';
  else if(r<.9) type='trap';
  else type='gem';
  const lane=Math.floor(Math.random()*3);
  if(type==='coinrow'){ for(let i=0;i<4;i++) entities.push({type:'coin',lane,z:z+i*2.4,got:false,spin:i}); }
  else entities.push({type,lane,z,got:false,spin:Math.random()*6});
  // sometimes block two lanes, leaving one free
  if(type==='barrier' && Math.random()<.2){
    const l2=(lane+1+Math.floor(Math.random()*2))%3;
    entities.push({type:'barrier',lane:l2,z,got:false});
  }
  spawnZ += 7 + Math.random()*8 - Math.min(4,speed*.15);
}

// ---------- update ----------
let last=performance.now();
function loop(now){
  requestAnimationFrame(loop);
  let dt=(now-last)/1000; last=now; dt=Math.min(dt,.05);
  if(state==='play') update(dt); else tijd+=dt;
  render();
}
requestAnimationFrame(loop);

function update(dt){
  tijd+=dt;
  boostTimer=Math.max(0,boostTimer-dt);
  magTimer=Math.max(0,magTimer-dt);
  invuln=Math.max(0,invuln-dt);
  comboTimer-=dt; if(comboTimer<=0) combo=0;
  if(flash>0) flash=Math.max(0,flash-dt*3);
  if(shake>0) shake=Math.max(0,shake-dt*4);

  speed=Math.min(24, 9 + distance*0.012 + (boostTimer>0?7:0));
  const step=speed*dt;
  distance+=step*1.5;
  score+=step*(1+combo*.1);

  // jump physics (peak ~1.24, then gravity brings you back down)
  if(jumpY>0 || jumpVel>0){
    jumpY+=jumpVel*dt*5; jumpVel-=dt*3.4;
    if(jumpY<=0){ jumpY=0; jumpVel=0; }
  }
  if(sliding){ slideTimer-=dt; if(slideTimer<=0) sliding=false; }
  player.x += (player.lane-player.x)*Math.min(1,dt*12);

  // random power-up
  powerTimer+=dt;
  if(powerTimer>12+Math.random()*6){
    powerTimer=0;
    entities.push({type:'power',lane:Math.floor(Math.random()*3),z:spawnZ,got:false,spin:0,kind:Math.random()<.5?'magnet':'shieldpower'});
  }

  spawnZ-=step;
  while(spawnZ<200) spawn();

  for(const e of entities){
    e.z-=step;
    if(e.spin!==undefined) e.spin+=dt*4;
    // magnet pulls nearby coins into the player's lane
    if(magTimer>0 && (e.type==='coin'||e.type==='gem') && e.z>0 && e.z<14 && Math.abs(e.lane-player.lane)>.02)
      e.lane += (player.lane-e.lane)*Math.min(1,dt*6);

    if(e.z<-4){ e.dead=true; continue; }
    if(!e.got && e.z<1.3 && e.z>-1.3){
      const sameLane=Math.abs(e.lane-player.lane)<.5;
      if(e.type==='coin'||e.type==='gem'){
        if(sameLane){ e.got=true; const n=e.type==='gem'?5:1; save.coins+=n; coinsRun+=n;
          combo++; comboTimer=1.6; sfxCoin(); burst(e.lane,'#ffd85e'); showCombo(); }
      } else if(e.type==='power'){
        if(sameLane){ e.got=true; sfxPower(); flash=.6;
          if(e.kind==='magnet') magTimer=8;
          else shield=true;
          updatePowerBadge(); }
      } else if(sameLane){
        if(e.type==='barrier' && jumpY>.5) e.got=true;          // jumped over
        else if(e.type==='lowbar' && sliding) e.got=true;        // slid under
        else if(!e.got){ e.got=true; hit(); }                    // crash (trap included)
      }
    }
  }
  updatePowerBadge();
  entities=entities.filter(e=>!e.dead);

  for(const p of particles){ p.life-=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=dt*300; }
  particles=particles.filter(p=>p.life>0);

  updateHUD();
}

function hit(){
  if(invuln>0) return;
  if(shield){ shield=false; invuln=1.4; flash=.5; beep(500,.2,'square',.07,-200); toast('Shield saved you!'); updatePowerBadge(); return; }
  lives--; invuln=1.4; shake=1; sfxHit(); updateHUD();
  if(lives<=0) gameOver();
}
function burst(lane,color){ const p=project(lane,1);
  for(let i=0;i<10;i++) particles.push({x:p.x,y:p.y-20,vx:(Math.random()-.5)*260,vy:-Math.random()*260,life:.4+Math.random()*.3,color}); }
function showCombo(){ if(combo<2)return; const el=document.getElementById('combo'); el.textContent='x'+combo+' COMBO'; el.style.opacity=1;
  const t0=performance.now(); (function anim(){ const k=(performance.now()-t0)/450;
    el.style.transform=`translate(-50%,-50%) scale(${1+Math.sin(k*Math.PI)*.4})`;
    el.style.opacity=1-k; if(k<1)requestAnimationFrame(anim); else el.style.opacity=0; })(); }
function updatePowerBadge(){
  const el=document.getElementById('powerBadge');
  if(magTimer>0){ el.style.display='block'; el.textContent='🧲 MAGNET '+Math.ceil(magTimer)+'s'; }
  else if(shield){ el.style.display='block'; el.textContent='🛡️ SHIELD'; }
  else el.style.display='none';
}
function updateHUD(){
  document.getElementById('distVal').textContent=Math.floor(distance)+'m';
  document.getElementById('coinVal').textContent=save.coins;
  document.getElementById('scoreVal').textContent=Math.floor(score);
  if(lives!==hudLives){ document.getElementById('hearts').innerHTML='❤️'.repeat(Math.max(0,lives))+'🤍'.repeat(Math.max(0,3-lives)); hudLives=lives; }
  document.getElementById('hearts').style.opacity=shield?'.6':'1';
}
function gameOver(){
  state='over'; const s=Math.floor(score); const nb=s>save.best;
  if(nb) save.best=s; persist();
  document.getElementById('rScore').textContent=s;
  document.getElementById('rDist').textContent=Math.floor(distance)+'m';
  document.getElementById('rCoins').textContent=coinsRun;
  document.getElementById('newBest').style.display=nb?'block':'none';
  document.getElementById('hud').style.display='none';
  setTimeout(()=>document.getElementById('over').classList.remove('hidden'),350);
}

// ---------- render (pseudo 3D) ----------
const HORIZON=0.38, GROUND=0.86;
function projScale(z){ return 18/(z+18); }
function project(lane,z){
  const s=projScale(z);
  return { x: W/2 + lane*W*0.19*s, y: H*HORIZON + (H*GROUND-H*HORIZON)*s, s };
}
function laneX(lane,z){ return project(lane,z).x; }

function render(){
  ctx.save();
  if(shake>0) ctx.translate((Math.random()-.5)*16*shake,(Math.random()-.5)*16*shake);
  // background
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#1b2a4a'); g.addColorStop(.35,'#3a4f6b'); g.addColorStop(HORIZON,'#c98a52');
  g.addColorStop(HORIZON+.01,'#2a3a2e'); g.addColorStop(1,'#0b140e');
  ctx.fillStyle=g; ctx.fillRect(-30,-30,W+60,H+60);
  ctx.fillStyle='rgba(255,220,150,.28)'; ctx.beginPath(); ctx.arc(W*.72,H*.18,58,0,7); ctx.fill();
  ctx.fillStyle='rgba(255,235,190,.65)'; ctx.beginPath(); ctx.arc(W*.72,H*.18,38,0,7); ctx.fill();
  drawTemples();
  drawTrack();
  if(state!=='menu'){
    const list=entities.slice().sort((a,b)=>b.z-a.z);
    for(const e of list) drawEntity(e);
    drawPlayer();
    for(const p of particles){ ctx.globalAlpha=Math.max(0,p.life*2); ctx.fillStyle=p.color; ctx.fillRect(p.x,p.y,5,5); }
    ctx.globalAlpha=1;
  } else {
    drawMenuScene();
  }
  if(flash>0){ ctx.fillStyle=`rgba(255,255,255,${flash*.5})`; ctx.fillRect(0,0,W,H); }
  ctx.restore();
}
function drawTemples(){
  const base=H*HORIZON+6;
  const temples=[[.1,110],[.28,64],[.86,120],[.6,72],[.96,58],[.44,50]];
  for(const [px,ph] of temples){
    const x=W*px; ctx.fillStyle='#16231c';
    ctx.fillRect(x-34,base-ph,68,ph); ctx.fillRect(x-46,base-ph-10,92,12);
    ctx.beginPath(); ctx.moveTo(x-48,base-ph-10); ctx.lineTo(x,base-ph-40); ctx.lineTo(x+48,base-ph-10); ctx.fill();
    ctx.fillStyle='rgba(255,210,120,.3)'; ctx.fillRect(x-8,base-ph+16,16,20);
  }
}
function drawTrack(){
  const zFar=140, zNear=.15;
  const yF=project(0,zFar).y, yN=project(0,zNear).y;
  ctx.fillStyle='#393323';
  ctx.beginPath(); ctx.moveTo(laneX(-1.7,zFar),yF); ctx.lineTo(laneX(1.7,zFar),yF);
  ctx.lineTo(laneX(1.7,zNear),yN); ctx.lineTo(laneX(-1.7,zNear),yN); ctx.fill();
  ctx.fillStyle='#5c4a2e';
  ctx.beginPath(); ctx.moveTo(laneX(-1.5,zFar),yF); ctx.lineTo(laneX(1.5,zFar),yF);
  ctx.lineTo(laneX(1.5,zNear),yN); ctx.lineTo(laneX(-1.5,zNear),yN); ctx.fill();
  // moving lane dividers
  for(const lane of [-.5,.5]){
    for(let z=0;z<zFar;z+=3){
      const zz=((z-distance*.5)%zFar+zFar)%zFar;
      if(zz<1) continue;
      const a=project(lane,zz), b=project(lane,zz+1.6);
      ctx.strokeStyle='rgba(225,195,125,.4)'; ctx.lineWidth=Math.max(1,a.s*4);
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
    }
  }
  // moving sleepers / side rails
  for(let z=0;z<zFar;z+=2.6){
    const zz=((z-distance*.5)%zFar+zFar)%zFar;
    if(zz<1) continue;
    const a=project(-1.5,zz), b=project(1.5,zz);
    ctx.strokeStyle='rgba(30,25,15,.45)'; ctx.lineWidth=Math.max(1,a.s*5);
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
  }
}
function drawEntity(e){
  if(e.z>140||e.z<-3||e.got) return;
  const p=project(e.lane,e.z), s=p.s;
  ctx.save(); ctx.translate(p.x,p.y);
  ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0,1,s*22,s*7,0,0,7); ctx.fill();
  if(e.type==='coin'||e.type==='gem'){
    const w=Math.max(2,s*15);
    if(e.type==='gem'){
      ctx.fillStyle='#6ee7ff'; ctx.shadowColor='#6ee7ff'; ctx.shadowBlur=10;
      ctx.beginPath(); ctx.moveTo(0,-w-14); ctx.lineTo(w,-14); ctx.lineTo(0,w-14); ctx.lineTo(-w,-14); ctx.fill();
      ctx.shadowBlur=0;
    } else {
      const h=w*(.35+.65*Math.abs(Math.cos(e.spin||0)));
      ctx.fillStyle='#ffd23f'; ctx.shadowColor='#ffb300'; ctx.shadowBlur=8;
      ctx.beginPath(); ctx.ellipse(0,-s*16,Math.max(1,h*.45),h,0,0,7); ctx.fill();
      ctx.fillStyle='#fff3b0'; ctx.beginPath(); ctx.ellipse(0,-s*16,Math.max(1,h*.2),h*.7,0,0,7); ctx.fill();
      ctx.shadowBlur=0;
    }
  } else if(e.type==='barrier'){
    const w=Math.max(4,s*44), hh=Math.max(6,s*54);
    ctx.fillStyle='#7a2e1e'; ctx.fillRect(-w/2,-hh,w,hh);
    ctx.fillStyle='#a8472b'; for(let i=-2;i<=2;i++) ctx.fillRect(i*w/5-1,-hh,2,hh);
    ctx.fillStyle='#d9a441'; ctx.fillRect(-w/2,-hh,w,Math.max(2,s*4));
  } else if(e.type==='lowbar'){
    const w=Math.max(6,s*54), t=Math.max(3,s*14);
    ctx.fillStyle='#6b3f1c'; ctx.fillRect(-w/2,-s*52,w,t);
    ctx.fillStyle='#c08a35'; ctx.fillRect(-w/2,-s*52,w,Math.max(2,s*3));
    ctx.fillStyle='#3a2410'; ctx.fillRect(-w/2,-s*52,s*4,s*52); ctx.fillRect(w/2-s*4,-s*52,s*4,s*52);
  } else if(e.type==='trap'){
    const w=Math.max(3,s*18);
    ctx.fillStyle='#222'; ctx.beginPath(); ctx.arc(0,-s*20,w,0,7); ctx.fill();
    ctx.fillStyle='#e33';
    for(let i=0;i<8;i++){ const a=i/8*7;
      ctx.beginPath(); ctx.moveTo(0,-s*20); ctx.lineTo(Math.cos(a)*w*1.35,-s*20+Math.sin(a)*w*1.35);
      ctx.lineTo(Math.cos(a+.4)*w,-s*20+Math.sin(a+.4)*w); ctx.fill(); }
  } else if(e.type==='power'){
    const w=Math.max(4,s*16);
    ctx.shadowColor=e.kind==='magnet'?'#ff5e5e':'#6ee7ff'; ctx.shadowBlur=14;
    ctx.fillStyle=e.kind==='magnet'?'#ff5e5e':'#6ee7ff';
    ctx.beginPath(); ctx.arc(0,-s*24,w,0,7); ctx.fill(); ctx.shadowBlur=0;
    ctx.font=`${Math.max(8,w*1.2)}px Arial`; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(e.kind==='magnet'?'🧲':'🛡️',0,-s*24);
  }
  ctx.restore();
}
function drawPlayer(){
  const p=project(player.x,1), s=p.s;
  const bob=Math.sin(tijd*16)*s*3;
  ctx.save(); ctx.translate(p.x,p.y-jumpY*s*65+bob);
  if(invuln>0 && Math.floor(tijd*14)%2===0) ctx.globalAlpha=.4;
  if(jumpY<.15){ ctx.fillStyle='rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0,2,s*22,s*7,0,0,7); ctx.fill(); }
  ctx.font=`${s*58}px Arial`; ctx.textAlign='center'; ctx.textBaseline='bottom';
  if(sliding){ ctx.translate(0,s*16); ctx.rotate(-Math.PI/2.8); }
  ctx.fillText(CHARS[save.char].emoji,0,0);
  ctx.restore();
  if(shield){ ctx.strokeStyle='rgba(110,231,255,.65)'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(p.x,p.y-s*34,s*40,0,7); ctx.stroke(); }
}
function drawMenuScene(){
  for(let i=0;i<3;i++){
    const z=5+i*1.9, p=project(i-1,z);
    ctx.fillStyle='#ffd23f'; ctx.shadowColor='#ffb300'; ctx.shadowBlur=8;
    ctx.beginPath(); ctx.ellipse(p.x,p.y-p.s*16,p.s*14,p.s*16,0,0,7); ctx.fill(); ctx.shadowBlur=0;
  }
  const p=project(0,2.5);
  ctx.font=`${p.s*64}px Arial`; ctx.textAlign='center'; ctx.textBaseline='bottom';
  ctx.fillText(CHARS[save.char].emoji,p.x,p.y);
}

// ---------- init ----------
document.getElementById('bestMenu').textContent=save.best;
document.getElementById('coinsMenu').textContent=save.coins;
document.getElementById('soundBtn').textContent=save.sound?'🔊':'🔇';
renderChars();


// ---------- click wiring (works inside sandboxed html_app) ----------
function bind(id,fn){ var e=document.getElementById(id); if(e) e.addEventListener('click',fn); }
bind('btnRun',startGame);
bind('btnAgain',startGame);
bind('btnMenuClose',showMenu);
bind('btnShop',showShop);
bind('btnShopClose',closeShop);
bind('soundBtn',toggleSound);

var bootEl=document.getElementById('boot'); if(bootEl) bootEl.textContent='✅ Ready — tap Run!';
