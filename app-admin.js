
const $=s=>document.querySelector(s);
const {esc,fmt}=ET;let CUR="events",SPORTS=[];
const spOpts=sel=>SPORTS.map(x=>`<option value="${esc(x.id)}" ${x.id===sel?"selected":""}>${esc(x.nom)}</option>`).join("");
const spName=id=>((SPORTS.find(x=>x.id===id)||{}).nom)||"—";
let KEY="";try{KEY=sessionStorage.getItem("ak")||""}catch(e){}
async function api(path,method,body){
  const r=await fetch(path,{method:method||"GET",headers:{"Content-Type":"application/json","x-api-key":KEY},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(j.error||"Erreur "+r.status);e.status=r.status;throw e}return j;
}
function flash(sel,txt,ok){const e=$(sel);e.textContent=txt;e.className="msg "+(ok?"o":"e")}
function page(p){CUR=p;["events","new","manuel","refunds","stats","support","audit","activity","staff","bases"].forEach(k=>$("#p-"+k).classList.toggle("hidden",k!==p));
  document.querySelectorAll("#nav button").forEach(b=>b.classList.toggle("on",b.dataset.p===p));
  ({events:loadEvents,manuel:loadManuel,refunds:loadRefunds,stats:loadStats,support:loadSupport,audit:loadAudit,activity:loadActivity,staff:loadStaff,bases:loadBases,new:initForm})[p]()}
$("#nav").onclick=e=>{if(e.target.dataset.p)page(e.target.dataset.p)};
async function enter(){try{SPORTS=(await ET.config()).sports||[];$("#f-sport").innerHTML=spOpts("football")}catch(e){}startLive();$("#login").classList.add("hidden");$("#nav").classList.remove("hidden");$("#out").classList.remove("hidden");page("events")}
function leave(msg){KEY="";try{sessionStorage.removeItem("ak")}catch(e){}["events","new","manuel","refunds","stats","support","audit","activity","staff","bases"].forEach(k=>$("#p-"+k).classList.add("hidden"));$("#nav").classList.add("hidden");$("#out").classList.add("hidden");$("#login").classList.remove("hidden");$("#e-login").textContent=msg||""}
$("#out").onclick=()=>{ET.staff.clear();leave()};
$("#b-login").onclick=async()=>{KEY=$("#key").value.trim();try{await api("/api/admin/stats");try{sessionStorage.setItem("ak",KEY)}catch(e){}ET.staff.set("admin",KEY);enter()}catch(e){leave(e.status===401?"Clé incorrecte.":e.message)}};
if(KEY)api("/api/admin/stats").then(enter).catch(()=>leave());
const guard=fn=>async(...a)=>{try{return await fn(...a)}catch(e){if(e.status===401)leave("Session expirée : reconnectez-vous.");else alert(e.message)}};

// ---- Événements existants ----
const loadEvents=guard(async()=>{
  const evs=await api("/api/admin/events");
  $("#events").innerHTML=evs.length?evs.map(e=>`<div class="card" data-ev="${e.id}">
    <div class="row" style="margin-top:0;justify-content:space-between"><h3>${esc(e.titre)} <span class="pill ${e.heure_confirmee?"":"w"}">${e.heure_confirmee?"horaire confirmé":"horaire à confirmer"}</span></h3><span class="meta">#${e.id}</span></div>
    <p class="meta">${esc(e.adv)} · ${esc(spName(e.sport)!=="—"?spName(e.sport):e.type)} · ${esc(e.lieu)}</p>
    <div class="kpi"><div><b>${e.vendus}</b>billets vendus</div><div><b>${fmt(e.recette)}</b>recette</div><div><b>${e.entres}</b>entrées contrôlées</div></div>
    <div class="grid" style="margin-top:6px"><div><label>Date et heure</label><input class="e-date" aria-label="Date et heure" type="datetime-local" value="${esc(e.date)}"></div>
      <div><label>Sport</label><select class="e-sport">${spOpts(e.sport)}</select></div>
      <div><label>Lieu</label><input class="e-lieu" aria-label="Lieu" value="${esc(e.lieu)}"></div>
      <div><label>Horaire</label><select class="e-conf"><option value="1" ${e.heure_confirmee?"selected":""}>Confirmé</option><option value="0" ${e.heure_confirmee?"":"selected"}>À confirmer</option></select></div></div>
    <div class="row"><button class="b sec" data-save-ev="${e.id}">Enregistrer l'événement</button></div>
    <h3 style="margin-top:14px">Tribunes</h3>
    ${e.tribunes.length?`<table><tr><th>Tribune</th><th>Prix (FCFA)</th><th>Places restantes</th><th>Rangées</th><th>Places par rangée</th><th>Vendus</th><th>En attente</th><th></th></tr>${e.tribunes.map(t=>`<tr data-tr="${t.id}"><td>${esc(t.nom)}</td><td><input class="t-prix" aria-label="Prix de la tribune (FCFA)" type="number" min="100" step="100" value="${t.prix}"></td><td><input class="t-stock" aria-label="Places de la tribune" type="number" min="0" value="${t.stock}"></td><td><input class="t-rang" aria-label="Rangées" type="number" min="0" value="${t.rangees||0}" title="0 = placement libre"></td><td><input class="t-parr" aria-label="Places par rangée" type="number" min="0" value="${t.par_rangee||0}" title="0 = placement libre"></td><td>${t.vendus}</td><td>${t.en_attente}</td><td><button class="b sec" data-save-tr="${t.id}">OK</button></td></tr>`).join("")}</table>`:`<p class="meta">Aucune tribune : le site affiche « Billetterie bientôt ouverte ».</p>`}
    <div class="tr-new"><input class="n-nom" aria-label="Nom de la nouvelle tribune" placeholder="Nouvelle tribune"><input class="n-prix" aria-label="Prix de la nouvelle tribune (FCFA)" type="number" min="100" placeholder="Prix"><input class="n-stock" aria-label="Places de la nouvelle tribune" type="number" min="0" placeholder="Places (sans plan)"><input class="n-rang" aria-label="Rangées" type="number" min="0" placeholder="Rangées"><input class="n-parr" aria-label="Places par rangée" type="number" min="0" placeholder="Places/rangée"><button class="b sec" data-add-tr="${e.id}">Ajouter</button></div>
    <div class="msg"></div></div>`).join(""):`<div class="card meta">Aucun événement. Utilisez « Publier un match ».</div>`;
});
$("#events").onclick=guard(async e=>{
  const card=e.target.closest("[data-ev]");if(!card)return;const msg=card.querySelector(".msg");
  const ok=t=>{msg.textContent=t;msg.className="msg o"};
  try{
    if(e.target.dataset.saveEv){
      await api("/api/admin/events/"+e.target.dataset.saveEv,"POST",{sport:card.querySelector(".e-sport").value,date:card.querySelector(".e-date").value,lieu:card.querySelector(".e-lieu").value,heureConfirmee:card.querySelector(".e-conf").value==="1"});ok("Événement enregistré.");
    }else if(e.target.dataset.saveTr){
      const tr=e.target.closest("[data-tr]");await api("/api/admin/tribunes/"+e.target.dataset.saveTr,"POST",{prix:+tr.querySelector(".t-prix").value,stock:+tr.querySelector(".t-stock").value,rangees:+tr.querySelector(".t-rang").value||0,par_rangee:+tr.querySelector(".t-parr").value||0});ok("Tribune enregistrée.");
    }else if(e.target.dataset.addTr){
      const nom=card.querySelector(".n-nom").value.trim();await api(`/api/admin/events/${e.target.dataset.addTr}/tribunes`,"POST",{tribunes:[{nom,prix:+card.querySelector(".n-prix").value,stock:+card.querySelector(".n-stock").value,rangees:+card.querySelector(".n-rang").value||0,par_rangee:+card.querySelector(".n-parr").value||0}]});loadEvents();
    }
  }catch(err){if(err.status===401)throw err;msg.textContent=err.message;msg.className="msg e"}
});

// ---- Publication ----
function trRow(n,p,s,r,pp){const d=document.createElement("div");d.className="tr-new";d.innerHTML=`<input class="x-nom" aria-label="Nom de la tribune" placeholder="Nom (ex. Pelouse populaire)" value="${esc(n||"")}"><input class="x-prix" aria-label="Prix de la tribune (FCFA)" type="number" min="100" step="100" placeholder="Prix FCFA" value="${esc(p||"")}"><input class="x-stock" aria-label="Places de la tribune" type="number" min="0" placeholder="Places (sans plan)" value="${esc(s||"")}"><input class="x-rang" aria-label="Rangées" type="number" min="0" placeholder="Rangées" value="${esc(r||"")}"><input class="x-parr" aria-label="Places par rangée" type="number" min="0" placeholder="Places/rangée" value="${esc(pp||"")}"><button class="b sec" type="button">✕</button>`;d.querySelector("button").onclick=()=>d.remove();$("#f-trs").appendChild(d)}
$("#add-tr").onclick=()=>trRow();
function initForm(){if(!$("#f-trs").children.length)trRow();flash("#e-new","",true)}
$("#b-pub").onclick=guard(async()=>{
  const g=id=>$(id).value.trim();
  const tribunes=[...document.querySelectorAll("#f-trs .tr-new")].map(r=>({nom:r.querySelector(".x-nom").value.trim(),prix:+r.querySelector(".x-prix").value,stock:+r.querySelector(".x-stock").value,rangees:+r.querySelector(".x-rang").value||0,par_rangee:+r.querySelector(".x-parr").value||0})).filter(t=>t.nom||t.prix||t.stock||t.rangees);
  if(!g("#f-sport")||!g("#f-titre")||!g("#f-lieu")||!g("#f-date")){flash("#e-new","Sport, titre, lieu et date sont obligatoires.");return}
  if(!confirm(`Publier « ${g("#f-titre")} » le ${g("#f-date").replace("T"," à ")} avec ${tribunes.length} tribune(s) ?\nLes prix et capacités seront immédiatement visibles du public.`))return;
  try{await api("/api/admin/events","POST",{sport:g("#f-sport"),type:spName(g("#f-sport")),titre:g("#f-titre"),adv:g("#f-adv"),lieu:g("#f-lieu"),date:g("#f-date"),heureConfirmee:$("#f-conf").value==="1",tribunes});
    ["#f-titre","#f-adv","#f-lieu","#f-date"].forEach(i=>$(i).value="");$("#f-trs").innerHTML="";page("events")}
  catch(err){if(err.status===401)throw err;flash("#e-new",err.message)}
});

// ---- Personnel et bases de données ----
const ROLES={admin:"Administration",control:"Contrôle"};
const d8=t=>t?new Date(t).toLocaleString("fr-FR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"—";
const loadStaff=guard(async()=>{const r=await api("/api/admin/staff");
  $("#st-list").innerHTML=`<table><tr><th>Nom</th><th>Rôle</th><th>Poste</th><th>Origine</th><th>État</th><th>Dernière connexion</th><th>Connexions</th><th></th></tr>${r.staff.map(x=>`<tr><td>${esc(x.nom)}</td><td>${esc(ROLES[x.role]||x.role)}</td><td>${esc(x.poste||"—")}</td><td>${x.source==="env"?"configuration":"écran Personnel"}</td><td>${x.actif?"actif":"révoqué le "+d8(x.revoque_le)}</td><td>${d8(x.derniere_connexion)}</td><td>${x.nb_connexions}</td><td>${x.actif?`<button class="btn sec" data-rv="${x.id}">Révoquer</button>`:""}</td></tr>`).join("")}</table>`;
  $("#st-log").innerHTML=`<table><tr><th>Date</th><th>Compte</th><th>Événement</th><th>Détail</th><th>Adresse</th></tr>${r.log.map(l=>`<tr><td>${d8(l.at)}</td><td>${esc(l.nom||"—")}</td><td>${esc(l.action)}</td><td>${esc(l.detail)}</td><td>${esc(l.ip)}</td></tr>`).join("")}</table>`});
$("#st-add").onclick=guard(async()=>{const nom=$("#st-nom").value.trim();if(nom.length<2){alert("Indiquez un nom.");return}
  const r=await api("/api/admin/staff","POST",{nom,poste:$("#st-poste").value.trim(),role:$("#st-role").value});
  $("#st-new").classList.remove("hidden");$("#st-new").innerHTML=`<div class="card" style="border:2px solid var(--ok,#0a8f3c)"><b>Clé de ${esc(nom)} — à noter maintenant, elle ne sera plus affichée :</b><p style="font:600 18px monospace;margin:8px 0;word-break:break-all">${esc(r.key)}</p><p class="meta">Transmettez-la en main propre. En cas de perte : révoquez ce compte et créez-en un autre.</p></div>`;
  $("#st-nom").value="";$("#st-poste").value="";loadStaff()});
$("#st-list").onclick=guard(async e=>{const b=e.target.closest("[data-rv]");if(!b||!confirm("Révoquer ce compte ? Sa clé cessera de fonctionner immédiatement."))return;await api("/api/admin/staff/"+b.dataset.rv+"/revoke","POST",{});loadStaff()});
const loadBases=guard(async()=>{const r=await api("/api/admin/databases");const kb=n=>n>1048576?(n/1048576).toFixed(1)+" Mo":Math.max(1,Math.round(n/1024))+" Ko";
  $("#bases").innerHTML=r.map(d=>`<div class="card" style="margin-top:10px"><h3>${esc(d.domaine)} <span class="pill">${/^Non/.test(d.type)?"NON RELATIONNELLE":"RELATIONNELLE"}</span></h3><p class="meta"><b>${esc(d.type)}</b> · ${esc(d.moteur)} · ${esc(d.fichier)} · ${kb(d.octets)}</p><p style="margin:6px 0">${esc(d.pourquoi)}</p><p class="meta">${d.contenu.map(c=>`${esc(c.nom)} : <b>${c.lignes}</b>`).join(" · ")}</p></div>`).join("")});

// ---- Activité en direct + synchronisation ----
const ACT={"page.view":"Page consultée","event.view":"Événement consulté","sport.filter":"Filtre sport","cart.add":"Ajout au panier","checkout.open":"Paiement ouvert","checkout.cancel":"Paiement annulé","tickets.view":"Billets consultés","support.send":"Message au support","staff.login":"Connexion personnel","staff.login_failed":"Connexion refusée","recover.request":"Récupération demandée","recover.ok":"Récupération réussie","recover.failed":"Récupération échouée","order.create":"Commande créée","order.paid":"Commande payée","order.failed":"Paiement échoué","order.expired":"Commande expirée","ticket.scan":"Billet scanné","ticket.check":"Billet vérifié"};
const ROLE={public:"Visiteur",control:"Contrôle",admin:"Administration"};
let ACTROWS=[];
const rowHtml=a=>`<tr><td>${new Date(a.at).toLocaleTimeString("fr-FR")}</td><td>${esc(ROLE[a.role]||a.role)}</td><td>${esc(ACT[a.action]||a.action)}</td><td>${esc(a.target)}</td><td>${esc(a.detail)}</td><td>${esc(a.device||"")}</td></tr>`;
const okAct=a=>(!$("#act-role").value||a.role===$("#act-role").value)&&(!$("#act-q").value||(a.action+" "+(ACT[a.action]||"")+" "+a.target+" "+a.detail).toLowerCase().includes($("#act-q").value.toLowerCase()));
function drawAct(){const l=ACTROWS.filter(okAct);$("#activity").innerHTML=l.length?`<table><tr><th>Heure</th><th>Profil</th><th>Action</th><th>Cible</th><th>Détail</th><th>Appareil</th></tr>${l.slice(0,300).map(rowHtml).join("")}</table>`:`<p class="meta" style="margin-top:8px">Aucune activité.</p>`}
const loadActivity=guard(async()=>{const r=await api("/api/admin/activity?limit=300");ACTROWS=r.rows;$("#act-kpi").innerHTML=(r.last24h||[]).map(x=>`<div><b>${x.n}</b>${esc(ROLE[x.role]||x.role)} · 24 h (${x.sessions} session(s))</div>`).join("");drawAct()});
$("#act-role").onchange=loadActivity;$("#act-q").oninput=drawAct;
let stopLive=null;
function startLive(){if(stopLive)return;stopLive=ET.live(m=>{
  if(m.type==="hello"){({events:loadEvents,manuel:loadManuel,refunds:loadRefunds,stats:loadStats,support:loadSupport,audit:loadAudit,activity:loadActivity,staff:loadStaff,bases:loadBases})[CUR]&&({events:loadEvents,manuel:loadManuel,refunds:loadRefunds,stats:loadStats,support:loadSupport,audit:loadAudit,activity:loadActivity,staff:loadStaff,bases:loadBases})[CUR]();return}
  if(m.type==="activity"&&m.row){ACTROWS.unshift(m.row);ACTROWS.length=Math.min(ACTROWS.length,500);if(CUR==="activity")drawAct();return}
  if(m.type==="sync"||m.type==="events"){const f={orders:["events","stats","refunds"],support:["support"],events:["events"],tickets:["events","stats"]}[m.what]||[CUR];if(f.includes(CUR)&&CUR!=="new"&&!document.activeElement?.closest?.("#events input,#events select"))({events:loadEvents,manuel:loadManuel,refunds:loadRefunds,stats:loadStats,support:loadSupport,audit:loadAudit,activity:loadActivity,staff:loadStaff,bases:loadBases})[CUR]()}
},{staff:true})}

// ---- Paiements manuels ----
const NOM_OPERATEUR={wave:"Wave",moov_manuel:"Moov Money",orange_manuel:"Orange Money"};
const loadManuel=guard(async()=>{
  const l=await api("/api/admin/commandes-manuelles");
  $("#manuel").innerHTML=l.length?`<table><tr><th>Réf.</th><th>Événement</th><th>Places</th><th>Montant</th><th>Paiement</th><th>Client</th><th>Réservée le</th><th>Référence transaction</th><th></th></tr>${l.map(c=>`<tr data-m="${esc(c.ref)}"><td><b>${esc(c.ref)}</b></td><td>${esc(c.titre)}<br><small class="meta">${esc(c.tribune)}</small></td><td>${c.qty}</td><td>${fmt(c.total)}</td><td>${esc(NOM_OPERATEUR[c.operator]||c.operator)}</td><td>${esc(c.phone)}</td><td>${new Date(c.created_at).toLocaleString("fr-FR")}</td><td><input class="m-txn" placeholder="réf. (facultative)" maxlength="60"></td><td style="white-space:nowrap"><button class="b" data-ok="${esc(c.ref)}">Émettre les billets</button> <button class="b sec" data-ko="${esc(c.ref)}">Refuser</button></td></tr>`).join("")}</table>`:`<p class="meta" style="margin-top:8px">Aucune commande en attente de validation.</p>`;
});
$("#m-rafraichir").onclick=()=>loadManuel();
$("#manuel").onclick=guard(async e=>{
  const ok=e.target.dataset.ok,ko=e.target.dataset.ko,ref=ok||ko;if(!ref)return;
  if(ok){
    const txn=e.target.closest("tr").querySelector(".m-txn").value.trim();
    if(!confirm(`Émettre les billets pour ${ref} ?\nVérifiez que le montant exact a bien été reçu. Les billets seront émis immédiatement.`))return;
    const r=await api(`/api/admin/commandes-manuelles/${ref}/valider`,"POST",{transaction:txn});
    alert(`Billets émis pour ${ref} (${r.billets} billet(s)).`);
  }else{
    if(!confirm(`Refuser ${ref} ?\nLes places seront remises en vente.`))return;
    await api(`/api/admin/commandes-manuelles/${ref}/refuser`,"POST",{});
  }
  loadManuel();
});

// ---- Remboursements / stats / support ----
const loadRefunds=guard(async()=>{
  const l=await api("/api/admin/refunds");
  $("#refunds").innerHTML=l.length?`<table><tr><th>Réf.</th><th>Événement</th><th>Téléphone</th><th>Opérateur</th><th>Montant</th><th>Transaction</th><th></th></tr>${l.map(r=>`<tr><td>${esc(r.ref)}</td><td>${esc(r.titre)}</td><td>+223 ${esc(r.phone)}</td><td>${esc(r.operator)}</td><td>${fmt(r.total)}</td><td>${esc(r.provider_txn||"—")}</td><td><button class="b sec" data-ref="${esc(r.ref)}">Marquer remboursé</button></td></tr>`).join("")}</table>`:`<p class="meta" style="margin-top:8px">Aucun remboursement en attente.</p>`;
});
$("#refunds").onclick=guard(async e=>{const r=e.target.dataset.ref;if(r&&confirm("Confirmer que "+r+" a bien été remboursée via l'opérateur ?")){await api(`/api/admin/orders/${r}/refunded`,"POST");loadRefunds()}});
const NOMS={PAID:"Payées",PENDING:"En attente",FAILED:"Échouées",EXPIRED:"Expirées",REFUND_DUE:"À rembourser",REFUNDED:"Remboursées"};
const loadStats=guard(async()=>{
  const l=await api("/api/admin/stats");
  $("#stats").innerHTML=l.length?`<table><tr><th>Statut</th><th>Commandes</th><th>Billets</th><th>Montant</th></tr>${l.map(s=>`<tr><td>${esc(NOMS[s.status]||s.status)}</td><td>${s.commandes}</td><td>${s.billets}</td><td>${fmt(s.montant)}</td></tr>`).join("")}</table>`:`<p class="meta">Aucune commande.</p>`;
});
const loadAudit=guard(async()=>{
  const l=await api("/api/admin/audit");
  $("#audit").innerHTML=l.length?`<div style="overflow-x:auto"><table><tr><th>Date</th><th>Qui</th><th>Action</th><th>Cible</th><th>Détail</th></tr>${l.map(a=>`<tr><td>${new Date(a.at).toLocaleString("fr-FR")}</td><td>${esc(a.actor)}</td><td>${esc(a.action)}</td><td>${esc(a.target)}</td><td>${esc(a.detail)}</td></tr>`).join("")}</table></div>`:`<p class="meta" style="margin-top:8px">Aucune action enregistrée.</p>`;
});
const loadSupport=guard(async()=>{
  const l=await api("/api/admin/support");
  $("#support").innerHTML=l.length?l.map(m=>`<div style="border-bottom:1px solid var(--bord);padding:8px 0"><div class="meta">${new Date(m.created_at).toLocaleString("fr-FR")} · ${esc(m.phone||"numéro non renseigné")}</div><div>${esc(m.message)}</div></div>`).join(""):`<p class="meta">Aucun message.</p>`;
});
