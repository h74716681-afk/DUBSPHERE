/* DUBSPHERE Cinematic Universe interactions — no dependencies, no backend changes. */
(()=>{"use strict";
const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("ds-universe");
document.addEventListener("DOMContentLoaded",()=>{
 document.body.classList.add("ds-universe-ready");
 const revealTargets=()=>document.querySelectorAll(".cinema-hero,.home-welcome,.home-library,.home-discover,.membership,.about,.explore-masthead,.explore-tools-wrap,.explore-results,.explore-endcap,.anime-detail-layout,.episode-section,.reviews-section,.watch-page,.account-page,.team-page,.schedule-page,.studio-page,.inner-page-heading").forEach(el=>{if(el.dataset.dsReveal)return;el.dataset.dsReveal="1";el.classList.add("ds-universe-reveal");observer.observe(el);});
 const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add("ds-universe-visible");observer.unobserve(e.target);}}),{threshold:.08,rootMargin:"0px 0px -35px 0px"});
 revealTargets();
 new MutationObserver(revealTargets).observe(document.querySelector("#page-root")||document.body,{childList:true,subtree:true});
 // Gentle pointer parallax, only for a real mouse/trackpad.
 if(matchMedia("(hover:hover) and (pointer:fine)").matches){
  document.addEventListener("pointermove",e=>{const hero=document.querySelector(".cinema-hero");if(!hero)return;const r=hero.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom)return;hero.style.setProperty("--ds-pointer-x",((e.clientX-r.left)/r.width-.5).toFixed(3));hero.style.setProperty("--ds-pointer-y",((e.clientY-r.top)/r.height-.5).toFixed(3));},{passive:true});
  document.addEventListener("pointermove",e=>{const card=e.target.closest(".anime-card");if(!card)return;const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;card.style.setProperty("--ds-tilt-x",(x*7).toFixed(2)+"deg");card.style.setProperty("--ds-tilt-y",(y*-7).toFixed(2)+"deg");},{passive:true});
  document.addEventListener("pointerout",e=>{const card=e.target.closest(".anime-card");if(card&&!card.contains(e.relatedTarget)){card.style.setProperty("--ds-tilt-x","0deg");card.style.setProperty("--ds-tilt-y","0deg");}},{passive:true});
 }
 // Always render a visible Anime Universe. It does not depend on catalogue data arriving.
 const universe=document.querySelector("#ds-genre-universe");
 const filters=document.querySelector("#genre-filters");
 if(universe){
  const fallback=["Action","Adventure","Comedy","Drama","Fantasy","Romance","Sci-Fi","Isekai","Mystery","Thriller","Supernatural","Sports"];
  const labels={Action:"⚔",Adventure:"✦",Comedy:"☀",Drama:"◈",Fantasy:"✧",Romance:"♡","Sci-Fi":"⌁",Isekai:"◎",Mystery:"⌕",Thriller:"◉",Supernatural:"☾",Sports:"✧"};
  const build=()=>{
   const actual=filters?[...filters.querySelectorAll("[data-genre]")].map(b=>b.dataset.genre).filter(g=>!["All","My List"].includes(g)):[];
   const genres=actual.length?actual:fallback;
   universe.innerHTML=genres.map((g,i)=>'<button type="button" class="ds-universe-tile" data-universe-genre="'+g.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'" aria-pressed="false"><span class="ds-universe-symbol" aria-hidden="true">'+(labels[g]||"✦")+'</span><span class="ds-universe-name">'+g+'</span><small>ENTER WORLD <b>↗</b></small></button>').join("");
   universe.querySelectorAll("[data-universe-genre]").forEach(tile=>tile.addEventListener("click",()=>{
    const genre=tile.dataset.universeGenre;
    universe.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x===tile)));
    const matching=filters?.querySelector('[data-genre="'+CSS.escape(genre)+'"]');
    if(matching) matching.click();
    else {const search=document.querySelector("#catalogue-search");if(search){search.value=genre;search.dispatchEvent(new Event("input",{bubbles:true}));}}
    document.querySelector("#explore-grid")?.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"});
   }));
  };
  build();
  if(filters)new MutationObserver(()=>{const actual=[...filters.querySelectorAll("[data-genre]")].some(b=>!["All","My List"].includes(b.dataset.genre));if(actual)build();}).observe(filters,{childList:true,subtree:true});
 }
 // Touch devices get a short, visible 3D press response; no hover is required.
 document.addEventListener("pointerdown",e=>{
  if(e.pointerType!=="touch")return;
  const card=e.target.closest(".anime-card");if(!card)return;
  const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
  card.classList.add("ds-touch-active");
  card.style.setProperty("--ds-tilt-x",(x*5.5).toFixed(2)+"deg");
  card.style.setProperty("--ds-tilt-y",(y*-5.5).toFixed(2)+"deg");
 },{passive:true});
 const resetTouchCard=()=>document.querySelectorAll(".anime-card.ds-touch-active").forEach(card=>{
  card.classList.remove("ds-touch-active");card.style.setProperty("--ds-tilt-x","0deg");card.style.setProperty("--ds-tilt-y","0deg");
 });
 document.addEventListener("pointerup",()=>setTimeout(resetTouchCard,260),{passive:true});
 document.addEventListener("pointercancel",resetTouchCard,{passive:true});
 // Search sparks are visual only; the existing search/filter logic remains in charge.
 const search=document.querySelector("#catalogue-search"),wrap=document.querySelector(".explore-search");
 if(search&&wrap){search.addEventListener("input",()=>{wrap.classList.add("ds-search-awake");clearTimeout(wrap._dsTimer);wrap._dsTimer=setTimeout(()=>wrap.classList.remove("ds-search-awake"),650);const r=wrap.getBoundingClientRect();for(let i=0;i<5;i++){const p=document.createElement("i");p.className="ds-search-spark";p.style.left=(Math.max(8,Math.min(r.width-8,(search.selectionStart||1)*7+Math.random()*36)))+"px";p.style.top=(r.height/2+(Math.random()-.5)*22)+"px";p.style.setProperty("--ds-spark-x",((Math.random()-.5)*58)+"px");p.style.setProperty("--ds-spark-y",(-16-Math.random()*34)+"px");wrap.append(p);setTimeout(()=>p.remove(),700);}});}
 // Sound is explicitly opt-in; no autoplay. Tiny UI ticks only.
 let audio=null,soundOn=false;const toggle=document.createElement("button");toggle.className="ds-sound-toggle";toggle.type="button";toggle.setAttribute("aria-pressed","false");toggle.innerHTML='<span aria-hidden="true">◖</span><span>Sound off</span>';toggle.addEventListener("click",()=>{soundOn=!soundOn;toggle.setAttribute("aria-pressed",String(soundOn));toggle.lastElementChild.textContent=soundOn?"Sound on":"Sound off";if(soundOn)tick();});document.body.append(toggle);
 function tick(){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();if(audio.state==="suspended")audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type="sine";o.frequency.setValueAtTime(520,audio.currentTime);o.frequency.exponentialRampToValueAtTime(760,audio.currentTime+.045);g.gain.setValueAtTime(.0001,audio.currentTime);g.gain.exponentialRampToValueAtTime(.025,audio.currentTime+.008);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.075);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.08);}catch{}}
 document.addEventListener("click",e=>{if(soundOn&&e.target.closest("a,button"))tick();},{passive:true});
});
})();