(()=>{const root=document.body;const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;const main=document.querySelector('main');let io=null,mo=null;const selector='main section,main .section-heading,main .anime-card,main .poster-card,main .team-card,main .episode-card,main .studio-panel,main .account-panel,main .schedule-card,main .review-card,main .inner-page-heading,main .watch-heading,main .watch-tools,main .watch-status,main .video-frame,main .detail-panel,main .membership,main .price-card,main .about,main .home-welcome,main .explore-tools-wrap,main .filter-row,main .team-page,main .schedule-page,main .account-page,main .studio-page';const observe=el=>{if(!el.hasAttribute('data-reveal'))el.setAttribute('data-reveal','');if(io&&!el.classList.contains('is-visible'))io.observe(el)};const mark=scope=>{if(!scope)return; if(scope.matches&&scope.matches(selector))observe(scope);scope.querySelectorAll?.(selector).forEach(observe);scope.querySelectorAll?.('.anime-grid,.team-grid,.episode-list,.schedule-grid,.review-list').forEach(group=>{[...group.children].forEach((el,i)=>{if(el.matches('.anime-card,.team-card,.episode-card,.schedule-card,.review-card'))el.style.setProperty('--reveal-delay',Math.min(i,7)*65+'ms')})})};if(!reduce){root.classList.add('reveal-ready','motion-enabled');if('IntersectionObserver'in window){io=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('is-visible');io.unobserve(entry.target)}}),{threshold:.07,rootMargin:'0px 0px -42px 0px'});mark(document);if(main){mo=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)mark(node)})));mo.observe(main,{childList:true,subtree:true})}}else{document.querySelectorAll(selector).forEach(el=>el.classList.add('is-visible'))}const track=document.createElement('div');track.className='ds-scroll-track';track.setAttribute('aria-hidden','true');track.innerHTML='<div class="ds-scroll-progress"></div>';root.prepend(track);const bar=track.firstElementChild;let ticking=false;const update=()=>{const max=document.documentElement.scrollHeight-window.innerHeight;bar.style.width=(max>0?Math.min(100,window.scrollY/max*100):0)+'%';ticking=false};window.addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(update)}},{passive:true});window.addEventListener('resize',update,{passive:true});update()}else{root.classList.add('motion-reduced')}document.addEventListener('click',event=>{const link=event.target.closest('a[href]');if(!link||reduce||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||link.target||link.hasAttribute('download'))return;const url=new URL(link.href,location.href);if(url.origin!==location.origin||(url.pathname===location.pathname&&url.search===location.search)||link.hash)return;event.preventDefault();root.classList.add('page-leaving');window.setTimeout(()=>{location.href=url.href},220)});window.addEventListener('pageshow',()=>root.classList.remove('page-leaving'));})();

/* DUBSPHERE cinematic interaction layer — no backend/API changes */
(()=> {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer=window.matchMedia('(hover:hover) and (pointer:fine)').matches;

  function addHeroOrb(){
    const hero=document.querySelector('.cinema-hero');
    if(!hero||hero.querySelector('.ds-hero-orb'))return;
    const orb=document.createElement('div');orb.className='ds-hero-orb';orb.setAttribute('aria-hidden','true');
    const core=document.createElement('span');core.className='ds-orb-core';
    const ringOne=document.createElement('span');ringOne.className='ds-orb-ring';
    const ringTwo=document.createElement('span');ringTwo.className='ds-orb-ring ring-two';
    const glint=document.createElement('span');glint.className='ds-orb-glint';
    orb.append(core,ringOne,ringTwo,glint);hero.appendChild(orb);
  }

  function setupDepth(){
    if(reduced||!finePointer)return;
    document.querySelectorAll('.cinema-hero').forEach(hero=>{
      if(hero.dataset.dsDepthBound)return;hero.dataset.dsDepthBound='1';
      hero.addEventListener('pointermove',event=>{
        const r=hero.getBoundingClientRect(),nx=(event.clientX-r.left)/r.width-.5,ny=(event.clientY-r.top)/r.height-.5;
        const backdrop=hero.querySelector('.cinema-backdrop'),copy=hero.querySelector('.cinema-content');
        if(backdrop){backdrop.style.setProperty('--ds-bg-x',(nx*-13).toFixed(1)+'px');backdrop.style.setProperty('--ds-bg-y',(ny*-10).toFixed(1)+'px');}
        if(copy){copy.style.setProperty('--ds-copy-x',(nx*3).toFixed(1)+'px');copy.style.setProperty('--ds-copy-y',(ny*2).toFixed(1)+'px');}
      },{passive:true});
      hero.addEventListener('pointerleave',()=>{
        const backdrop=hero.querySelector('.cinema-backdrop'),copy=hero.querySelector('.cinema-content');
        [backdrop,copy].filter(Boolean).forEach(el=>{el.style.setProperty('--ds-bg-x','0px');el.style.setProperty('--ds-bg-y','0px');el.style.setProperty('--ds-copy-x','0px');el.style.setProperty('--ds-copy-y','0px');});
      },{passive:true});
    });
  }

  const tiltSelector='.anime-card,.poster-card,.team-card,.episode-card,.schedule-card,.review-card,.price-card,.studio-panel,.account-panel,.detail-panel';
  function attachTilt(scope=document){
    if(reduced||!finePointer)return;
    const nodes=[];
    if(scope.matches?.(tiltSelector))nodes.push(scope);
    scope.querySelectorAll?.(tiltSelector).forEach(el=>nodes.push(el));
    nodes.forEach(el=>{
      if(el.dataset.dsTiltBound)return;el.dataset.dsTiltBound='1';el.classList.add('ds-tilt-card');
      el.addEventListener('pointermove',event=>{
        const r=el.getBoundingClientRect(),x=(event.clientX-r.left)/r.width,y=(event.clientY-r.top)/r.height;
        el.style.setProperty('--ds-tilt-x',((.5-y)*7).toFixed(2)+'deg');
        el.style.setProperty('--ds-tilt-y',((x-.5)*8).toFixed(2)+'deg');
        el.classList.add('ds-tilt-active');
      },{passive:true});
      el.addEventListener('pointerleave',()=>{
        el.style.setProperty('--ds-tilt-x','0deg');el.style.setProperty('--ds-tilt-y','0deg');el.classList.remove('ds-tilt-active');
      },{passive:true});
    });
  }

  function setupSearchParticles(){
    const input=document.querySelector('#catalogue-search');
    if(!input||input.dataset.dsParticlesBound)return;input.dataset.dsParticlesBound='1';
    const shell=input.closest('.explore-search');if(!shell)return;
    shell.classList.add('ds-search-shell');
    const layer=document.createElement('div');layer.className='ds-search-particle-layer';layer.setAttribute('aria-hidden','true');shell.appendChild(layer);
    let previous=input.value||'';
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    input.addEventListener('input',event=>{
      const value=input.value||'',added=Math.max(0,value.length-previous.length);previous=value;
      if(reduced||!added||!ctx)return;
      const style=getComputedStyle(input);ctx.font=style.font;
      const caret=typeof input.selectionStart==='number'?input.selectionStart:value.length;
      const measured=ctx.measureText(value.slice(0,caret)).width-input.scrollLeft;
      const x=Math.max(44,Math.min(shell.clientWidth-12,52+measured));
      const y=shell.clientHeight/2;
      for(let c=0;c<Math.min(added,4);c++){
        const burstX=x+c*2;
        for(let i=0;i<7;i++){
          const dot=document.createElement('i');dot.className='ds-search-particle';
          const angle=(Math.PI*2*i/7)+(Math.random()-.5)*.5, distance=14+Math.random()*24;
          dot.style.left=burstX+'px';dot.style.top=y+'px';
          dot.style.setProperty('--ds-px',(Math.cos(angle)*distance).toFixed(1)+'px');
          dot.style.setProperty('--ds-py',(Math.sin(angle)*distance).toFixed(1)+'px');
          layer.appendChild(dot);dot.addEventListener('animationend',()=>dot.remove(),{once:true});
        }
      }
    });
  }

  let audio=null,soundOn=false;
  try{soundOn=localStorage.getItem('dubsphere_sound_effects')==='on';}catch{}
  function getAudio(){
    if(audio)return audio;
    const AudioCtor=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtor)return null;
    audio=new AudioCtor();if(audio.state==='suspended')audio.resume();return audio;
  }
  function playUiTone(kind='tap'){
    if(!soundOn)return;
    const ac=getAudio();if(!ac)return;
    const now=ac.currentTime,osc=ac.createOscillator(),gain=ac.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(kind==='nav'?620:kind==='cta'?740:480,now);
    osc.frequency.exponentialRampToValueAtTime(kind==='cta'?980:kind==='nav'?780:610,now+.075);
    gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.035,now+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+.12);
    osc.connect(gain);gain.connect(ac.destination);osc.start(now);osc.stop(now+.13);
  }
  function setupSoundToggle(){
    if(document.querySelector('.ds-sound-toggle'))return;
    const button=document.createElement('button');button.type='button';button.className='ds-sound-toggle';
    button.setAttribute('aria-pressed',String(soundOn));button.setAttribute('aria-label','Toggle interface sound effects');
    button.innerHTML='<span class="ds-sound-indicator" aria-hidden="true"></span><span class="ds-sound-label"></span>';
    const label=button.querySelector('.ds-sound-label');
    const render=()=>{button.setAttribute('aria-pressed',String(soundOn));label.textContent=soundOn?'SOUND ON':'SOUND OFF';};
    render();
    button.addEventListener('click',()=>{
      soundOn=!soundOn;try{localStorage.setItem('dubsphere_sound_effects',soundOn?'on':'off');}catch{}
      render();if(soundOn)playUiTone('cta');
    });
    document.body.appendChild(button);
    document.addEventListener('click',event=>{
      if(!soundOn||event.target.closest('.ds-sound-toggle'))return;
      const control=event.target.closest('a[href],button,[role="button"]');if(!control)return;
      playUiTone(control.matches('.primary-button,.login-button,[data-primary]')?'cta':'tap');
    },true);
  }

  function init(){
    addHeroOrb();setupDepth();attachTilt();setupSearchParticles();setupSoundToggle();
    const main=document.querySelector('main');
    if(main&&'MutationObserver'in window){
      const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)attachTilt(node)})));
      observer.observe(main,{childList:true,subtree:true});
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
