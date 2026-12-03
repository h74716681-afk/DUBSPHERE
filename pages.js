const $=(s,r=document)=>r.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const page=document.body.dataset.page;
let user=null,isAdmin=false,toastTimer=null,playSession=null,heartbeat=null,video=null;
let catalogue=[],saved=new Set();
try{saved=new Set(JSON.parse(localStorage.getItem("dubsphere_my_list")||"[]"))}catch{}
function toast(message){const el=$("#toast");if(!el)return;el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3000);}
function fmt(sec){sec=Math.max(0,Number(sec)||0);return Math.floor(sec/60)+"m "+Math.floor(sec%60)+"s";}
function shell(){
 $("#site-header").innerHTML='<header class="topbar"><a class="brand" href="/" aria-label="DUBSPHERE home"><span class="brand-mark">D<span>✦</span></span><span>DUB<span>SPHERE</span></span></a><nav class="desktop-nav"><a href="/" '+(page==="home"?'class="active"':"")+'>Home</a><a href="/explore" '+(page==="explore"||page==="anime"?'class="active"':"")+'>Explore</a><a href="/account" '+(page==="account"?'class="active"':"")+'>Membership</a><a href="/team" '+(page==="team"?'class="active"':"")+'>Our Team</a></nav><div class="top-actions"><a class="header-link" href="/studio" id="studio-nav" hidden>Studio</a><a class="login-button" href="/account" id="header-account">Sign in <span>↗</span></a></div></header>';
 $("#site-footer").insertAdjacentHTML("beforebegin",'<nav class="mobile-dock" aria-label="Main navigation"><a href="/" '+(page==="home"?'class="active"':"")+'><span>⌂</span><small>Home</small></a><a href="/explore" '+(page==="explore"||page==="anime"?'class="active"':"")+'><span>⌕</span><small>Explore</small></a><a href="/explore?filter=my-list"><span>♡</span><small>My List</small></a><a href="/team" '+(page==="team"?'class="active"':"")+'><span>✦</span><small>Team</small></a><a href="/account" '+(page==="account"?'class="active"':"")+'><span>◉</span><small>Account</small></a></nav>');
 $("#site-footer").innerHTML='<footer><a class="brand" href="/"><span class="brand-mark">D<span>✦</span></span><span>DUB<span>SPHERE</span></span></a><p>Made for fans. Spoken in Hindi.</p><div><a href="/explore">Explore</a><a href="/account">Membership</a><a href="/team">Our Team</a><a href="mailto:saibhavsar893@gmail.com">Support</a></div><small>© '+new Date().getFullYear()+' DUBSPHERE. Fan-made platform.</small></footer>';
}
function welcomeIntro(){
 if(sessionStorage.getItem("dubsphere_intro_seen"))return;
 sessionStorage.setItem("dubsphere_intro_seen","1");
 const intro=document.createElement("div");intro.className="welcome-intro";intro.innerHTML='<div class="welcome-core"><span>D<span>✦</span></span><strong>DUBSPHERE</strong><small>ANIME · IN OUR VOICE</small></div>';
 document.body.appendChild(intro);requestAnimationFrame(()=>intro.classList.add("welcome-show"));
 setTimeout(()=>{intro.classList.add("welcome-hide");setTimeout(()=>intro.remove(),700);},1900);
}
function openLogin(){const m=$("#login-modal");m.hidden=false;m.classList.add("open");m.setAttribute("aria-hidden","false");}
function closeLogin(){const m=$("#login-modal");m.classList.remove("open");m.hidden=true;m.setAttribute("aria-hidden","true");}
async function googleCredential(response){
 try{const r=await fetch("/api/auth/google",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({credential:response.credential})});const d=await r.json();if(!r.ok)throw Error(d.error||"Sign in failed");user=d.user;closeLogin();toast("Welcome to DUBSPHERE, "+(user.display_name||"member")+"!");setTimeout(()=>location.reload(),250);}
 catch(e){toast(e.message);}
}
async function initAuth(){
 try{
  const [me,config]=await Promise.all([fetch("/api/me",{credentials:"same-origin"}),fetch("/api/config")]);
  if(me.ok){const d=await me.json();user=d.user;}
  const cfg=await config.json();
  if(user){$("#header-account").textContent=(user.display_name||"Account")+" ↗";$("#header-account").href="/account";
   try{const a=await fetch("/api/admin/status",{credentials:"same-origin"});const d=await a.json();isAdmin=!!d.is_admin;if(isAdmin)$("#studio-nav").hidden=false;}catch{}
  }
  if(cfg.googleClientId){
   const start=Date.now();const poll=()=>{if(window.google?.accounts?.id){google.accounts.id.initialize({client_id:cfg.googleClientId,callback:googleCredential,auto_select:false});google.accounts.id.renderButton($("#google-signin-button"),{type:"standard",theme:"filled_black",size:"large",shape:"rectangular",text:"continue_with",width:290});}
    else if(Date.now()-start<10000)setTimeout(poll,150);};poll();
  }
 }catch(e){console.error("Auth init",e);}
}
async function api(url,options={}){const r=await fetch(url,{credentials:"same-origin",...options});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||"Request failed");return d;}
function posterStyle(t){return t.poster_url?'style="background-image:url(&quot;'+esc(t.poster_url)+'&quot;)"':"";}
function card(t){return '<article class="anime-card"><a class="poster-card art-dynamic '+(t.poster_url?"has-poster":"")+'" '+posterStyle(t)+' href="/anime/'+encodeURIComponent(t.title)+'">'+(t.poster_url?"":'<span class="poster-number">DUBSPHERE ORIGINAL</span><span class="poster-art">映</span>')+'<span class="poster-status">VIEW TITLE ↗</span></a><div class="card-meta"><div><h3>'+esc(t.title)+'</h3><p>'+esc(t.genre||"Anime")+' · Hindi fan dub</p></div><button class="save-title-button '+(saved.has(t.title)?"is-saved":"")+'" data-save="'+esc(t.title)+'" aria-label="Save '+esc(t.title)+'">'+(saved.has(t.title)?"♥":"＋")+'</button></div></article>';}
function saveHandler(container){container.addEventListener("click",e=>{const b=e.target.closest("[data-save]");if(!b)return;e.preventDefault();const title=b.dataset.save;if(saved.has(title))saved.delete(title);else saved.add(title);localStorage.setItem("dubsphere_my_list",JSON.stringify([...saved]));b.classList.toggle("is-saved",saved.has(title));b.textContent=saved.has(title)?"♥":"＋";toast(saved.has(title)?"Added to My List":"Removed from My List");});}
async function loadTitles(admin=false){const d=await api(admin?"/api/admin/media/catalogue":"/api/media/catalogue");catalogue=d.titles||[];return catalogue;}
async function homePage(){const grid=$("#home-anime-grid");try{await loadTitles();grid.innerHTML=catalogue.slice(0,4).map(card).join("")||'<p class="empty-state">No anime has been published yet.</p>';saveHandler(grid);}catch(e){grid.innerHTML='<p class="empty-state">Could not load the anime library.</p>';}}
async function explorePage(){
 const grid=$("#explore-grid"),filters=$("#genre-filters"),search=$("#catalogue-search");let active=new URLSearchParams(location.search).get("filter")==="my-list"?"My List":"All";
 try{await loadTitles();const genres=[...new Set(catalogue.map(t=>String(t.genre||"").trim()).filter(Boolean))].sort();
 const render=()=>{const q=search.value.trim().toLowerCase();const items=catalogue.filter(t=>(active==="All"||(active==="My List"?saved.has(t.title):String(t.genre||"").trim()===active))&&[t.title,t.genre,t.description].some(v=>String(v||"").toLowerCase().includes(q)));grid.innerHTML=items.map(card).join("")||'<div class="empty-state"><strong>No anime found.</strong><p>Try a different search or filter.</p></div>';};
 const options=["All","My List",...genres];filters.innerHTML=options.map(g=>'<button class="filter '+(g===active?"active":"")+'" data-genre="'+esc(g)+'">'+(g==="All"?"All anime":g==="My List"?"♥ My List":esc(g))+'</button>').join("");
 filters.addEventListener("click",e=>{const b=e.target.closest("[data-genre]");if(!b)return;active=b.dataset.genre;filters.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));render();});
 search.addEventListener("input",render);saveHandler(grid);render();
 }catch(e){grid.innerHTML='<p class="empty-state">Could not load anime. Refresh and try again.</p>';}
}
async function animePage(){
 const root=$("#anime-detail-content");
 const title=decodeURIComponent(location.pathname.split("/").slice(2).join("/"));
 try{
  await loadTitles();
  const anime=catalogue.find(item=>item.title.toLowerCase()===title.toLowerCase());
  if(!anime){
   root.innerHTML='<div class="empty-state">Anime not found. <a href="/explore">Back to Explore</a></div>';
   return;
  }
  const poster=anime.poster_url?'<div class="anime-detail-poster has-poster" '+posterStyle(anime)+'></div>':'<div class="anime-detail-poster">映</div>';
  root.innerHTML=
   '<div class="anime-detail-layout">'+poster+
   '<div class="anime-detail-copy"><p class="eyebrow">DUBSPHERE / HINDI FAN DUB</p>'+
   '<h1>'+esc(anime.title)+'</h1><p class="detail-genre">'+esc(anime.genre||"Anime")+'</p>'+
   '<p class="detail-description">'+esc(anime.description||"A Hindi fan-dub title from DUBSPHERE.")+'</p>'+
   '<div class="detail-actions"><button class="primary-button" id="anime-start">Watch episodes ↗</button>'+
   '<button class="secondary-button" id="anime-save">'+(saved.has(anime.title)?"♥ Saved":"＋ My List")+'</button></div></div></div>'+
   '<section class="episode-section"><div class="section-heading"><div><p class="eyebrow">EPISODE GUIDE</p><h2>Seasons &amp; <em>episodes.</em></h2></div></div>'+
   '<div id="anime-episodes"><p class="empty-state">Loading seasons and episodes…</p></div></section>';
  $("#anime-start").onclick=()=>$("#anime-episodes").scrollIntoView({behavior:"smooth"});
  $("#anime-save").onclick=()=>{
   if(saved.has(anime.title))saved.delete(anime.title);else saved.add(anime.title);
   localStorage.setItem("dubsphere_my_list",JSON.stringify([...saved]));
   $("#anime-save").textContent=saved.has(anime.title)?"♥ Saved":"＋ My List";
  };
  const box=$("#anime-episodes");
  if(!user){
   box.innerHTML='<div class="empty-state">Sign in to browse and play episodes.<br><button class="primary-button" id="episode-signin">Sign in with Google</button></div>';
   $("#episode-signin").onclick=openLogin;
   return;
  }
  const epData=await api("/api/media/episodes?title="+encodeURIComponent(anime.title));
  const seasonData=await api("/api/media/seasons?title="+encodeURIComponent(anime.title));
  const seasons=seasonData.seasons||[];
  if(!seasons.length){box.innerHTML='<p class="empty-state">No seasons have been added yet.</p>';return;}
  box.innerHTML=seasons.map(season=>{
   const episodes=(epData.episodes||[]).filter(ep=>Number(ep.season_number)===Number(season.season_number));
   const episodeMarkup=episodes.map(ep=>
    '<a class="episode-card" href="/watch?title='+encodeURIComponent(anime.title)+'&episode='+encodeURIComponent(ep.id)+'">'+
    '<span class="episode-number">EP '+String(ep.episode_number).padStart(2,"0")+'</span>'+
    '<strong>'+esc(ep.episode_name||("Episode "+ep.episode_number))+'</strong><span>Play episode ↗</span></a>'
   ).join("");
   return '<section class="season-block"><h3 class="season-heading">Season '+season.season_number+
    (season.season_name?" · "+esc(season.season_name):"")+'</h3><div class="episode-grid">'+
    (episodeMarkup||'<p class="season-empty">Episodes coming soon.</p>')+'</div></section>';
  }).join("");
 }catch(e){
  root.innerHTML='<p class="empty-state">'+esc(e.message)+'</p>';
 }
}
async function renderEpisodeCredits(id){
 const target=$("#episode-credits");if(!target)return;
 try{const d=await api("/api/media/episodes/"+encodeURIComponent(id)+"/credits");const credits=d.credits||[];
  const voice=credits.filter(c=>c.credit_role==="Voice"),crew=credits.filter(c=>c.credit_role!=="Voice");
  const person=c=>'<div class="credit-person credit-voice-person">'+(c.character_avatar_url?'<img class="character-credit-avatar" src="'+esc(c.character_avatar_url)+'" alt="'+esc(c.character_name)+' character">':'<span class="credit-fallback character-credit-avatar">'+esc((c.character_name||"?").slice(0,1))+'</span>')+'<div class="credit-person-copy"><strong>'+esc(c.character_name)+'</strong><small>Character</small><span class="credit-dubber-line">'+(c.avatar_url?'<img class="member-credit-avatar" src="'+esc(c.avatar_url)+'" alt="">':'<span class="member-credit-avatar credit-fallback">'+esc((c.display_name||"?").slice(0,1))+'</span>')+'<span><b>'+esc(c.display_name||"Unassigned")+'</b><small>Hindi voice</small></span></span></div></div>';
  target.innerHTML=credits.length?'<section class="credits-panel"><p class="eyebrow">THE PEOPLE BEHIND THIS EPISODE</p><h2>Voice <em>cast.</em></h2><div class="credits-grid">'+voice.map(person).join("")+'</div>'+(crew.length?'<h3>Production team</h3><div class="credits-grid">'+crew.map(c=>'<div class="credit-person">'+(c.avatar_url?'<img src="'+esc(c.avatar_url)+'" alt="">':'<span class="credit-fallback">'+esc((c.display_name||"?").slice(0,1))+'</span>')+'<div><strong>'+esc(c.credit_role)+'</strong><small>'+esc(c.display_name||"Unassigned")+'</small></div></div>').join("")+'</div>':'')+'</section>':'<section class="credits-panel"><p class="eyebrow">EPISODE CREDITS</p><p>Credits will be added by the DUBSPHERE team.</p></section>';
 }catch(e){target.innerHTML='<p class="empty-state">Episode credits are not available.</p>';}
}
async function watchPage(){
 video=$("#watch-video");const params=new URLSearchParams(location.search),title=params.get("title")||"",id=params.get("episode")||"";
 $("#watch-back").href="/anime/"+encodeURIComponent(title);
 if(!user){$("#watch-message").textContent="Sign in is required to watch.";openLogin();return;}
 try{
  const d=await api("/api/media/episodes?title="+encodeURIComponent(title));const ep=(d.episodes||[]).find(x=>String(x.id)===id);
  if(!ep)throw Error("Episode not found or not published.");
  $("#watch-title").textContent=title;$("#watch-subtitle").textContent="Season "+ep.season_number+" · Episode "+ep.episode_number+(ep.episode_name?" — "+ep.episode_name:"");
  video.src=ep.video_url;$("#watch-message").textContent="Press play to start. Your trial timer starts with playback.";await renderEpisodeCredits(ep.id);
  const all=(d.episodes||[]).filter(x=>Number(x.season_number)===Number(ep.season_number));$("#watch-episodes").innerHTML=all.map(x=>'<a class="episode-card '+(x.id===ep.id?"current":"")+'" href="/watch?title='+encodeURIComponent(title)+'&episode='+encodeURIComponent(x.id)+'"><strong>Episode '+x.episode_number+'</strong><span>'+esc(x.episode_name||"")+'</span></a>').join("");
  async function stop(){if(heartbeat){clearInterval(heartbeat);heartbeat=null;}if(!playSession)return;const sid=playSession;playSession=null;try{const r=await api("/api/playback/stop",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId:sid})});if(r.trial_seconds_remaining!=null)$("#watch-trial").textContent="Trial remaining: "+fmt(r.trial_seconds_remaining);}catch{}}
  async function start(){if(playSession)return;try{const r=await api("/api/playback/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contentId:String(ep.id)})});playSession=r.session_id;if(r.trial_seconds_remaining!=null)$("#watch-trial").textContent="Trial remaining: "+fmt(r.trial_seconds_remaining);
   heartbeat=setInterval(async()=>{if(!playSession||video.paused)return;try{const b=await api("/api/playback/heartbeat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId:playSession})});if(b.trial_seconds_remaining!=null){$("#watch-trial").textContent="Trial remaining: "+fmt(b.trial_seconds_remaining);if(b.trial_seconds_remaining<=0){video.pause();video.currentTime=0;$("#watch-message").textContent="Your free trial has ended. Membership required.";}}}catch(e){video.pause();$("#watch-message").textContent=e.message;await stop();}},10000);
   }catch(e){video.pause();$("#watch-message").textContent=e.message;toast(e.message);}}
  video.addEventListener("play",start);video.addEventListener("pause",stop);video.addEventListener("ended",()=>{stop();$("#watch-message").textContent="Episode finished.";});
  window.addEventListener("pagehide",()=>{if(playSession){navigator.sendBeacon("/api/playback/stop",new Blob([JSON.stringify({sessionId:playSession})],{type:"application/json"}));}});
 }catch(e){$("#watch-message").textContent=e.message;}
}
async function teamPage(){
 const root=$("#team-content");if(!root)return;
 try{
  const d=await api("/api/team");const members=d.members||[];
  const roles=[...new Set(members.flatMap(m=>m.roles&&m.roles.length?m.roles:[m.role]))];
  root.innerHTML='<div class="team-tools"><input id="team-search" type="search" placeholder="Search members…"><select id="team-role"><option value="">All roles</option>'+roles.map(r=>'<option>'+esc(r)+'</option>').join("")+'</select></div><div class="team-grid" id="team-grid"></div>';
  const render=()=>{const q=$("#team-search").value.toLowerCase(),role=$("#team-role").value;const filtered=members.filter(m=>(!role||(m.roles&&m.roles.length?m.roles:[m.role]).includes(role))&&[m.display_name,...(m.roles||[m.role]),m.bio].some(v=>String(v||"").toLowerCase().includes(q)));$("#team-grid").innerHTML=filtered.map(m=>'<article class="team-card"><div class="team-avatar">'+(m.avatar_url?'<img src="'+esc(m.avatar_url)+'" alt="'+esc(m.display_name)+'">':'<span>'+esc(m.display_name.slice(0,1).toUpperCase())+'</span>')+'</div><p class="team-role">'+(m.roles&&m.roles.length?m.roles:[m.role]).map(esc).join(' · ')+'</p><h3>'+esc(m.display_name)+'</h3><p>'+esc(m.bio||"DUBSPHERE team member")+'</p></article>').join("")||'<p class="empty-state">No members match your search.</p>';};
  $("#team-search").addEventListener("input",render);$("#team-role").addEventListener("change",render);render();
 }catch(e){root.innerHTML='<p class="empty-state">'+esc(e.message)+'</p>';}
}
async function accountPage(){
 const root=$("#account-content");
 if(!user){
  root.innerHTML='<div class="account-panel"><h2>Sign in to view your account.</h2><p>Your trial and membership details are private to your account.</p><button class="primary-button" id="account-signin">Continue with Google ↗</button></div>';
  $("#account-signin").onclick=openLogin;
  return;
 }
 try{
  const data=await api("/api/account");
  const entitlement=data.entitlement||{};
  const member=data.user||user;
  const payments=data.payments||[];
  const paymentMarkup=payments.length?payments.map(p=>
   '<div class="payment-row"><span>'+new Date(p.created_at).toLocaleDateString()+'</span>'+
   '<strong>₹'+(Number(p.amount_paise||0)/100).toFixed(2)+'</strong>'+
   '<span>'+esc(p.status)+'</span></div>'
  ).join(""):'<p>No payment records yet.</p>';
  root.innerHTML=
   '<div class="account-grid"><section class="account-panel"><p class="eyebrow">MEMBER PROFILE</p>'+
   '<h2>'+esc(member.display_name||"DUBSPHERE member")+'</h2><p>'+esc(member.email||"")+'</p>'+
   '<a class="secondary-button" href="/explore">Browse anime ↗</a></section>'+
   '<section class="account-panel"><p class="eyebrow">YOUR ACCESS</p>'+
   '<h2>'+(entitlement.premium?"Premium active":"Free account")+'</h2>'+
   '<p>'+(entitlement.premium?"Access active until "+new Date(entitlement.expires_at).toLocaleDateString():"Trial remaining: "+fmt(entitlement.trial_seconds_remaining))+'</p>'+
   '<a class="primary-button" href="/">Explore membership ↗</a></section></div>'+
   '<section class="account-panel payment-panel"><p class="eyebrow">PAYMENT HISTORY</p><h2>Transactions</h2>'+
   paymentMarkup+'</section><button class="logout-button" id="account-logout">Sign out ↗</button>';
  $("#account-logout").onclick=async()=>{try{await api("/api/auth/logout",{method:"POST"});}catch{}location.href="/";};
 }catch(e){
  root.innerHTML='<p class="empty-state">'+esc(e.message)+'</p>';
 }
}
function formatStorageBytes(bytes){const n=Math.max(0,Number(bytes)||0);if(n<1024*1024)return (n/1024).toFixed(0)+" KB";if(n<1024*1024*1024)return (n/1024/1024).toFixed(1)+" MB";return (n/1024/1024/1024).toFixed(2)+" GB";}
async function refreshStoragePanel(){
 const total=$("#storage-total"),pools=$("#storage-pools"),fill=$("#storage-progress-fill");
 if(!total||!pools)return;
 total.textContent="Checking storage…";
 try{
  const d=await api("/api/admin/storage");
  total.textContent=formatStorageBytes(d.used_bytes)+" used · "+formatStorageBytes(d.free_bytes)+" free of "+formatStorageBytes(d.capacity_bytes);
  if(fill)fill.style.width=Math.min(100,Number(d.used_percent)||0)+"%";
  pools.innerHTML=(d.pools||[]).map(p=>'<div class="storage-pool-row"><div><strong>'+esc(p.name)+'</strong><small>'+formatStorageBytes(p.used_bytes)+' used · '+formatStorageBytes(p.free_bytes)+' free · '+p.object_count+' files</small></div><div class="storage-pool-track"><span style="width:'+Math.min(100,Number(p.used_percent)||0)+'%"></span></div></div>').join("");
  const btn=$("#refresh-storage");if(btn)btn.onclick=refreshStoragePanel;
 }catch(e){total.textContent="Storage status unavailable: "+e.message;}
}
async function studioPage(){
 const root=$("#studio-content");if(!user){root.innerHTML='<div class="account-panel"><h2>Administrator sign-in required.</h2><button class="primary-button" id="studio-signin">Sign in with Google</button></div>';$("#studio-signin").onclick=openLogin;return;}
 try{const status=await api("/api/admin/status");if(!status.is_admin){root.innerHTML='<p class="empty-state">This page is restricted to DUBSPHERE administrators.</p>';return;}isAdmin=true;
 await loadTitles(true);
 const memberRoles=["Owner","Admin","Manager","Editor","Dubber","Student","Sound Designer","Writer"];
 root.innerHTML='<section class="studio-card studio-wide storage-panel" id="studio-storage-panel"><div class="storage-panel-head"><div><p class="eyebrow">LIVE STORAGE MONITOR</p><h2>Video &amp; media storage</h2><p id="storage-total">Loading storage usage…</p></div><button type="button" class="secondary-button" id="refresh-storage">Refresh</button></div><div class="storage-overall-track"><span id="storage-progress-fill"></span></div><div id="storage-pools" class="storage-pools"></div></section><section class="studio-card studio-wide" id="team-admin-panel"><p class="eyebrow">00 / PEOPLE</p><h2>Team &amp; member management</h2><form id="team-member-form" class="team-admin-form"><input type="hidden" name="id"><div class="studio-two"><label>Member name<input name="display_name" required maxlength="100"></label><fieldset class="member-role-picker"><legend>Member roles <small>Select all that apply</small></legend><div class="member-role-options" id="member-role-options"></div></fieldset></div><div class="studio-two"><label>Email (optional)<input name="email" type="email"></label><label>Profile photo<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp"></label></div><label>About member<textarea name="bio" rows="2" maxlength="500"></textarea></label><label class="check-label"><input name="is_visible" type="checkbox" checked> Show in public team directory</label><div class="studio-two"><button class="primary-button">Save member</button><button type="button" class="secondary-button" id="team-member-reset">Clear form</button></div><small id="team-admin-status"></small></form><div id="team-admin-list" class="team-admin-list"></div></section><div class="studio-grid"><section class="studio-card"><p class="eyebrow">01 / LIBRARY</p><h2>Add or edit anime</h2><form id="studio-anime-form"><label>Anime title<input name="title" maxlength="160" required placeholder="Anime name"></label><label>Genre<input name="genre" maxlength="80" placeholder="Action, Fantasy…"></label><label>Description<textarea name="description" maxlength="700" rows="4"></textarea></label><label>Poster JPG / PNG / WebP<input name="poster" type="file" accept="image/jpeg,image/png,image/webp"></label><label class="check-label"><input name="is_published" type="checkbox" checked> Publish in catalogue</label><button class="primary-button wide">Save anime</button><small id="studio-anime-status"></small></form></section><section class="studio-card"><p class="eyebrow">02 / SEASONS</p><h2>Create a season</h2><form id="studio-season-form"><label>Anime<select name="title" required class="studio-anime-options"></select></label><label>Season number<input name="season_number" type="number" min="1" max="99" value="1" required></label><label>Season name<input name="season_name" maxlength="100" placeholder="Optional"></label><button class="secondary-button wide">Create season</button><small id="studio-season-status"></small></form></section><section class="studio-card studio-wide"><p class="eyebrow">03 / EPISODES</p><h2>Upload an episode</h2><form id="studio-episode-form"><label>Anime<select name="title" required class="studio-anime-options" id="studio-episode-anime"></select></label><label>Season<select name="season_number" required id="studio-episode-season" disabled><option value="">Choose anime first</option></select></label><div class="studio-two"><label>Episode number<input name="episode_number" type="number" min="1" max="999" required></label><label>Episode name<input name="episode_name" maxlength="120" placeholder="Optional"></label></div><div class="credit-editor"><div class="credit-editor-head"><strong>Episode credits</strong><button type="button" class="secondary-button" id="add-credit-row">+ Add credit</button></div><p>Choose a character or task, then assign the member and role.</p><div id="credit-rows"></div></div><label>Video file MP4 / WebM / MOV<input name="video" type="file" accept="video/mp4,video/webm,video/quicktime" required></label><label class="check-label"><input name="is_published" type="checkbox" checked> Publish after upload</label><div class="upload-progress"><div id="studio-upload-progress"></div></div><button class="primary-button wide" id="studio-upload-button">Upload episode</button><small id="studio-episode-status">Maximum file size: 2 GB. Uploads go directly from your browser to DUBSPHERE storage.</small></form></section></div><section class="studio-library"><p class="eyebrow">YOUR CATALOGUE</p><h2>Manage titles</h2><div id="studio-title-list"></div></section>';
 $("#member-role-options").innerHTML=memberRoles.map(r=>{const safe=esc(r);return '<label class="member-role-option"><input type="checkbox" name="roles" value="'+safe+'"> <span>'+safe+'</span></label>';}).join("");
 await refreshStoragePanel();await loadAdminTeam();addCreditRow();$("#add-credit-row").onclick=()=>addCreditRow();$("#team-member-form").onsubmit=saveTeamMember;$("#team-member-reset").onclick=resetTeamMemberForm;renderAdminTeam();const opts='<option value="">Choose anime</option>'+catalogue.map(t=>'<option value="'+esc(t.title)+'">'+esc(t.title)+'</option>').join("");root.querySelectorAll(".studio-anime-options").forEach(s=>s.innerHTML=opts);
 $("#studio-anime-form").onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,st=$("#studio-anime-status");st.textContent="Saving…";const fd=new FormData(f);fd.set("is_published",String(f.elements.is_published.checked));try{await api("/api/admin/media/titles",{method:"POST",body:fd});st.textContent="Anime saved.";f.reset();await refreshStoragePanel();await refreshStudioTitles();}catch(e){st.textContent=e.message;}};
 $("#studio-season-form").onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,st=$("#studio-season-status");try{await api("/api/admin/media/seasons",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(f)))});st.textContent="Season created.";await loadStudioSeasons();}catch(e){st.textContent=e.message;}};
 $("#studio-episode-anime").onchange=loadStudioSeasons;
 $("#studio-episode-form").onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,st=$("#studio-episode-status"),btn=$("#studio-upload-button"),bar=$("#studio-upload-progress"),file=f.elements.video.files[0];if(!file){st.textContent="Select a video file.";return;}const maxBytes=2*1024*1024*1024;if(file.size>maxBytes){st.textContent="Video must be 2 GB or smaller.";return;}btn.disabled=true;bar.style.width="0";st.textContent="Preparing secure upload…";try{const metadata={title:f.elements.title.value,season_number:f.elements.season_number.value,episode_number:f.elements.episode_number.value,episode_name:f.elements.episode_name.value,is_published:f.elements.is_published.checked,file_type:file.type,file_size:file.size};const intent=await api("/api/admin/media/upload-intent",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(metadata)});st.textContent="Uploading directly to "+(intent.storage_name||"DUBSPHERE storage")+"…";await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("PUT",intent.upload_url);Object.entries(intent.headers||{}).forEach(([k,v])=>xhr.setRequestHeader(k,v));xhr.upload.onprogress=e=>{if(e.lengthComputable)bar.style.width=Math.round(e.loaded/e.total*100)+"%";};xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error("Storage upload failed ("+xhr.status+"). Try again."));xhr.onerror=()=>reject(new Error("Storage connection failed. Check your connection and retry."));xhr.send(file);});st.textContent="Verifying upload…";const d=await api("/api/admin/media/upload-finalize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({upload_id:intent.upload_id})});const credits=await readCreditRows(d.episode.id);if(credits.length)await api("/api/admin/media/episodes/"+encodeURIComponent(d.episode.id)+"/credits",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({credits})});st.textContent="Episode uploaded"+(credits.length?" and credits saved.":".");await refreshStoragePanel();f.reset();$("#credit-rows").innerHTML="";addCreditRow();$("#studio-episode-season").innerHTML='<option value="">Choose anime first</option>';$("#studio-episode-season").disabled=true;}catch(err){st.textContent=err.message||"Upload failed.";}finally{btn.disabled=false;}};
 await refreshStudioTitles();
 }catch(e){root.innerHTML='<p class="empty-state">'+esc(e.message)+'</p>';}
}
let adminTeam=[];
async function loadAdminTeam(){const d=await api("/api/admin/team");adminTeam=d.members||[];}
function resetTeamMemberForm(){const f=$("#team-member-form");f.reset();f.elements.id.value="";$("#team-admin-status").textContent="";}
async function saveTeamMember(ev){ev.preventDefault();const f=ev.currentTarget,st=$("#team-admin-status");st.textContent="Saving…";const fd=new FormData(f);fd.set("is_visible",String(f.elements.is_visible.checked));try{await api("/api/admin/team",{method:"POST",body:fd});st.textContent="Member saved.";await refreshStoragePanel();resetTeamMemberForm();await loadAdminTeam();renderAdminTeam();}catch(e){st.textContent=e.message;}}
function renderAdminTeam(){const list=$("#team-admin-list");if(!list)return;list.innerHTML=adminTeam.map(m=>'<div class="team-admin-row"><div class="team-admin-avatar">'+(m.avatar_url?'<img src="'+esc(m.avatar_url)+'" alt="">':esc(m.display_name.slice(0,1)))+'</div><div><strong>'+esc(m.display_name)+'</strong><small>'+esc((m.roles&&m.roles.length?m.roles:[m.role]).join(' · '))+(m.email?' · '+esc(m.email):'')+'</small></div><button class="secondary-button" data-edit-member="'+m.id+'">Edit</button><button class="danger-button" data-delete-member="'+m.id+'">Delete</button></div>').join("")||'<p>No team members added yet.</p>';list.onclick=async ev=>{const edit=ev.target.closest("[data-edit-member]"),del=ev.target.closest("[data-delete-member]");if(edit){const m=adminTeam.find(x=>x.id===edit.dataset.editMember),f=$("#team-member-form");f.elements.id.value=m.id;f.elements.display_name.value=m.display_name;f.querySelectorAll('input[name="roles"]').forEach(x=>x.checked=(m.roles&&m.roles.length?m.roles:[m.role]).includes(x.value));f.elements.email.value=m.email||"";f.elements.bio.value=m.bio||"";f.elements.is_visible.checked=m.is_visible;$("#team-admin-panel").scrollIntoView({behavior:"smooth"});}if(del&&confirm("Delete this team profile? Episode credits will keep their text but become unassigned.")){try{await api("/api/admin/team/"+del.dataset.deleteMember,{method:"DELETE"});await loadAdminTeam();renderAdminTeam();}catch(e){toast(e.message);}}};}
function addCreditRow(){const root=$("#credit-rows");if(!root)return;const row=document.createElement("div");row.className="credit-edit-row";row.innerHTML='<div class="credit-character-fields"><input class="credit-character" maxlength="100" placeholder="Character / task (e.g. Naruto)" required><label class="character-photo-pick">Character photo<input class="credit-character-photo" type="file" accept="image/jpeg,image/png,image/webp"></label></div><select class="credit-member"><option value="">Choose member</option>'+adminTeam.map(m=>'<option value="'+m.id+'">'+esc(m.display_name)+' · '+esc(m.role)+'</option>').join("")+'</select><select class="credit-role"><option>Voice</option><option>Editor</option><option>Director</option><option>Sound Design</option><option>Script</option><option>Mixing</option><option>Other</option></select><button type="button" class="danger-button credit-remove">×</button>';row.querySelector(".credit-remove").onclick=()=>row.remove();root.appendChild(row);}
async function readCreditRows(episodeId){const rows=[...document.querySelectorAll(".credit-edit-row")];const credits=[];for(const r of rows){const character_name=r.querySelector(".credit-character").value.trim();if(!character_name)continue;let character_avatar_key=null;const photo=r.querySelector(".credit-character-photo").files[0];if(photo){const fd=new FormData();fd.append("photo",photo);const uploaded=await api("/api/admin/media/episodes/"+encodeURIComponent(episodeId)+"/character-photo",{method:"POST",body:fd});character_avatar_key=uploaded.key;}credits.push({character_name,character_avatar_key,member_id:r.querySelector(".credit-member").value||null,credit_role:r.querySelector(".credit-role").value});}return credits;}
async function refreshStudioTitles(){await loadTitles(true);const opts='<option value="">Choose anime</option>'+catalogue.map(t=>'<option value="'+esc(t.title)+'">'+esc(t.title)+'</option>').join("");document.querySelectorAll(".studio-anime-options").forEach(s=>{const v=s.value;s.innerHTML=opts;s.value=v;});const list=$("#studio-title-list");if(list)list.innerHTML=catalogue.map(t=>'<div class="studio-title-row"><div><strong>'+esc(t.title)+'</strong><small>'+esc(t.genre||"Anime")+'</small></div><button class="danger-button" data-delete-title="'+esc(t.title)+'">Delete anime</button></div>').join("")||'<p>No anime added yet.</p>';if(list)list.onclick=async e=>{const b=e.target.closest("[data-delete-title]");if(!b||!confirm('Delete "'+b.dataset.deleteTitle+'" and all its seasons and episodes?'))return;try{await api("/api/admin/media/titles",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:b.dataset.deleteTitle})});toast("Anime deleted.");await refreshStudioTitles();}catch(err){toast(err.message);}};}
async function loadStudioSeasons(){const title=$("#studio-episode-anime").value,select=$("#studio-episode-season");select.disabled=true;select.innerHTML='<option value="">Loading seasons…</option>';if(!title){select.innerHTML='<option value="">Choose anime first</option>';return;}try{const d=await api("/api/admin/media/seasons?title="+encodeURIComponent(title));select.innerHTML='<option value="">Choose season</option>'+(d.seasons||[]).map(s=>'<option value="'+s.season_number+'">Season '+s.season_number+(s.season_name?" · "+esc(s.season_name):"")+'</option>').join("");select.disabled=!d.seasons?.length;}catch(e){select.innerHTML='<option value="">'+esc(e.message)+'</option>';}}
document.addEventListener("DOMContentLoaded",async()=>{shell();welcomeIntro();$("#login-close").onclick=closeLogin;$("#login-modal").addEventListener("click",e=>{if(e.target.id==="login-modal")closeLogin();});await initAuth();if(page==="home")homePage();if(page==="explore")explorePage();if(page==="anime")animePage();if(page==="watch")watchPage();if(page==="account")accountPage();if(page==="team")teamPage();if(page==="studio")studioPage();document.addEventListener("keydown",e=>{if(e.key==="Escape")closeLogin();});});

/* Cinematic home and refreshed catalogue rendering */
async function homePage(){const grid=$("#home-anime-grid");try{await loadTitles();const featured=catalogue[0],title=$("#home-featured-title"),desc=$("#home-featured-description"),label=$("#home-featured-label"),art=$("#home-featured-art"),cta=$("#home-featured-watch"),count=$("#home-library-count");if(count)count.textContent=String(catalogue.length).padStart(2,"0")+" TITLES IN THE LIBRARY";if(featured){if(title)title.textContent=featured.title;if(desc)desc.textContent=featured.description||"Discover "+featured.title+" in the DUBSPHERE Hindi fan-dub library.";if(label)label.textContent=(featured.genre||"HINDI FAN-DUB")+" / FEATURED TITLE";if(art&&featured.poster_url)art.style.backgroundImage='linear-gradient(90deg,#09090b 0%,#09090b30 70%),linear-gradient(0deg,#09090b99,transparent 55%),url("'+String(featured.poster_url).replace(/["\\\\]/g,"")+'")';if(cta){cta.href="/anime/"+encodeURIComponent(featured.title);cta.innerHTML='View anime <span>↗</span>';}}else{if(title)title.innerHTML='Anime.<br><em>In our voice.</em>';if(art)art.classList.add("no-featured-art");}grid.innerHTML=catalogue.slice(0,8).map(card).join("")||'<div class="empty-state"><strong>The library is getting ready.</strong><p>New Hindi fan-dub titles will appear here after they are published.</p></div>';saveHandler(grid);}catch(e){grid.innerHTML='<p class="empty-state">Could not load the anime library.</p>';}}
async function explorePage(){const grid=$("#explore-grid"),filters=$("#genre-filters"),search=$("#catalogue-search"),count=$("#explore-count");let active=new URLSearchParams(location.search).get("filter")==="my-list"?"My List":"All";try{await loadTitles();const genres=[...new Set(catalogue.map(t=>String(t.genre||"").trim()).filter(Boolean))].sort();if(count)count.textContent=String(catalogue.length).padStart(2,"0");const render=()=>{const q=search.value.trim().toLowerCase();const items=catalogue.filter(t=>(active==="All"||(active==="My List"?saved.has(t.title):String(t.genre||"").trim()===active))&&[t.title,t.genre,t.description].some(v=>String(v||"").toLowerCase().includes(q)));grid.innerHTML=items.map(card).join("")||'<div class="empty-state"><strong>No titles found.</strong><p>Try another search or select a different filter.</p></div>';};const options=["All","My List",...genres];filters.innerHTML=options.map(g=>'<button class="filter '+(g===active?"active":"")+'" data-genre="'+esc(g)+'">'+(g==="All"?"All anime":g==="My List"?"♥ My List":esc(g))+'</button>').join("");filters.addEventListener("click",e=>{const b=e.target.closest("[data-genre]");if(!b)return;active=b.dataset.genre;filters.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));render();});search.addEventListener("input",render);saveHandler(grid);render();}catch(e){grid.innerHTML='<p class="empty-state">Could not load anime. Refresh and try again.</p>';}}
