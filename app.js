const titles=[
 {id:1,title:"Crimson Horizon",genre:"Action",type:"Original concept",status:"Coming soon",art:"紅",className:"art-crimson",description:"A sample catalogue entry showing how DUBSPHERE titles will be presented. Replace this placeholder with a cleared Hindi fan-dub release.",year:"—",audio:"Hindi fan dub"},
 {id:2,title:"Dreambound",genre:"Fantasy",type:"Original concept",status:"Coming soon",art:"夢",className:"art-dream",description:"A fantasy placeholder for the catalogue layout. Episode details, credits, and playback will be added when the title is ready and authorized.",year:"—",audio:"Hindi fan dub"},
 {id:3,title:"Echoes After Dark",genre:"Mystery",type:"Original concept",status:"Coming soon",art:"夜",className:"art-night",description:"A mystery placeholder. The final page will show synopsis, season and episode lists, voice cast, and release information.",year:"—",audio:"Hindi fan dub"},
 {id:4,title:"The Last Ember",genre:"Drama",type:"Original concept",status:"Coming soon",art:"炎",className:"art-ember",description:"A drama placeholder demonstrating the DUBSPHERE title detail experience. No video is available in this preview.",year:"—",audio:"Hindi fan dub"}
];
const grid=document.querySelector("#anime-grid");
const filters=document.querySelector("#filters");
const searchPanel=document.querySelector("#search-panel");
const searchInput=document.querySelector("#search-input");
const toast=document.querySelector("#toast");
let activeFilter="All";
let toastTimer;
function notify(message){toast.textContent=message;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),2800);}
function renderTitles(){
 const query=(searchInput?.value||"").trim().toLowerCase();
 const visible=titles.filter(t=>(activeFilter==="All"||t.genre===activeFilter)&&(!query||[t.title,t.genre,t.type].join(" ").toLowerCase().includes(query)));
 grid.innerHTML=visible.map(t=>`<article class="anime-card" data-id="${t.id}">
  <button class="poster-card ${t.className}" data-open="${t.id}" aria-label="View ${t.title}">
   <span class="poster-number">DS / 0${t.id}</span><span class="poster-art">${t.art}</span><span class="poster-caption">DUBSPHERE PREVIEW TITLE</span><span class="poster-status">COMING SOON</span>
  </button>
  <div class="card-meta"><div><h3>${t.title}</h3><p>${t.genre} · Hindi fan dub</p></div><span class="quality-tag">SOON</span></div>
 </article>`).join("");
 if(!visible.length)grid.innerHTML='<p class="empty-state">No titles match your search.</p>';
}
function openModal(id){const modal=document.querySelector(id);modal.classList.add("open");modal.setAttribute("aria-hidden","false");document.body.classList.add("modal-open");}
function closeModals(){document.querySelectorAll(".modal-backdrop").forEach(m=>{m.classList.remove("open");m.setAttribute("aria-hidden","true");});document.body.classList.remove("modal-open");}
grid.addEventListener("click",e=>{const button=e.target.closest("[data-open]");if(!button)return;const t=titles.find(x=>x.id===Number(button.dataset.open));if(!t)return;selectedTitle=t;document.querySelector("#detail-art").className="detail-art "+t.className;document.querySelector("#detail-art").textContent=t.art;document.querySelector("#detail-category").textContent=t.genre+" / "+t.type;document.querySelector("#detail-title").textContent=t.title;document.querySelector("#detail-description").textContent=t.description;document.querySelector("#detail-meta").textContent=t.audio+" · "+t.status;t.videoUrl=null;t.contentId=null;t.playerTitle=null;loadEpisodes(t);openModal("#detail-modal");});
filters.addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;filters.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));renderTitles();});
document.querySelector("#search-toggle").addEventListener("click",()=>{searchPanel.classList.add("open");searchInput.focus();});
document.querySelector("#search-close").addEventListener("click",()=>{searchPanel.classList.remove("open");searchInput.value="";renderTitles();});
searchInput.addEventListener("input",renderTitles);

let currentUser=null;
let accountInfo=null;
let accountMenu=null;
function ensureAccountMenu(){
 if(accountMenu)return accountMenu;
 accountMenu=document.createElement("div");
 accountMenu.id="account-menu";
 accountMenu.className="account-menu";
 accountMenu.hidden=true;
 accountMenu.innerHTML='<div class="account-menu-head"><strong id="account-menu-name"></strong><span id="account-menu-email"></span></div><div class="account-menu-section"><span class="account-menu-label">MEMBERSHIP</span><strong id="account-menu-plan">Checking…</strong><small id="account-menu-trial"></small></div><div class="account-menu-section"><span class="account-menu-label">PAYMENTS</span><small id="account-menu-payments">Loading payment history…</small></div><button type="button" class="account-admin" id="account-admin" hidden>Admin · Upload episode <span>↗</span></button><button type="button" class="account-logout" id="account-logout">Log out <span>↗</span></button>';
 document.querySelector(".top-actions").appendChild(accountMenu);
 accountMenu.querySelector("#account-logout").addEventListener("click",logoutUser);
 accountMenu.querySelector("#account-admin").addEventListener("click",()=>{accountMenu.hidden=true;openModal("#admin-modal");});
 return accountMenu;
}
function updateAuthUI(){
 const button=document.querySelector("#login-open");
 if(currentUser){
  button.textContent=currentUser.display_name||currentUser.email;
  button.title="Open account menu";
  button.setAttribute("aria-expanded",String(Boolean(accountMenu&&!accountMenu.hidden)));
  const menu=ensureAccountMenu();
  menu.querySelector("#account-menu-name").textContent=currentUser.display_name||"DUBSPHERE member";
  menu.querySelector("#account-menu-email").textContent=currentUser.email||"";
  if(accountInfo){
   const ent=accountInfo.entitlement||{};
   menu.querySelector("#account-menu-plan").textContent=ent.premium?"Premium active":"Free account";
   menu.querySelector("#account-menu-trial").textContent=ent.premium&&ent.expires_at?("Access until "+new Date(ent.expires_at).toLocaleDateString()):("Trial remaining: "+formatDuration(ent.trial_seconds_remaining??1800));
   const payments=accountInfo.payments||[];
   menu.querySelector("#account-menu-payments").textContent=payments.length?payments.map(p=>(p.currency||"INR")+" "+(Number(p.amount_paise||0)/100).toFixed(2)+" · "+p.status).join(" | "):"No payment records yet";
  }
 }else{
  button.innerHTML='Sign in <span>↗</span>';
  button.title="Sign in with Google";
  button.removeAttribute("aria-expanded");
  if(accountMenu)accountMenu.hidden=true;
 }
}
function formatDuration(seconds){
 const s=Math.max(0,Number(seconds)||0);
 return Math.floor(s/60)+" min "+(s%60)+" sec";
}
async function loadAccountInfo(){
 try{
  const response=await fetch("/api/account",{credentials:"same-origin"});
  if(response.ok){accountInfo=await response.json();updateAuthUI();}
 }catch(error){console.error("Account details could not load",error);}
}
async function logoutUser(){
 try{
  const response=await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin"});
  if(!response.ok)throw new Error("Logout failed");
  currentUser=null;accountInfo=null;updateAuthUI();notify("You have signed out.");
 }catch{notify("Could not sign out. Try again.");}
}
async function handleGoogleCredential(response){
 try{
  const result=await fetch("/api/auth/google",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({credential:response.credential})});
  const data=await result.json();
  if(!result.ok)throw new Error(data.error||"Google sign-in failed");
  currentUser=data.user;updateAuthUI();closeModals();notify("Welcome to DUBSPHERE, "+(currentUser.display_name||"member")+"!");
 }catch(error){notify(error.message||"Sign-in failed. Please try again.");}
}
async function initializeAuth(){
 try{
  const configResponse=await fetch("/api/config");
  const config=await configResponse.json();
  if(!config.googleClientId){notify("Google sign-in is not configured.");return;}
  const started=Date.now();
  const waitForGoogle=()=>{
   if(window.google&&window.google.accounts&&window.google.accounts.id){
    window.google.accounts.id.initialize({client_id:config.googleClientId,callback:handleGoogleCredential,auto_select:false});
    window.google.accounts.id.renderButton(document.querySelector("#google-signin-button"),{type:"standard",theme:"filled_black",size:"large",shape:"rectangular",text:"continue_with",width:300});
   }else if(Date.now()-started<10000){setTimeout(waitForGoogle,150);}
   else{notify("Google sign-in could not load. Check your connection.");}
  };
  waitForGoogle();
  const me=await fetch("/api/me",{credentials:"same-origin"});
  if(me.ok){const data=await me.json();currentUser=data.user;updateAuthUI();}
 }catch(error){console.error("Auth initialization failed",error);}
}
document.querySelector("#login-open").addEventListener("click",async()=>{
 if(!currentUser){openModal("#login-modal");return;}
 const menu=ensureAccountMenu();
 menu.hidden=!menu.hidden;
 document.querySelector("#login-open").setAttribute("aria-expanded",String(!menu.hidden));
 if(!menu.hidden&&!accountInfo)await loadAccountInfo();
 if(!menu.hidden){try{const r=await fetch("/api/admin/status",{credentials:"same-origin"});const d=await r.json();menu.querySelector("#account-admin").hidden=!d.is_admin;}catch{menu.querySelector("#account-admin").hidden=true;}}
});
document.addEventListener("click",event=>{
 if(!accountMenu||accountMenu.hidden)return;
 if(!event.target.closest("#account-menu")&&!event.target.closest("#login-open")){
  accountMenu.hidden=true;
  document.querySelector("#login-open").setAttribute("aria-expanded","false");
 }
});

document.querySelector("#hero-explore").addEventListener("click",()=>document.querySelector("#explore").scrollIntoView({behavior:"smooth"}));
document.querySelector("#view-all").addEventListener("click",()=>{activeFilter="All";filters.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x.dataset.filter==="All"));renderTitles();});
document.querySelector("#join-button").addEventListener("click",()=>{openModal("#login-modal");notify("Membership checkout is not connected in this preview.");});

let selectedTitle=null;
let availableEpisodes=[];
async function loadEpisodes(title){
 const list=document.querySelector("#episode-list");list.textContent="Loading episodes…";
 try{
  const response=await fetch("/api/media/episodes?title="+encodeURIComponent(title.title),{credentials:"same-origin"});
  if(!response.ok)throw new Error("Episodes unavailable");
  const data=await response.json();availableEpisodes=data.episodes||[];list.innerHTML="";
  if(!availableEpisodes.length){list.textContent="No episodes uploaded yet.";return;}
  availableEpisodes.forEach(ep=>{const button=document.createElement("button");button.type="button";button.className="episode-choice";button.dataset.episodeId=ep.id;button.textContent="S"+ep.season_number+" · E"+ep.episode_number+(ep.episode_name?" — "+ep.episode_name:"");list.appendChild(button);});
 }catch{list.textContent="Sign in to load available episodes.";}
}
document.querySelector("#episode-list").addEventListener("click",event=>{
 const button=event.target.closest("[data-episode-id]");if(!button)return;
 const episode=availableEpisodes.find(item=>item.id===button.dataset.episodeId);if(!episode)return;
 selectedTitle.videoUrl=episode.video_url;selectedTitle.contentId=episode.id;
 selectedTitle.playerTitle=selectedTitle.title+" · S"+episode.season_number+" E"+episode.episode_number;
 showPlayer();
});
let playbackSessionId=null;
let heartbeatTimer=null;
let authorizingPlayback=false;
const playerModal=document.querySelector("#player-modal");
const video=document.querySelector("#dub-video");
function showPlayer(){
 if(!currentUser){closeModals();openModal("#login-modal");notify("Sign in before watching.");return;}
 if(!selectedTitle)return;
 document.querySelector("#player-title").textContent=selectedTitle.playerTitle||selectedTitle.title;
 document.querySelector("#player-trial").textContent="";
 document.querySelector("#player-message").textContent=selectedTitle.videoUrl?"Ready to play. Trial starts when playback begins.":"No episode video has been uploaded for this title yet.";
 video.pause();video.removeAttribute("src");video.load();
 if(selectedTitle.videoUrl){video.src=selectedTitle.videoUrl;document.querySelector("#player-message").textContent="Press play to start your episode and trial.";}
 playerModal.classList.add("open");playerModal.setAttribute("aria-hidden","false");document.body.classList.add("modal-open");closeModals();
}
async function stopPlayback(){
 if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null;}
 if(!playbackSessionId)return;
 const id=playbackSessionId;playbackSessionId=null;
 try{
  const response=await fetch("/api/playback/stop",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({sessionId:id})});
  if(response.ok){const data=await response.json();if(data.trial_seconds_remaining!==null&&data.trial_seconds_remaining!==undefined){document.querySelector("#player-trial").textContent="Trial remaining: "+formatDuration(data.trial_seconds_remaining);}await loadAccountInfo();}
 }catch(error){console.error("Could not stop playback session",error);}
}
async function beginPlayback(){
 if(authorizingPlayback||playbackSessionId||!selectedTitle?.videoUrl)return;
 authorizingPlayback=true;video.pause();
 try{
  const response=await fetch("/api/playback/start",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({contentId:String(selectedTitle.contentId||selectedTitle.id)})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Playback could not start");
  playbackSessionId=data.session_id;
  document.querySelector("#player-message").textContent="Playing · Hindi fan dub";
  if(data.trial_seconds_remaining!==null&&data.trial_seconds_remaining!==undefined)document.querySelector("#player-trial").textContent="Trial remaining: "+formatDuration(data.trial_seconds_remaining);
  await video.play();
  heartbeatTimer=setInterval(async()=>{
   if(!playbackSessionId||video.paused)return;
   try{
    const beat=await fetch("/api/playback/heartbeat",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({sessionId:playbackSessionId})});
    const result=await beat.json();
    if(!beat.ok)throw new Error(result.error||"Playback session expired");
    if(result.trial_seconds_remaining!==null&&result.trial_seconds_remaining!==undefined){
     document.querySelector("#player-trial").textContent="Trial remaining: "+formatDuration(result.trial_seconds_remaining);
     if(result.trial_seconds_remaining<=0){video.pause();video.currentTime=0;notify("Your free trial has ended. Membership required.");}
    }
    loadAccountInfo();
   }catch(error){video.pause();notify(error.message);await stopPlayback();}
  },10000);
 }catch(error){document.querySelector("#player-message").textContent=error.message;notify(error.message);}
 finally{authorizingPlayback=false;}
}
video.addEventListener("play",()=>{if(!playbackSessionId&&!authorizingPlayback)beginPlayback();});
video.addEventListener("pause",()=>{if(playbackSessionId)stopPlayback();});
video.addEventListener("ended",()=>{stopPlayback();document.querySelector("#player-message").textContent="Episode finished.";});
document.querySelector("#player-close").addEventListener("click",async()=>{video.pause();await stopPlayback();playerModal.classList.remove("open");playerModal.setAttribute("aria-hidden","true");document.body.classList.remove("modal-open");});
document.querySelector("#detail-watch").addEventListener("click",showPlayer);

const uploadForm=document.querySelector("#episode-upload-form");
if(uploadForm){
 uploadForm.addEventListener("submit",event=>{
  event.preventDefault();
  const submit=document.querySelector("#upload-submit");
  const status=document.querySelector("#upload-status");
  const bar=document.querySelector("#upload-progress-bar");
  const data=new FormData(uploadForm);
  data.set("is_published",String(uploadForm.elements.is_published.checked));
  submit.disabled=true;status.textContent="Uploading video…";bar.style.width="0%";
  const xhr=new XMLHttpRequest();xhr.open("POST","/api/admin/media/upload");xhr.withCredentials=true;
  xhr.upload.onprogress=e=>{if(e.lengthComputable){const pct=Math.round(e.loaded/e.total*100);bar.style.width=pct+"%";status.textContent="Uploading… "+pct+"%";}};
  xhr.onload=()=>{submit.disabled=false;let result={};try{result=JSON.parse(xhr.responseText);}catch{}
   if(xhr.status>=200&&xhr.status<300){status.textContent="Uploaded: "+result.episode.title+" · S"+result.episode.season_number+" E"+result.episode.episode_number;notify("Episode uploaded successfully.");uploadForm.reset();bar.style.width="100%";}
   else{status.textContent=result.error||"Upload failed. Try again.";notify(status.textContent);}
  };
  xhr.onerror=()=>{submit.disabled=false;status.textContent="Network error. Check your connection and retry.";};xhr.send(data);
 });
}



document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",closeModals));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModals();}));
document.querySelector("#search-toggle").setAttribute("aria-label","Search titles");
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeModals();searchPanel.classList.remove("open");}});
document.querySelector("#year").textContent=new Date().getFullYear();
renderTitles();
initializeAuth();
