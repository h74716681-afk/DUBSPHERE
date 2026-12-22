/* DUBSPHERE motion controller — progressive, accessible, and safe for dynamic pages. */
(()=>{
 "use strict";
 const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 const fine=window.matchMedia("(hover:hover) and (pointer:fine)").matches;
 const main=document.querySelector("main");
 const revealSelector="main section,main .section-heading,main .anime-card,main .poster-card,main .team-card,main .episode-card,main .studio-panel,main .account-panel,main .schedule-card,main .review-card,main .inner-page-heading,main .watch-heading,main .watch-tools,main .watch-status,main .video-frame,main .detail-panel,main .membership,main .price-card,main .about,main .home-welcome,main .explore-tools-wrap,main .filter-row,main .team-page,main .schedule-page,main .account-page,main .studio-page,main .season-block,main .credits-panel,main .review-summary,main .locked-membership-card";
 const glassSelector="#site-header .topbar,.explore-search,.account-menu,.mobile-navigation,.modal,.player-shell,.search-panel,.home-welcome,.explore-endcap,.explore-tools-wrap,.watch-tools,.video-frame,.anime-card,.poster-card,.team-card,.episode-card,.schedule-card,.review-card,.price-card,.membership,.account-panel,.studio-panel,.detail-panel,.season-block,.credits-panel,.review-summary,.locked-membership-card";
 const depthSelector=".anime-card,.team-card,.episode-card,.schedule-card,.review-card,.price-card,.membership,.account-panel,.studio-panel,.detail-panel,.season-block,.credits-panel,.locked-membership-card";
 const depthBound=new WeakSet(),glareBound=new WeakSet();
 let revealObserver=null,mutationObserver=null;

 function bindDepth(el){
  if(reduce||!fine||depthBound.has(el))return;
  depthBound.add(el);el.classList.add("ds-depth-surface");
  let frame=0,last=null;
  el.addEventListener("pointermove",event=>{
   last=event;if(frame)return;
   frame=requestAnimationFrame(()=>{
    frame=0;if(!last)return;
    const rect=el.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const x=(last.clientX-rect.left)/rect.width-.5;
    const y=(last.clientY-rect.top)/rect.height-.5;
    el.style.setProperty("--ds-tilt-x",(-y*5.2).toFixed(2)+"deg");
    el.style.setProperty("--ds-tilt-y",(x*6.2).toFixed(2)+"deg");
    el.style.setProperty("--ds-depth-z","8px");
   });
  },{passive:true});
  el.addEventListener("pointerleave",()=>{
   if(frame)cancelAnimationFrame(frame);frame=0;last=null;
   el.style.setProperty("--ds-tilt-x","0deg");
   el.style.setProperty("--ds-tilt-y","0deg");
   el.style.setProperty("--ds-depth-z","0px");
  },{passive:true});
 }

 function bindGlare(el){
  if(!fine||glareBound.has(el))return;
  glareBound.add(el);
  el.addEventListener("pointermove",event=>{
   const rect=el.getBoundingClientRect();
   el.style.setProperty("--ds-glare-x",((event.clientX-rect.left)/Math.max(1,rect.width)*100).toFixed(1)+"%");
   el.style.setProperty("--ds-glare-y",((event.clientY-rect.top)/Math.max(1,rect.height)*100).toFixed(1)+"%");
  },{passive:true});
  el.addEventListener("pointerleave",()=>{
   el.style.setProperty("--ds-glare-x","50%");
   el.style.setProperty("--ds-glare-y","0%");
  },{passive:true});
 }

 function mark(scope){
  if(!scope)return;
  const matches=(el,selector)=>el?.matches?.(selector);
  if(matches(scope,glassSelector))scope.classList.add("ds-glass-surface");
  if(matches(scope,depthSelector))bindDepth(scope);
  if(matches(scope,glassSelector))bindGlare(scope);
  if(matches(scope,revealSelector)&&!scope.hasAttribute("data-reveal"))scope.setAttribute("data-reveal","");
  scope.querySelectorAll?.(glassSelector).forEach(el=>{el.classList.add("ds-glass-surface");bindGlare(el)});
  scope.querySelectorAll?.(depthSelector).forEach(bindDepth);
  scope.querySelectorAll?.(revealSelector).forEach(el=>{if(!el.hasAttribute("data-reveal"))el.setAttribute("data-reveal","")});
  scope.querySelectorAll?.(".anime-grid,.team-grid,.episode-list,.episode-grid,.schedule-grid,.review-list").forEach(group=>{
   [...group.children].forEach((el,index)=>{
    if(el.matches(".anime-card,.team-card,.episode-card,.schedule-card,.review-card"))el.style.setProperty("--reveal-delay",Math.min(index,5)*48+"ms");
   });
  });
  if(revealObserver){
   if(matches(scope,"[data-reveal]:not(.is-visible)"))revealObserver.observe(scope);
   scope.querySelectorAll?.("[data-reveal]:not(.is-visible)").forEach(el=>revealObserver.observe(el));
  }
 }

 function setupReveal(){
  if(reduce||!("IntersectionObserver" in window)||!main)return;
  document.body.classList.add("reveal-ready");
  revealObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{
   if(entry.isIntersecting){entry.target.classList.add("is-visible");revealObserver.unobserve(entry.target);}
  }),{threshold:.035,rootMargin:"0px 0px -34px 0px"});
  mark(document);
  mutationObserver=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{
   if(node.nodeType===1)mark(node);
  })));
  mutationObserver.observe(main,{childList:true,subtree:true});
 }

 function setupScrollProgress(){
  const track=document.createElement("div");track.className="ds-scroll-track";track.setAttribute("aria-hidden","true");
  track.innerHTML='<div class="ds-scroll-progress"></div>';document.body.prepend(track);
  const bar=track.firstElementChild;let queued=false;
  const update=()=>{
   const max=document.documentElement.scrollHeight-window.innerHeight;
   bar.style.width=(max>0?Math.min(100,window.scrollY/max*100):0)+"%";queued=false;
  };
  window.addEventListener("scroll",()=>{if(!queued){queued=true;requestAnimationFrame(update);}},{passive:true});
  window.addEventListener("resize",update,{passive:true});update();
 }

 function setupHeroDepth(){
  if(reduce||!fine)return;
  document.querySelectorAll(".cinema-hero").forEach(hero=>{
   if(hero.dataset.dsDepthBound)return;hero.dataset.dsDepthBound="1";
   let queued=false,last=null;
   hero.addEventListener("pointermove",event=>{
    last=event;if(queued)return;queued=true;
    requestAnimationFrame(()=>{
     queued=false;if(!last)return;
     const rect=hero.getBoundingClientRect();
     const x=(last.clientX-rect.left)/Math.max(1,rect.width)-.5;
     const y=(last.clientY-rect.top)/Math.max(1,rect.height)-.5;
     hero.style.setProperty("--ds-hero-x",(-x*12).toFixed(1)+"px");
     hero.style.setProperty("--ds-hero-y",(-y*9).toFixed(1)+"px");
     hero.style.setProperty("--ds-hero-content-x",(-x*7).toFixed(1)+"px");
     hero.style.setProperty("--ds-hero-content-y",(-y*5).toFixed(1)+"px");
    });
   },{passive:true});
   hero.addEventListener("pointerleave",()=>{
    hero.style.setProperty("--ds-hero-x","0px");hero.style.setProperty("--ds-hero-y","0px");
    hero.style.setProperty("--ds-hero-content-x","0px");hero.style.setProperty("--ds-hero-content-y","0px");
   },{passive:true});
  });
 }

 function setupSearchParticles(){
  const input=document.querySelector("#catalogue-search");
  if(!input||input.dataset.dsParticlesBound)return;
  const shell=input.closest(".explore-search");if(!shell)return;
  input.dataset.dsParticlesBound="1";shell.classList.add("ds-search-shell","ds-glass-surface");
  const layer=document.createElement("div");layer.className="ds-search-particle-layer";layer.setAttribute("aria-hidden","true");shell.appendChild(layer);
  let previous=input.value||"";
  const canvas=document.createElement("canvas"),ctx=canvas.getContext?.("2d");
  input.addEventListener("input",()=>{
   const value=input.value||"",added=Math.max(0,value.length-previous.length);previous=value;
   if(reduce||!added||!ctx)return;
   const style=getComputedStyle(input);ctx.font=style.font;
   const caret=input.selectionStart??value.length;
   const x=Math.max(36,Math.min(shell.clientWidth-10,44+ctx.measureText(value.slice(0,caret)).width-input.scrollLeft));
   const y=shell.clientHeight/2;
   for(let n=0;n<Math.min(added,3);n++)for(let i=0;i<6;i++){
    const angle=Math.PI*2*i/6+(Math.random()-.5)*.5,distance=10+Math.random()*20;
    const dot=document.createElement("i");dot.className="ds-search-particle";
    dot.style.left=(x+n*2)+"px";dot.style.top=y+"px";
    dot.style.setProperty("--ds-px",(Math.cos(angle)*distance).toFixed(1)+"px");
    dot.style.setProperty("--ds-py",(Math.sin(angle)*distance).toFixed(1)+"px");
    layer.appendChild(dot);dot.addEventListener("animationend",()=>dot.remove(),{once:true});
   }
  });
 }

 let audio=null,soundOn=false;
 try{soundOn=localStorage.getItem("dubsphere_sound_effects")==="on";}catch{}
 function tone(kind){
  if(!soundOn)return;
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;
  try{
   audio=audio||new AudioContextClass();if(audio.state==="suspended")audio.resume();
   const time=audio.currentTime,oscillator=audio.createOscillator(),gain=audio.createGain();
   oscillator.type="sine";
   oscillator.frequency.setValueAtTime(kind==="cta"?680:470,time);
   oscillator.frequency.exponentialRampToValueAtTime(kind==="cta"?900:570,time+.075);
   gain.gain.setValueAtTime(.0001,time);gain.gain.exponentialRampToValueAtTime(.022,time+.012);
   gain.gain.exponentialRampToValueAtTime(.0001,time+.115);
   oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(time);oscillator.stop(time+.12);
  }catch{}
 }
 function setupSound(){
  if(document.querySelector(".ds-sound-toggle"))return;
  const button=document.createElement("button");button.type="button";button.className="ds-sound-toggle";
  button.setAttribute("aria-pressed",String(soundOn));button.setAttribute("aria-label","Toggle interface sound effects");
  button.innerHTML='<span class="ds-sound-indicator" aria-hidden="true"></span><span class="ds-sound-label"></span>';
  const label=button.querySelector(".ds-sound-label");
  const render=()=>{button.setAttribute("aria-pressed",String(soundOn));label.textContent=soundOn?"SOUND ON":"SOUND OFF";};
  render();
  button.addEventListener("click",()=>{
   soundOn=!soundOn;try{localStorage.setItem("dubsphere_sound_effects",soundOn?"on":"off");}catch{}
   render();if(soundOn)tone("cta");
  });
  document.body.appendChild(button);
  document.addEventListener("click",event=>{
   if(!soundOn||event.target.closest?.(".ds-sound-toggle"))return;
   const control=event.target.closest?.("a[href],button,[role='button']");
   if(control)tone(control.matches(".primary-button,.login-button,[data-primary]")?"cta":"tap");
  },true);
 }

 function init(){
  mark(document);
  setupReveal();setupScrollProgress();setupHeroDepth();setupSearchParticles();setupSound();
  if(mutationObserver)return;
  if(main&&"MutationObserver" in window){
   mutationObserver=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)mark(node);})));
   mutationObserver.observe(main,{childList:true,subtree:true});
  }
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
 else init();
})();