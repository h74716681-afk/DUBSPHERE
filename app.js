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
function openModal(id){const modal=document.querySelector(id);modal.classList.add("visible");modal.setAttribute("aria-hidden","false");document.body.classList.add("modal-open");}
function closeModals(){document.querySelectorAll(".modal-backdrop").forEach(m=>{m.classList.remove("visible");m.setAttribute("aria-hidden","true");});document.body.classList.remove("modal-open");}
grid.addEventListener("click",e=>{const button=e.target.closest("[data-open]");if(!button)return;const t=titles.find(x=>x.id===Number(button.dataset.open));if(!t)return;document.querySelector("#detail-art").className="detail-art "+t.className;document.querySelector("#detail-art").textContent=t.art;document.querySelector("#detail-category").textContent=t.genre+" / "+t.type;document.querySelector("#detail-title").textContent=t.title;document.querySelector("#detail-description").textContent=t.description;document.querySelector("#detail-meta").textContent=t.audio+" · "+t.status;openModal("#detail-modal");});
filters.addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;filters.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));renderTitles();});
document.querySelector("#search-toggle").addEventListener("click",()=>{searchPanel.classList.add("visible");searchInput.focus();});
document.querySelector("#search-close").addEventListener("click",()=>{searchPanel.classList.remove("visible");searchInput.value="";renderTitles();});
searchInput.addEventListener("input",renderTitles);
document.querySelector("#login-open").addEventListener("click",()=>openModal("#login-modal"));
document.querySelector("#hero-explore").addEventListener("click",()=>document.querySelector("#explore").scrollIntoView({behavior:"smooth"}));
document.querySelector("#view-all").addEventListener("click",()=>{activeFilter="All";filters.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x.dataset.filter==="All"));renderTitles();});
document.querySelector("#join-button").addEventListener("click",()=>{openModal("#login-modal");notify("Membership checkout is not connected in this preview.");});
document.querySelector("#detail-watch").addEventListener("click",()=>notify("Playback will be available after licensed video delivery is configured."));
document.querySelector("#demo-enter").addEventListener("click",()=>{closeModals();document.querySelector("#explore").scrollIntoView({behavior:"smooth"});});
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",closeModals));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModals();}));
document.querySelector("#search-toggle").setAttribute("aria-label","Search titles");
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeModals();searchPanel.classList.remove("visible");}});
document.querySelector("#year").textContent=new Date().getFullYear();
renderTitles();