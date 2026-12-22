(()=> {
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const fine=window.matchMedia('(hover:hover) and (pointer:fine)').matches;
 const main=document.querySelector('main');
 const revealSelector='main section,main .section-heading,main .anime-card,main .poster-card,main .team-card,main .episode-card,main .studio-panel,main .account-panel,main .schedule-card,main .review-card,main .inner-page-heading,main .watch-heading,main .watch-tools,main .watch-status,main .video-frame,main .detail-panel,main .membership,main .price-card,main .about,main .home-welcome,main .explore-tools-wrap,main .filter-row,main .team-page,main .schedule-page,main .account-page,main .studio-page';
 let io=null,mo=null;
 function setupReveal(){
  if(reduce||!('IntersectionObserver'in window)||!main)return;
  document.body.classList.add('reveal-ready');
  io=new IntersectionObserver(entries=>entries.forEach(entry=>{
   if(entry.isIntersecting){entry.target.classList.add('is-visible');io.unobserve(entry.target)}
  }),{threshold:.04,rootMargin:'0px 0px -28px 0px'});
  const mark=scope=>{
   if(scope.matches?.(revealSelector)&&!scope.hasAttribute('data-reveal'))scope.setAttribute('data-reveal','');
   scope.querySelectorAll?.(revealSelector).forEach(el=>{if(!el.hasAttribute('data-reveal'))el.setAttribute('data-reveal','')});
   scope.querySelectorAll?.('.anime-grid,.team-grid,.episode-list,.schedule-grid,.review-list').forEach(group=>
    [...group.children].forEach((el,i)=>{if(el.matches('.anime-card,.team-card,.episode-card,.schedule-card,.review-card'))el.style.setProperty('--reveal-delay',Math.min(i,5)*45+'ms')})
   );
   if(scope.matches?.('[data-reveal]')&&!scope.classList.contains('is-visible'))io.observe(scope);
   scope.querySelectorAll?.('[data-reveal]:not(.is-visible)').forEach(el=>io.observe(el));
  };
  mark(document);
  mo=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)mark(node)})));
  mo.observe(main,{childList:true,subtree:true});
 }
 function setupScrollProgress(){
  const track=document.createElement('div');track.className='ds-scroll-track';track.setAttribute('aria-hidden','true');
  track.innerHTML='<div class="ds-scroll-progress"></div>';document.body.prepend(track);
  const bar=track.firstElementChild;let queued=false;
  const update=()=>{const max=document.documentElement.scrollHeight-innerHeight;bar.style.width=(max>0?Math.min(100,scrollY/max*100):0)+'%';queued=false};
  addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(update)}},{passive:true});
  addEventListener('resize',update,{passive:true});update();
 }
 function setupHeroDepth(){
  if(reduce||!fine)return;
  document.querySelectorAll('.cinema-hero').forEach(hero=>{
   if(hero.dataset.dsDepthBound)return;hero.dataset.dsDepthBound='1';
   let queued=false,last=null;
   hero.addEventListener('pointermove',event=>{
    last=event;if(queued)return;queued=true;
    requestAnimationFrame(()=>{queued=false;if(!last)return;const r=hero.getBoundingClientRect(),x=(last.clientX-r.left)/r.width-.5,y=(last.clientY-r.top)/r.height-.5;
     const content=hero.querySelector('.cinema-content'),backdrop=hero.querySelector('.cinema-backdrop');
     if(content)content.style.transform='translate3d('+(-x*5).toFixed(1)+'px,'+(-y*4).toFixed(1)+'px,24px)';
     if(backdrop)backdrop.style.transform='scale(1.07) translate3d('+(x*-7).toFixed(1)+'px,'+(y*-5).toFixed(1)+'px,0)';
    });
   },{passive:true});
   hero.addEventListener('pointerleave',()=>{const c=hero.querySelector('.cinema-content'),b=hero.querySelector('.cinema-backdrop');if(c)c.style.transform='translateZ(24px)';if(b)b.style.transform='scale(1.035)'},{passive:true});
  });
 }
 function setupSearchParticles(){
  const input=document.querySelector('#catalogue-search');if(!input||input.dataset.dsParticlesBound)return;
  const shell=input.closest('.explore-search');if(!shell)return;input.dataset.dsParticlesBound='1';shell.classList.add('ds-search-shell');
  const layer=document.createElement('div');layer.className='ds-search-particle-layer';layer.setAttribute('aria-hidden','true');shell.appendChild(layer);
  let previous=input.value||'';const canvas=document.createElement('canvas'),ctx=canvas.getContext?.('2d');
  input.addEventListener('input',()=>{
   const value=input.value||'',added=Math.max(0,value.length-previous.length);previous=value;if(reduce||!added||!ctx)return;
   const style=getComputedStyle(input);ctx.font=style.font;const caret=input.selectionStart??value.length;
   const x=Math.max(40,Math.min(shell.clientWidth-10,48+ctx.measureText(value.slice(0,caret)).width-input.scrollLeft)),y=shell.clientHeight/2;
   for(let n=0;n<Math.min(added,3);n++)for(let i=0;i<5;i++){
    const angle=Math.PI*2*i/5+(Math.random()-.5)*.5,d=10+Math.random()*18,dot=document.createElement('i');
    dot.className='ds-search-particle';dot.style.left=(x+n*2)+'px';dot.style.top=y+'px';
    dot.style.setProperty('--ds-px',(Math.cos(angle)*d).toFixed(1)+'px');dot.style.setProperty('--ds-py',(Math.sin(angle)*d).toFixed(1)+'px');
    layer.appendChild(dot);dot.addEventListener('animationend',()=>dot.remove(),{once:true});
   }
  });
 }
 let audio=null,soundOn=false;
 try{soundOn=localStorage.getItem('dubsphere_sound_effects')==='on'}catch{}
 function tone(kind){
  if(!soundOn)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  try{audio=audio||new AC();if(audio.state==='suspended')audio.resume();const t=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();
   o.type='sine';o.frequency.setValueAtTime(kind==='cta'?680:480,t);o.frequency.exponentialRampToValueAtTime(kind==='cta'?900:580,t+.07);
   g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.025,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.105);
   o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.11);
  }catch{}
 }
 function setupSound(){
  if(document.querySelector('.ds-sound-toggle'))return;
  const button=document.createElement('button');button.type='button';button.className='ds-sound-toggle';
  button.setAttribute('aria-pressed',String(soundOn));button.setAttribute('aria-label','Toggle interface sound effects');
  button.innerHTML='<span class="ds-sound-indicator" aria-hidden="true"></span><span class="ds-sound-label"></span>';
  const label=button.querySelector('.ds-sound-label');
  const render=()=>{button.setAttribute('aria-pressed',String(soundOn));label.textContent=soundOn?'SOUND ON':'SOUND OFF'};render();
  button.addEventListener('click',()=>{soundOn=!soundOn;try{localStorage.setItem('dubsphere_sound_effects',soundOn?'on':'off')}catch{}render();if(soundOn)tone('cta')});
  document.body.appendChild(button);
  document.addEventListener('click',event=>{if(!soundOn||event.target.closest('.ds-sound-toggle'))return;const control=event.target.closest('a[href],button,[role="button"]');if(control)tone(control.matches('.primary-button,.login-button,[data-primary]')?'cta':'tap')},true);
 }
 function init(){setupReveal();setupScrollProgress();setupHeroDepth();setupSearchParticles();setupSound()}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();