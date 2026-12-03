let titles=[];
const grid=document.querySelector("#anime-grid");
const filters=document.querySelector("#filters");
const searchPanel=document.querySelector("#search-panel");
const searchInput=document.querySelector("#search-input");
const toast=document.querySelector("#toast");
let activeFilter="All";
let savedTitles=new Set();
try{savedTitles=new Set(JSON.parse(localStorage.getItem("dubsphere_my_list")||"[]"))}catch{savedTitles=new Set();}
let toastTimer;
let isAdmin=false;
function notify(message){toast.textContent=message;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),2800);}
function renderFilters(){
 const genres=[...new Set(titles.map(t=>String(t.genre||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const options=[{label:"All anime",value:"All"},{label:"My List ("+savedTitles.size+")",value:"My List"},...genres.map(genre=>({label:genre,value:genre}))];
 if(activeFilter!=="All"&&activeFilter!=="My List"&&!genres.includes(activeFilter))activeFilter="All";
 filters.innerHTML=options.map(option=>'<button class="filter '+(activeFilter===option.value?"active":"")+'" data-filter="'+escapeHtml(option.value)+'">'+escapeHtml(option.label)+'</button>').join("");
}
function renderTitles(){
 const query=(searchInput?.value||"").trim().toLowerCase();
 const visible=titles.filter(t=>{
  const matchesQuery=[t.title,t.genre,t.description].some(value=>String(value||"").toLowerCase().includes(query));
  const matchesFilter=activeFilter==="All"||(activeFilter==="My List"?savedTitles.has(t.title):String(t.genre||"").trim()===activeFilter);
  return matchesQuery&&matchesFilter;
 });
 grid.innerHTML=visible.map((t,index)=>'<article class="anime-card" data-title="'+escapeHtml(t.title)+'">'+
  '<button class="poster-card art-dynamic '+(t.poster_url?"has-poster":"")+'" data-open="'+escapeHtml(t.title)+'" '+(t.poster_url?'style="background-image:url(&quot;'+escapeHtml(t.poster_url)+'&quot;)"':"")+' aria-label="View '+escapeHtml(t.title)+'">'+
   (t.poster_url?"":'<span class="poster-number">DS / '+String(index+1).padStart(2,"0")+'</span><span class="poster-art">映</span><span class="poster-caption">DUBSPHERE ANIME</span>')+'<span class="poster-status">AVAILABLE</span>'+
  '</button>'+
  '<div class="card-meta"><div><h3>'+escapeHtml(t.title)+'</h3><p>'+escapeHtml(t.genre||"Anime")+' · Hindi fan dub</p></div>'+
  '<button type="button" class="save-title-button '+(savedTitles.has(t.title)?"is-saved":"")+'" data-save="'+escapeHtml(t.title)+'" aria-label="'+(savedTitles.has(t.title)?"Remove from":"Add to")+' My List">'+(savedTitles.has(t.title)?"♥":"＋")+' <span>'+(savedTitles.has(t.title)?"Saved":"My List")+'</span></button></div>'+
 '</article>').join("");
 if(!visible.length)grid.innerHTML='<div class="empty-state"><strong>'+(activeFilter==="My List"?"Your list is empty.":"No anime found.")+'</strong><p>'+(activeFilter==="My List"?"Save anime with the My List button to find them here.":"Try another title or genre.")+'</p><button type="button" class="filter" data-clear-filters>Show all anime</button></div>';
}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
async function loadCatalogue(){
 try{
  let response=await fetch("/api/media/catalogue",{credentials:"same-origin"});
  if(!response.ok)throw new Error("Catalogue unavailable");
  let data=await response.json();titles=data.titles||[];
  if(currentUser){
   try{const adminResponse=await fetch("/api/admin/media/catalogue",{credentials:"same-origin"});if(adminResponse.ok){const adminData=await adminResponse.json();titles=adminData.titles||titles;isAdmin=true;}else{isAdmin=false;}}catch{isAdmin=false;}
  }else{isAdmin=false;}
  renderFilters();renderTitles();
 }catch(error){grid.innerHTML='<p class="empty-state">Anime catalogue could not load. Refresh and try again.</p>';}
}
function openModal(id){const modal=document.querySelector(id);modal.classList.add("open");modal.setAttribute("aria-hidden","false");document.body.classList.add("modal-open");}
function closeModals(){document.querySelectorAll(".modal-backdrop").forEach(m=>{m.classList.remove("open");m.setAttribute("aria-hidden","true");});document.body.classList.remove("modal-open");}
grid.addEventListener("click",e=>{const button=e.target.closest("[data-open]");if(!button)return;const t=titles.find(x=>x.title===button.dataset.open);if(!t)return;selectedTitle={...t,videoUrl:null,contentId:null,playerTitle:null};document.querySelector("#detail-art").className="detail-art art-dynamic"+(t.poster_url?" has-poster":"");document.querySelector("#detail-art").textContent=t.poster_url?"":"映";document.querySelector("#detail-art").style.backgroundImage=t.poster_url?"url("+JSON.stringify(t.poster_url)+")":"";document.querySelector("#detail-category").textContent="DUBSPHERE / HINDI FAN DUB";document.querySelector("#detail-title").textContent=t.title;document.querySelector("#detail-description").textContent=t.description||"Explore available seasons and episodes of this anime.";document.querySelector("#detail-meta").textContent=(t.genre||"Anime")+" · Hindi fan dub";document.querySelector("#delete-anime").hidden=!isAdmin;loadEpisodes(t);openModal("#detail-modal");});
filters.addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;renderFilters();renderTitles();});
grid.addEventListener("click",e=>{
 const saveButton=e.target.closest("[data-save]");
 if(saveButton){
  e.preventDefault();e.stopPropagation();
  const title=saveButton.dataset.save;
  if(savedTitles.has(title)){savedTitles.delete(title);notify("Removed from My List.");}
  else{savedTitles.add(title);notify("Added to My List.");}
  try{localStorage.setItem("dubsphere_my_list",JSON.stringify([...savedTitles]));}catch{notify("Browser storage is unavailable.");}
  renderFilters();renderTitles();return;
 }
 const clear=e.target.closest("[data-clear-filters]");
 if(clear){activeFilter="All";if(searchInput)searchInput.value="";renderFilters();renderTitles();return;}
});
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
 accountMenu.innerHTML='<div class="account-menu-head"><strong id="account-menu-name"></strong><span id="account-menu-email"></span></div><div class="account-menu-section"><span class="account-menu-label">MEMBERSHIP</span><strong id="account-menu-plan">Checking…</strong><small id="account-menu-trial"></small></div><div class="account-menu-section"><span class="account-menu-label">PAYMENTS</span><small id="account-menu-payments">Loading payment history…</small></div><button type="button" class="account-admin" id="account-admin" hidden>Studio · Manage anime <span>↗</span></button><button type="button" class="account-logout" id="account-logout">Log out <span>↗</span></button>';
 document.querySelector(".top-actions").appendChild(accountMenu);
 accountMenu.querySelector("#account-logout").addEventListener("click",logoutUser);
 accountMenu.querySelector("#account-admin").addEventListener("click",()=>{accountMenu.hidden=true;openModal("#admin-modal");refreshStudio();});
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
  currentUser=null;accountInfo=null;isAdmin=false;updateAuthUI();loadCatalogue();notify("You have signed out.");
 }catch{notify("Could not sign out. Try again.");}
}
async function handleGoogleCredential(response){
 try{
  const result=await fetch("/api/auth/google",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({credential:response.credential})});
  const data=await result.json();
  if(!result.ok)throw new Error(data.error||"Google sign-in failed");
  currentUser=data.user;updateAuthUI();closeModals();loadCatalogue();notify("Welcome to DUBSPHERE, "+(currentUser.display_name||"member")+"!");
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
  if(me.ok){const data=await me.json();currentUser=data.user;updateAuthUI();loadCatalogue();}
 }catch(error){console.error("Auth initialization failed",error);}
}
document.querySelector("#login-open").addEventListener("click",async()=>{
 if(!currentUser){openModal("#login-modal");return;}
 const menu=ensureAccountMenu();
 menu.hidden=!menu.hidden;
 document.querySelector("#login-open").setAttribute("aria-expanded",String(!menu.hidden));
 if(!menu.hidden&&!accountInfo)await loadAccountInfo();
 if(!menu.hidden){try{const r=await fetch("/api/admin/status",{credentials:"same-origin"});const d=await r.json();menu.querySelector("#account-admin").hidden=!d.is_admin;isAdmin=Boolean(d.is_admin);}catch{menu.querySelector("#account-admin").hidden=true;}}
});
document.addEventListener("click",event=>{
 if(!accountMenu||accountMenu.hidden)return;
 if(!event.target.closest("#account-menu")&&!event.target.closest("#login-open")){
  accountMenu.hidden=true;
  document.querySelector("#login-open").setAttribute("aria-expanded","false");
 }
});

document.addEventListener("keydown",event=>{
 if(event.key!=="Escape")return;
 if(playerModal?.classList.contains("open")){video.pause();stopPlayback();return;}
 if(searchPanel?.classList.contains("open")){searchPanel.classList.remove("open");if(searchInput)searchInput.value="";renderTitles();return;}
 closeModals();
});
document.querySelector("#hero-explore").addEventListener("click",()=>document.querySelector("#explore").scrollIntoView({behavior:"smooth"}));
document.querySelector("#view-all").addEventListener("click",()=>{activeFilter="All";filters.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x.dataset.filter==="All"));renderTitles();});
document.querySelector("#join-button").addEventListener("click",()=>{openModal("#login-modal");notify("Membership checkout is not connected in this preview.");});

let selectedTitle=null;
let availableEpisodes=[];
async function loadEpisodes(title){
 const list=document.querySelector("#episode-list");list.textContent="Loading seasons and episodes…";
 try{
  const [episodeResponse,seasonResponse]=await Promise.all([
   fetch("/api/media/episodes?title="+encodeURIComponent(title.title),{credentials:"same-origin"}),
   fetch((isAdmin?"/api/admin/media/seasons?title=":"/api/media/seasons?title=")+encodeURIComponent(title.title),{credentials:"same-origin"})
  ]);
  if(!episodeResponse.ok||!seasonResponse.ok)throw new Error("Episodes unavailable");
  const data=await episodeResponse.json(),seasonData=await seasonResponse.json();availableEpisodes=data.episodes||[];
  const seasons=seasonData.seasons||[];list.innerHTML="";
  if(!seasons.length&&!availableEpisodes.length){list.textContent="No seasons added yet.";return;}
  seasons.forEach(season=>{
   const section=document.createElement("section");section.className="season-block";
   const header=document.createElement("div");header.className="season-header";
   const heading=document.createElement("h3");heading.className="season-heading";heading.textContent="Season "+season.season_number+(season.season_name?" · "+season.season_name:"");header.appendChild(heading);
   if(isAdmin){const del=document.createElement("button");del.type="button";del.className="episode-delete";del.dataset.deleteSeason=season.season_number;del.textContent="Delete season";header.appendChild(del);}
   section.appendChild(header);
   const eps=availableEpisodes.filter(ep=>Number(ep.season_number)===Number(season.season_number));
   if(!eps.length){const empty=document.createElement("p");empty.className="season-empty";empty.textContent="Episodes coming soon";section.appendChild(empty);}
   eps.forEach(ep=>{
    const row=document.createElement("div");row.className="episode-row";
    const button=document.createElement("button");button.type="button";button.className="episode-choice";button.dataset.episodeId=ep.id;button.textContent="Episode "+ep.episode_number+(ep.episode_name?" — "+ep.episode_name:"");row.appendChild(button);
    if(isAdmin){const del=document.createElement("button");del.type="button";del.className="episode-delete";del.dataset.deleteEpisode=ep.id;del.textContent="Delete";row.appendChild(del);}
    section.appendChild(row);
   });
   list.appendChild(section);
  });
 }catch{list.textContent="Could not load seasons. Refresh and try again.";}
}
document.querySelector("#episode-list").addEventListener("click",event=>{
 const deleteSeasonButton=event.target.closest("[data-delete-season]");if(deleteSeasonButton){deleteSeason(selectedTitle.title,Number(deleteSeasonButton.dataset.deleteSeason));return;}const deleteButton=event.target.closest("[data-delete-episode]");if(deleteButton){deleteEpisode(deleteButton.dataset.deleteEpisode);return;}const button=event.target.closest("[data-episode-id]");if(!button)return;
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

const animeCreateForm=document.querySelector("#anime-create-form");
const seasonCreateForm=document.querySelector("#season-create-form");
const uploadForm=document.querySelector("#episode-upload-form");
const animeSelect=document.querySelector("#episode-anime-select");
const seasonAnimeSelect=document.querySelector("#season-anime-select");
const episodeSeasonSelect=document.querySelector("#episode-season-select");
function fillAnimeSelects(){
 const options='<option value="">Choose anime</option>'+titles.map(t=>'<option value="'+escapeHtml(t.title)+'">'+escapeHtml(t.title)+'</option>').join("");
 animeSelect.innerHTML=options;seasonAnimeSelect.innerHTML=options;
}
async function refreshStudio(){
 await loadCatalogue();fillAnimeSelects();
}
async function loadSeasonOptions(title){
 episodeSeasonSelect.innerHTML='<option value="">Choose season</option>';episodeSeasonSelect.disabled=true;
 if(!title)return;
 try{const r=await fetch("/api/admin/media/seasons?title="+encodeURIComponent(title),{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load seasons");
 episodeSeasonSelect.innerHTML='<option value="">Choose season</option>'+d.seasons.map(s=>'<option value="'+s.season_number+'">Season '+s.season_number+(s.season_name?" · "+escapeHtml(s.season_name):"")+'</option>').join("");episodeSeasonSelect.disabled=!d.seasons.length;
 }catch(e){notify(e.message);}
}
animeSelect.addEventListener("change",()=>loadSeasonOptions(animeSelect.value));
const posterInput=animeCreateForm.querySelector('[name="poster"]');
posterInput.addEventListener("change",()=>{
 const file=posterInput.files[0],preview=document.querySelector("#poster-preview");
 if(!file){preview.hidden=true;preview.removeAttribute("src");return;}
 preview.src=URL.createObjectURL(file);preview.hidden=false;
});
animeCreateForm.addEventListener("submit",event=>{
 event.preventDefault();const button=document.querySelector("#anime-create-submit"),status=document.querySelector("#anime-create-status");
 button.disabled=true;status.textContent="Saving anime and poster…";
 const data=new FormData(animeCreateForm);data.set("is_published",String(animeCreateForm.elements.is_published.checked));
 const xhr=new XMLHttpRequest();xhr.open("POST","/api/admin/media/titles");xhr.withCredentials=true;
 xhr.onload=async()=>{button.disabled=false;let result={};try{result=JSON.parse(xhr.responseText);}catch{}
 if(xhr.status>=200&&xhr.status<300){status.textContent="Anime saved: "+result.title.title;notify("Anime saved.");animeCreateForm.reset();document.querySelector("#poster-preview").hidden=true;await refreshStudio();}
 else{status.textContent=result.error||"Could not save anime.";notify(status.textContent);}};
 xhr.onerror=()=>{button.disabled=false;status.textContent="Network error. Try again.";};xhr.send(data);
});
seasonCreateForm.addEventListener("submit",async event=>{
 event.preventDefault();const button=document.querySelector("#season-create-submit"),status=document.querySelector("#season-create-status");button.disabled=true;status.textContent="Creating season…";
 try{const data=Object.fromEntries(new FormData(seasonCreateForm));const r=await fetch("/api/admin/media/seasons",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not create season");status.textContent="Season "+d.season.season_number+" created.";notify("Season created.");if(animeSelect.value===data.title)await loadSeasonOptions(data.title);seasonCreateForm.elements.season_number.value=Number(data.season_number)+1;}
 catch(e){status.textContent=e.message;notify(e.message);}finally{button.disabled=false;}
});
if(uploadForm){
 uploadForm.addEventListener("submit",event=>{
  event.preventDefault();const submit=document.querySelector("#upload-submit"),status=document.querySelector("#upload-status"),bar=document.querySelector("#upload-progress-bar");
  const data=new FormData(uploadForm);data.set("is_published",String(uploadForm.elements.is_published.checked));
  submit.disabled=true;status.textContent="Uploading video…";bar.style.width="0%";
  const xhr=new XMLHttpRequest();xhr.open("POST","/api/admin/media/upload");xhr.withCredentials=true;
  xhr.upload.onprogress=e=>{if(e.lengthComputable){const pct=Math.round(e.loaded/e.total*100);bar.style.width=pct+"%";status.textContent="Uploading… "+pct+"%";}};
  xhr.onload=async()=>{submit.disabled=false;let result={};try{result=JSON.parse(xhr.responseText);}catch{}
   if(xhr.status>=200&&xhr.status<300){status.textContent="Uploaded: "+result.episode.title+" · S"+result.episode.season_number+" E"+result.episode.episode_number;notify("Episode uploaded successfully.");const keepTitle=animeSelect.value;uploadForm.reset();animeSelect.value=keepTitle;await loadSeasonOptions(keepTitle);bar.style.width="100%";await loadCatalogue();}
   else{status.textContent=result.error||"Upload failed. Try again.";notify(status.textContent);}
  };
  xhr.onerror=()=>{submit.disabled=false;status.textContent="Network error. Check your connection and retry.";};xhr.send(data);
 });
}



async function deleteSeason(title,season){
 if(!isAdmin||!confirm("Delete Season "+season+" and every episode video inside it?"))return;
 try{const r=await fetch("/api/admin/media/seasons",{method:"DELETE",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({title,season_number:season})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Delete failed");notify("Season and its episodes deleted.");await loadEpisodes(selectedTitle);await loadCatalogue();}catch(e){notify(e.message);}
}
async function deleteEpisode(id){
 if(!isAdmin||!confirm("Delete this episode and its stored video permanently?"))return;
 try{const r=await fetch("/api/admin/media/episodes/"+encodeURIComponent(id),{method:"DELETE",credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Delete failed");notify("Episode deleted.");await loadEpisodes(selectedTitle);await loadCatalogue();}catch(e){notify(e.message);}
}
document.querySelector("#delete-anime").addEventListener("click",async()=>{
 if(!isAdmin||!selectedTitle||!confirm('Delete "'+selectedTitle.title+'" and ALL its seasons, episodes, and stored videos? This cannot be undone.'))return;
 try{const r=await fetch("/api/admin/media/titles",{method:"DELETE",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({title:selectedTitle.title})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Delete failed");notify("Anime and all its episodes deleted.");closeModals();selectedTitle=null;await loadCatalogue();}catch(e){notify(e.message);}
});
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",closeModals));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModals();}));
document.querySelector("#search-toggle").setAttribute("aria-label","Search titles");
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeModals();searchPanel.classList.remove("open");}});
document.querySelector("#year").textContent=new Date().getFullYear();
loadCatalogue();
initializeAuth();
