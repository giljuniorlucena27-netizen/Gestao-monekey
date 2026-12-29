"use strict";
(() => {
const $ = s => document.querySelector(s);
const C = window.Core, Vault = window.Vault;
const h = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = v => String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const digits = v => String(v??"").replace(/\D/g,"");
// Todas as palavras digitadas precisam aparecer, em qualquer ordem: "x10 menta" acha "AURORA · X10 · MENTA GELADA".
const contains = (v,q) => {const text=norm(v);return norm(q).split(/[\s·]+/).every(word=>text.includes(word));};
// Telefones são guardados como foram digitados; a busca por números ignora parênteses, espaços e traços.
const matchesClient = (c,q) => contains([c.name,c.phone,c.notes].join(" "),q)||(digits(q).length>=4&&!/[a-z]/.test(norm(q))&&digits(c.phone).includes(digits(q)));
const plural = (n,one,many) => n+" "+(n===1?one:many);
const units = n => plural(n,"unidade","unidades");
const money = v => C.money(Number(v)||0);
const dec = v => ((Number(v)||0)/100).toFixed(2).replace(".",",");
const parseMoney = (v,signed=false) => {try{return signed?C.legacyCents(v):C.cents(v);}catch{return null;}};
const today = () => C.today();
const date = v => v ? h(String(v).slice(0,10).split("-").reverse().join("/")) : "—";
const dayShift=(str,offset)=>{const d=new Date(str+"T12:00:00");d.setDate(d.getDate()+offset);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const longDate=(str,options)=>{const s=new Date(str+"T12:00:00").toLocaleDateString("pt-BR",options);return s.charAt(0).toUpperCase()+s.slice(1);};
const dayTitle=str=>str===today()?"Hoje":str===dayShift(today(),-1)?"Ontem":longDate(str,{weekday:"short",day:"numeric",month:"short",...(str.slice(0,4)===today().slice(0,4)?{}:{year:"numeric"})});
const daysAgo=n=>n===0?"hoje":n===1?"ontem":"há "+n+" dias";
const byDate = (a,b)=>String(b.date||"").localeCompare(String(a.date||""))||String(b.createdAt||"").localeCompare(String(a.createdAt||""));
const icons={
 dashboard:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 sales:'<path d="M6 7h12l1.5 14h-15L6 7Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
 stock:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9"/>',
 clients:'<circle cx="9" cy="8" r="3"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 5a3 3 0 1 1 0 6m2 3a5 5 0 0 1 4 5v2"/>',
 finance:'<path d="M3 20h18M5 16v-4m5 4V8m5 8V5m5 11V2"/>',
 settings:'<path d="M9.9 5.3L10.4 2.7L13.6 2.7L14.1 5.3L15.3 5.8L17.4 4.3L19.7 6.6L18.2 8.7L18.7 9.9L21.3 10.4L21.3 13.6L18.7 14.1L18.2 15.3L19.7 17.4L17.4 19.7L15.3 18.2L14.1 18.7L13.6 21.3L10.4 21.3L9.9 18.7L8.7 18.2L6.6 19.7L4.3 17.4L5.8 15.3L5.3 14.1L2.7 13.6L2.7 10.4L5.3 9.9L5.8 8.7L4.3 6.6L6.6 4.3L8.7 5.8Z"/><circle cx="12" cy="12" r="2.8"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 box:'<path d="M5 6h14v14H5zM3 3h18v3H3zM9 10h6"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>'
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||icons.box)+'</svg>';
const chevron='<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true">'+icons.chevron+'</svg>';
const nav=[["dashboard","Início"],["stock","Estoque"],["new-sale","Vender"],["clients","Clientes"],["finance","Caixa"]];
const subpages={sales:["Vendas","finance"],settings:["Ajustes","dashboard"],"more":["Mais","dashboard"]};

/* Preferências deste aparelho. Ficam fora do banco e do backup da loja. */
const PREFS="monkey-central-prefs-v1", DRAFT="monkey-sale-draft-v1", DRAFT_HOURS=24;
const STORAGE_LIMIT=5*1024*1024, BACKUP_DAYS=7;
const local={
 get(key){try{const v=JSON.parse(localStorage.getItem(key));return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}catch{return null;}},
 set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}},
 remove(key){try{localStorage.removeItem(key);}catch{/* armazenamento bloqueado */}}
};
const prefs=()=>local.get(PREFS)||{};
const setPrefs=patch=>local.set(PREFS,{...prefs(),...patch});
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent||"")||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const isInstalled=()=>navigator.standalone===true||Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches);

let db;
let startupError="";
try { db=C.load(); } catch(e){startupError=e.message||String(e);db=C.empty();}
let state={clientFilter:"all",clientSearch:"",stockSearch:"",stockFilter:"all",stockTab:"inventory",saleSearch:"",saleStatus:"all",saleStart:"",saleEnd:"",financeSearch:"",financeMode:"month",financeDay:today(),financeMonth:today().slice(0,7),financeYear:today().slice(0,4)};
const expanded=new Map();
let page="dashboard", timer, syncToken="", revision=null, syncMessage="", syncBusy=false;
let renderedDay=today(), waitingWorker=null, formDirty=false;

const clearDialogAlert=()=>{const alert=$("#dialog-alert");if(alert){alert.hidden=true;alert.textContent="";}};
const toast=(msg,error=false)=>{const t=$("#toast");t.textContent=msg;clearTimeout(timer);const alert=$("#dialog-alert");
 if(error&&$("#dialog")?.open&&alert){alert.textContent=msg;alert.hidden=false;t.className="";return;}
 t.className=error?"show error":"show";timer=setTimeout(()=>t.className="",5500);
};

/* Peças de interface */
const action=(name,label,id="",classes="secondary small",title="")=>'<button type="button" class="'+classes+'" data-action="'+h(name)+'"'+(id!==""?' data-id="'+h(id)+'"':'')+(title?' title="'+h(title)+'" aria-label="'+h(title)+'"':'')+'>'+h(label)+'</button>';
const pill=(label,tone="")=>'<span class="pill '+tone+'">'+h(label)+'</span>';
const empty=(msg,btn="")=>'<div class="empty">'+icon("box")+'<span>'+h(msg)+'</span>'+btn+'</div>';
// Valores longos usam letra menor para o número nunca quebrar no meio.
const fit=v=>{const n=String(v).length;return n>15?"len-xl":n>13?"len-l":n>11?"len-m":"";};
const metric=(label,val,foot="",tone="")=>'<div class="card"><div class="metric-label">'+h(label)+'</div><div class="metric-value '+tone+' '+fit(val)+'">'+h(val)+'</div>'+(foot?'<div class="subtle">'+h(foot)+'</div>':'')+'</div>';
// O tom é só apresentação: não altera rótulos, valores nem dados.
const metricTone=label=>({
 "Clientes ativos":"success","Ativos":"success","Novos cadastros":"clients","Clientes recorrentes":"clients","Recorrentes":"clients","Clientes arquivados":"muted","Arquivados":"muted","Clientes":"clients",
 "Unidades disponíveis":"stock","Unidades vendidas":"stock","Unidades":"stock","Produtos":"stock","Valor em estoque":"stock","Estoque baixo":"warning","Sem estoque":"danger","Variações em atenção":"warning","Estoque mínimo":"cost",
 "Vendas":"success","Vendas confirmadas":"success","Confirmadas":"success","Compras":"clients","Compras totais":"clients","Total de unidades":"stock",
 "Outras receitas":"success","Receitas":"success","Custo das vendas":"cost","Custo total":"cost","Despesas manuais":"cost","Custos e despesas":"cost","Custo":"cost","Gasto no período":"finance","Total gasto":"finance","Preço de venda":"finance","Receita":"success","Lucro":"success","Receita original":"muted","Custo original":"muted","Lucro original":"muted"
}[label]||"module");
// Com `filter`, o indicador também filtra a lista: tocar de novo volta a mostrar tudo.
const mini=(label,val,filter)=>{
 const inside='<span class="small-text">'+h(label)+'</span><strong class="'+fit(val)+'">'+h(val)+'</strong>',tone='data-tone="'+metricTone(label)+'"';
 return filter?'<button type="button" class="mini-stat" '+tone+' data-filter="'+filter[0]+'" data-value="'+filter[1]+'" data-off="all" aria-pressed="'+(state[filter[0]]===filter[1])+'">'+inside+'</button>':'<div class="mini-stat" '+tone+'>'+inside+'</div>';
};
const compact=items=>'<div class="compact-metrics">'+items.map(item=>mini(...item)).join("")+'</div>';
const productName=p=>[p?.brand,p?.model,p?.flavor].filter(Boolean).join(" · ");
const modelName=p=>[p?.brand,p?.model].filter(Boolean).join(" ");
const clientName=id=>db.clients.find(c=>c.id===id)?.name||"Venda avulsa";
const initials=name=>{const words=String(name||"").trim().split(/\s+/);return ((words[0]?.[0]||"")+(words.length>1?words.at(-1)[0]:"")).toUpperCase();};
const totalSale=s=>s.items.reduce((sum,i)=>sum+i.price*i.qty,0);
const totalUnits=s=>s.items.reduce((sum,i)=>sum+i.qty,0);
const saleCost=s=>s.items.reduce((sum,i)=>sum+i.cost*i.qty,0)+(s.add||0)+(s.freight||0);
const statusClient=s=>s.active?pill("Ativo","green"):s.lastDate?pill("Arquivado",""):pill("Sem compra");
const stockTone=p=>p.qty===0?"red":p.qty<=(p.min??1)?"amber":"green";
const stockPill=p=>pill(p.qty===0?"Sem estoque":p.qty+" un."+(p.qty<=(p.min??1)?" · Estoque baixo":""),stockTone(p));
const endMonth=m=>{const [y,mo]=m.split("-").map(Number);return m+"-"+new Date(y,mo,0).getDate()};
const period=()=>({day:[state.financeDay,state.financeDay],month:[state.financeMonth+"-01",endMonth(state.financeMonth)],year:[state.financeYear+"-01-01",state.financeYear+"-12-31"]}[state.financeMode]);
const validStock=p=>!p.archived && !p.archivedAt;
const seg=(key,items)=>'<div class="segmented">'+items.map(([value,label])=>'<button type="button" class="'+(state[key]===value?"active":"")+'" data-filter="'+key+'" data-value="'+value+'" aria-pressed="'+(state[key]===value)+'">'+h(label)+'</button>').join("")+'</div>';
const listWrap=html=>'<div class="screen-list">'+html+'</div>';
const labelValue=(label,value)=>'<span class="list-meta-item"><span>'+h(label)+'</span> <strong>'+h(value)+'</strong></span>';
const filterPanel=(key,label,content,initial=false)=>'<details class="filter-panel" data-expand="'+h(key)+'" '+((expanded.has(key)?expanded.get(key):initial)?'open':'')+'><summary>'+h(label)+chevron+'</summary><div class="filter-body">'+content+'</div></details>';
const detailOpen=(key,initial=false)=>expanded.has(key)?expanded.get(key):initial;
const menuRow=(id,title,sub)=>'<button type="button" class="menu-row" data-action="navigate" data-id="'+h(id)+'">'+icon(id)+'<span class="menu-info"><strong>'+h(title)+'</strong><span>'+h(sub)+'</span></span>'+chevron+'</button>';
const sectionHead=(title,sub="",button="",tag="h2")=>'<div class="section-head"><div><'+tag+'>'+h(title)+'</'+tag+'>'+(sub?'<p>'+h(sub)+'</p>':"")+'</div>'+button+'</div>';

/* Listas longas: a tela recebe um bloco por vez e os demais entram ao tocar em "Mostrar mais". */
const PAGE_SIZE=30, lists=new Map();
function pagedList(key,items,row,emptyHtml){
 if(!items.length){lists.delete(key);return emptyHtml;}
 const shown=Math.min(items.length,Math.max(PAGE_SIZE,lists.get(key)?.shown||0));
 lists.set(key,{items,row,shown});
 return listWrap(items.slice(0,shown).map(row).join(""))+moreButton(key);
}
function moreButton(key){
 const {items,shown}=lists.get(key),left=items.length-shown;
 return left>0?action("show-more","Mostrar mais "+Math.min(PAGE_SIZE,left)+" de "+left,key,"secondary more-button"):"";
}
function showMore(key,button){
 const entry=lists.get(key);if(!entry)return;
 const from=entry.shown;entry.shown=Math.min(entry.items.length,from+PAGE_SIZE);
 button.previousElementSibling.insertAdjacentHTML("beforeend",entry.items.slice(from,entry.shown).map((x,i)=>entry.row(x,from+i,entry.items)).join(""));
 button.outerHTML=moreButton(key);
}
// Cabeçalho de dia na primeira linha de cada data, com o total daquele dia.
const dayHeader=(x,i,items,right)=>i&&items[i-1].date===x.date?"":'<div class="day-head"><h3>'+h(dayTitle(x.date))+'</h3>'+(right?'<span>'+h(right)+'</span>':"")+'</div>';

/* Campos. type=text + inputmode mostra o teclado numérico do iPhone e aceita vírgula. */
const plainText='autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"';
const search=(key,placeholder)=>'<input class="search" type="search" data-state="'+key+'" value="'+h(state[key])+'" placeholder="'+h(placeholder)+'" aria-label="'+h(placeholder)+'" enterkeyhint="search" '+plainText+'>';
const labelInput=(label,name,value="",type="text",opt="")=>'<label>'+h(label)+'<input name="'+name+'" type="'+type+'" value="'+h(value)+'" '+(type==="number"?'inputmode="numeric" ':"")+opt+'></label>';
const catalogInput=(label,name,value,opt="")=>labelInput(label,name,value,"text",'autocapitalize="characters" autocorrect="off" spellcheck="false" autocomplete="off" '+opt);
const moneyInput=(label,name,cents)=>labelInput(label,name,dec(cents),"text",'data-money inputmode="decimal" autocomplete="off" enterkeyhint="done" required');
const signedMoneyInput=(label,name,cents)=>labelInput(label,name,dec(cents),"text",'data-money="signed" autocomplete="off" autocorrect="off" enterkeyhint="done" required');
const nameInput=(name,value,opt)=>labelInput("Nome",name,value,"text",'autocapitalize="words" autocorrect="off" autocomplete="off" '+opt);
const phoneInput=(name,value)=>labelInput("Telefone",name,value,"tel",'data-phone autocomplete="off" maxlength=35');
const opts=(items,current)=>items.map(([v,l])=>'<option value="'+h(v)+'" '+(String(v)===String(current)?"selected":"")+'>'+h(l)+'</option>').join("");
const fieldSelect=(label,name,items,value="")=>'<label>'+h(label)+'<select name="'+name+'">'+opts(items,value)+'</select></label>';
const listFilter=(key,items,label)=>'<label class="compact-filter"><span>Mostrar</span><select data-state="'+key+'" aria-label="'+h(label)+'">'+opts(items,state[key])+'</select></label>';
const note=(name,val="")=>'<label class="full">Observações<textarea name="'+name+'" rows="2">'+h(val)+'</textarea></label>';
const formFooter=(label="Salvar")=>'<div class="form-actions"><button type="button" data-action="close-dialog" class="secondary">Cancelar</button><button type="submit" class="primary">'+h(label)+'</button></div>';
const formatPhone=v=>{
 let d=digits(v);if(/^\s*\+/.test(v)&&!d.startsWith("55"))return v;
 if(d.length>=12&&d.startsWith("55"))d=d.slice(2);
 return d.length===11?"("+d.slice(0,2)+") "+d.slice(2,7)+"-"+d.slice(7):d.length===10?"("+d.slice(0,2)+") "+d.slice(2,6)+"-"+d.slice(6):v;
};
// Número no padrão internacional para WhatsApp e ligação; null quando não dá para ter certeza.
const phoneE164=v=>{const d=digits(v);return (d.length===12||d.length===13)&&d.startsWith("55")?d:d.length===10||d.length===11?"55"+d:null;};

/* Gravação */
const storageUsed=()=>{try{const raw=localStorage.getItem(C.KEY)||"";return raw.length*(/[^\u0000-\u00ff]/.test(raw)?2:1);}catch{return 0;}};
// O sistema pode ter apagado o armazenamento com o app aberto. A memória ainda tem os dados, então gravar de novo os recupera.
const storageWiped=()=>{try{return localStorage.getItem(C.KEY)===null;}catch{return false;}};
const counts=()=>({clients:db.clients.length,products:db.products.length,sales:db.sales.length});
const summary=c=>plural(c?.clients??0,"cliente","clientes")+", "+plural(c?.products??0,"produto","produtos")+", "+plural(c?.sales??0,"venda","vendas");
function dailyCopy(){
 clearTimeout(dailyCopy.timer);
 if(!Vault||startupError)return;
 dailyCopy.timer=setTimeout(()=>{try{const raw=localStorage.getItem(C.KEY);if(raw)Vault.daily(raw,today(),counts()).catch(console.warn);}catch(e){console.warn(e);}},800);
}
async function safetyCopy(reason){
 try{const raw=localStorage.getItem(C.KEY);if(!Vault||!raw)return false;await Vault.checkpoint(raw,reason,startupError?null:counts());return true;}
 catch(e){console.warn(e);return false;}
}
function persist(next,msg="Dados salvos",allowRestore=false){
 if(startupError&&!allowRestore)throw Error("Dados locais inválidos. Restaure um backup antes de alterar o sistema.");
 if(!startupError&&!storageWiped()&&JSON.stringify(C.load())!==JSON.stringify(db))throw Error("Os dados mudaram em outra aba. Recarregue a página antes de salvar.");
 C.validate(next);
 let saved;
 try{saved=C.save(next);}
 catch(e){if(e?.name==="QuotaExceededError"||/quota/i.test(e?.message||""))throw Error("Sem espaço para gravar neste aparelho. Nada foi alterado. Baixe o backup em Ajustes antes de continuar.");throw e;}
 if(saved===false)throw Error("Não foi possível salvar neste aparelho.");
 db=next;startupError="";
 if(allowRestore){revision=null;syncMessage="Cópia local restaurada. Verifique o servidor antes de enviar.";}
 navigator.storage?.persist?.().catch?.(()=>{});
 dailyCopy();render();toast(msg);
}

/* Diálogos */
// O teclado do iPhone reduz a área visível, mas não a altura do layout: o diálogo acompanha a área visível.
function fitDialogViewport(){
 const d=$("#dialog"),v=window.visualViewport;
 if(!v||!d?.style?.setProperty)return;
 if((window.innerWidth<800||window.innerHeight<=560)&&Math.abs(v.scale-1)<.05){
   const layoutHeight=Number.isFinite(window.innerHeight)?window.innerHeight:v.height;
   const available=Math.max(1,Math.min(layoutHeight,Math.floor(v.height)));
   // offsetTop pode vir maior que o esperado em áreas ampliadas; nunca empurrar o diálogo para fora da tela.
   const offset=Math.min(Math.max(0,layoutHeight-available),Math.max(0,Math.round(v.offsetTop||0)));
   const keyboard=layoutHeight-available>140;
   d.style.setProperty("--available-dialog-height",available+"px");
   d.style.setProperty("--available-dialog-top",offset+"px");
   if(d.getAttribute&&(d.getAttribute("data-keyboard")==="open")!==keyboard){
     d.setAttribute("data-keyboard",keyboard?"open":"closed");
     const field=document.activeElement;
     if(keyboard&&field?.closest?.("#dialog-body"))field.scrollIntoView?.({block:"center"});
   }
 }else{
   d.style.removeProperty("--available-dialog-height");
   d.style.removeProperty("--available-dialog-top");
   d.setAttribute?.("data-keyboard","closed");
 }
}
function dialog(title,html,onSubmit){
 clearDialogAlert();formDirty=false;
 $("#dialog-title").textContent=title;$("#dialog-body").innerHTML=html;
 const d=$("#dialog");
 d.setAttribute?.("data-module",/venda/i.test(title)?"sales":/cliente/i.test(title)?"clients":/produto|estoque|marca|modelo|variação/i.test(title)?"stock":/lançamento/i.test(title)?"finance":"settings");
 d.setAttribute?.("data-layout",html.includes('id="sale-form"')?"fixed-footer":"flow");
 if(!d.open)d.showModal();
 fitDialogViewport();d.scrollTop=0;$("#dialog-body").scrollTop=0;$("#dialog-close").focus?.({preventScroll:true});
 const form=d.querySelector("form");
 if(form&&onSubmit)form.addEventListener("submit",ev=>{ev.preventDefault();if(!form.isConnected)return;try{onSubmit(new FormData(form),form);}catch(e){toast(e.message||String(e),true);}});
}
const close=()=>{clearDialogAlert();formDirty=false;if($("#dialog").open)$("#dialog").close();};
const saleHasItems=()=>Boolean($("#dialog").open&&$("#sale-form")?.querySelector(".line-item"));
const requestClose=()=>{
 if(saleHasItems()){
   if(!confirm(editingSale?"Descartar as alterações desta venda?":"Descartar este pedido? Os itens ainda não foram registrados."))return;
   if(!editingSale)clearDraft();
 }else if(formDirty&&!confirm("Descartar o que foi preenchido?"))return;
 close();
};
const finish=(next,msg)=>{persist(next,msg);close();};

/* Início */
function banner(tone,title,text,primary,dismiss){
 return '<section class="banner" data-tone="'+tone+'"><div class="banner-text"><strong>'+h(title)+'</strong><span>'+h(text)+'</span></div><div class="banner-actions">'+primary+(dismiss||"")+'</div></section>';
}
const snoozed=key=>(prefs()["snooze_"+key]||"")>today();
const later=(key,days)=>action("snooze","Agora não",key+":"+days,"quiet small");
function backupAge(){const at=prefs().backupAt;return at?Math.max(0,Math.round((Date.parse(today())-Date.parse(String(at).slice(0,10)))/864e5)):null;}
// No máximo um aviso por vez. Os urgentes abrem a tela; os lembretes vêm depois do acesso rápido.
function urgentNotice(){
 const draft=readDraft();
 if(draft){const total=draft.items.reduce((t,i)=>t+i.qty*i.price,0),n=draft.items.reduce((t,i)=>t+i.qty,0);
  return banner("sale","Pedido em andamento",units(n)+", "+money(total)+". Ainda não foi registrado.",action("resume-sale","Continuar","","primary small"),action("discard-draft","Descartar","home","quiet small"));}
 if(waitingWorker)return banner("info","Nova versão disponível","Leva um instante. Seus dados não mudam.",action("apply-update","Atualizar agora","","primary small"));
 if(storageUsed()>STORAGE_LIMIT*.75)return banner("warn","Espaço quase cheio","O navegador guarda cerca de 5 MB por site. Baixe um backup e veja em Ajustes quanto já foi usado.",action("navigate","Ver em Ajustes","settings","primary small"));
 return "";
}
function reminder(){
 const hasData=db.sales.length+db.clients.length+db.products.length>0;
 if(!hasData)return "";
 if(isIOS()&&!isInstalled()&&!snoozed("install"))return banner("warn","Instale na Tela de Início","Aberto no Safari, o iPhone pode apagar os dados depois de 7 dias sem uso.",action("show-install","Como instalar","","primary small"),later("install",3));
 const age=backupAge();
 if(!snoozed("backup")&&(age===null?db.sales.length>=5||db.clients.length>=20:age>=BACKUP_DAYS))return banner("warn",age===null?"Nenhum backup salvo ainda":"Último backup "+daysAgo(age),"Guarde uma cópia fora deste aparelho.",action("export","Salvar backup","","primary small"),later("backup",1));
 return "";
}
function salesChart(days){
 const max=Math.max(1,...days.map(d=>d.revenue)),average=days.reduce((t,d)=>t+d.revenue,0)/days.length;
 return '<figure class="chart-block"><figcaption><strong>Receita por dia</strong><span class="chart-readout" data-default="Média de '+h(money(Math.round(average)))+' por dia">Média de '+h(money(Math.round(average)))+' por dia</span></figcaption><div class="chart" aria-hidden="true">'+days.map(d=>'<span class="bar" data-bar="'+Math.round(d.revenue/max*1000)/10+'" data-text="'+h(dayTitle(d.date)+": "+money(d.revenue)+" em "+plural(d.count,"venda","vendas"))+'"><i></i></span>').join("")+'</div><div class="chart-labels" aria-hidden="true"><span>'+date(days[0].date)+'</span><span>Hoje</span></div><div class="sr-only"><table><caption>Receita por dia nos últimos 30 dias</caption><tbody>'+days.map(d=>'<tr><th scope="row">'+date(d.date)+'</th><td>'+money(d.revenue)+'</td></tr>').join("")+'</tbody></table></div></figure>';
}
function dashboard(){
 const day=today(),start=dayShift(day,-29),yesterday=dayShift(day,-1),s=C.stats(db),fin=C.finance(db,start,day);
 const days=Array.from({length:30},(_,i)=>({date:dayShift(start,i),count:0,units:0,revenue:0,profit:0})),index=new Map(days.map(d=>[d.date,d]));
 for(const x of fin.sales){const d=index.get(x.date);if(!d)continue;const revenue=totalSale(x);d.count++;d.units+=totalUnits(x);d.revenue+=revenue;d.profit+=revenue-saleCost(x);}
 const now=index.get(day),before=index.get(yesterday);
 const recent=db.sales.slice().sort(byDate).slice(0,4),products=db.products.filter(validStock),low=products.filter(p=>p.qty<=(p.min??1));
 const available=products.reduce((t,p)=>t+p.qty,0),zero=low.filter(p=>p.qty===0).length,lowQty=low.length-zero;
 const shortcut=(a,id,title,sub,ic)=>'<button type="button" class="home-action" data-action="'+a+'" data-id="'+h(id)+'">'+icon(ic)+'<span><strong>'+h(title)+'</strong>'+(sub?'<small>'+h(sub)+'</small>':"")+'</span></button>';
 const urgent=urgentNotice();
 return urgent+
 '<section class="home-primary">'+sectionHead("Hoje",longDate(day,{weekday:"long",day:"numeric",month:"long"}),action("open-today","Ver caixa","","secondary small"))+
 '<div class="home-main-value"><span>Receita de vendas</span><strong class="'+fit(money(now.revenue))+'">'+money(now.revenue)+'</strong></div>'+
 compact([["Vendas",now.count],["Unidades",now.units],["Lucro",money(now.profit)]])+
 '<p class="hero-note">'+(before.count?"Ontem: "+h(money(before.revenue))+" em "+plural(before.count,"venda","vendas"):"Ontem não houve vendas registradas.")+'</p></section>'+
 '<section class="screen-section dashboard-shortcuts" aria-label="Acesso rápido"><div class="home-action-grid">'+shortcut("new-client","","Novo cliente","","clients")+shortcut("navigate","stock","Estoque",available+" un.","stock")+shortcut("navigate","sales","Vendas","","sales")+shortcut("new-entry","","Lançar no caixa","","finance")+'</div></section>'+(urgent?"":reminder())+
 (low.length?'<section class="screen-section dashboard-attention">'+sectionHead("Atenção no estoque","",action("stock-attention","Ver todos","","quiet small"))+'<div class="home-action-grid">'+(zero?shortcut("stock-zero","",plural(zero,"produto","produtos"),"Sem estoque","stock"):"")+(lowQty?shortcut("stock-low","",plural(lowQty,"produto","produtos"),"Estoque baixo","stock"):"")+'</div></section>':"")+
 '<section class="screen-section dashboard-recent">'+sectionHead("Últimas vendas","",action("navigate","Ver todas","sales","quiet small"))+'<div class="home-recent">'+(recent.length?recent.map(x=>'<button type="button" class="home-row'+(x.status==="cancelled"?" is-cancelled":"")+'" data-action="view-sale" data-id="'+h(x.id)+'"><span class="home-row-icon">'+icon("sales")+'</span><span class="list-info"><strong>'+h(clientName(x.clientId))+'</strong><span class="list-sub">'+h(dayTitle(x.date))+', '+totalUnits(x)+' un.'+(x.payment?", "+h(x.payment.replace(/^Cartão de (.)/,(_,c)=>c.toUpperCase())):"")+'</span>'+(x.status==="cancelled"?pill("Cancelada","red"):"")+'</span><strong class="list-value">'+money(totalSale(x))+'</strong>'+chevron+'</button>').join(""):empty("Nenhuma venda registrada. Toque em Vender para começar."))+'</div></section>'+
 '<section class="overview-hero">'+sectionHead("Últimos 30 dias",date(start).slice(0,5)+" a "+date(day).slice(0,5),action("navigate","Ver financeiro","finance","quiet small"))+'<div class="metrics summary-pair">'+metric("Receita de vendas",money(fin.revenue),"","positive")+metric("Lucro líquido",money(fin.profit),"Após custos e despesas",fin.profit>=0?"positive":"negative")+'</div>'+salesChart(days)+compact([["Clientes ativos",s.active],["Novos cadastros",s.newClients],["Unidades vendidas",s.units30],["Clientes recorrentes",s.recurring]])+
 filterPanel("dash-stats","Mais indicadores",compact([["Vendas confirmadas",s.visits30],["Clientes arquivados",s.archived],["Variações em atenção",low.length]])+'<div class="list-actions">'+action("navigate","Ver clientes","clients")+'</div>')+'</section>';
}

/* Vendas em lista: usada no histórico e na ficha do cliente. */
function saleCard(s,includeCustomer){
 const cancelled=s.status==="cancelled",items=s.items.map(i=>i.qty+" × "+productName(i)).join("\n");
 return '<article class="list-card sale-card'+(cancelled?" is-cancelled":"")+'"><div class="list-top"><div class="list-info"><div class="list-title">'+h(includeCustomer?clientName(s.clientId):dayTitle(s.date))+'</div><div class="list-sub">'+(includeCustomer?"":date(s.date)+", ")+h(s.payment||"Pagamento não informado")+'</div></div><div class="list-value">'+money(totalSale(s))+'</div></div><p class="item-summary">'+h(items)+'</p><div class="card-foot"><div class="list-meta">'+(cancelled?pill("Cancelada","red"):labelValue("Unidades",totalUnits(s)))+'</div><div class="card-actions">'+action("view-sale","Detalhes",s.id,"quiet small")+(cancelled?"":action("edit-sale","Editar",s.id,"quiet small"))+'</div></div></article>';
}
function tableHistory(sales,key,includeCustomer=true){
 const totals=new Map();
 if(includeCustomer)for(const s of sales)if(s.status==="active")totals.set(s.date,(totals.get(s.date)||0)+totalSale(s));
 return pagedList(key,sales,(s,i,all)=>(includeCustomer?dayHeader(s,i,all,money(totals.get(s.date)||0)):"")+saleCard(s,includeCustomer),empty("Nenhuma venda encontrada."));
}

/* Clientes */
function clientResults(){
 const statsByClient=C.clientStatsMap(db);
 const list=db.clients.map(c=>({c,s:statsByClient.get(c.id)})).filter(({c,s})=>matchesClient(c,state.clientSearch)&&({all:true,active:s.active,new:s.isNew,recurring:s.recurring,archived:!s.active&&!!s.lastDate,never:!s.lastDate}[state.clientFilter]));
 list.sort((a,b)=>String(b.s.lastDate||"").localeCompare(String(a.s.lastDate||""))||a.c.name.localeCompare(b.c.name,"pt-BR"));
 return '<div class="result-count" role="status">'+plural(list.length,"cliente","clientes")+'</div>'+pagedList("clients",list,({c,s})=>'<button type="button" class="list-card client-card client-open" data-action="view-client" data-id="'+h(c.id)+'"><span class="avatar" aria-hidden="true">'+h(initials(c.name))+'</span><span class="list-info"><span class="list-title">'+h(c.name)+'</span><span class="list-sub">'+h(c.phone||"Sem telefone")+'</span></span><span class="list-side"><strong class="list-value">'+money(s.spent30)+'</strong><span class="list-sub">'+s.units30+' un. em 30 dias</span></span><span class="list-meta">'+statusClient(s)+(s.isNew?pill("Novo","new-client"):"")+(s.daysSince!=null?'<span>Comprou '+daysAgo(s.daysSince)+'</span>':"")+'</span></button>',empty("Nenhum cliente encontrado.",action("new-client","+ Cadastrar cliente")));
}
function clients(){
 const ss=C.stats(db);
 const options=[["all","Todos"],["active","Ativos"],["new","Novos"],["recurring","Recorrentes"],["archived","Arquivados"],["never","Sem compra"]];
 return '<section class="screen-section">'+sectionHead("Carteira de clientes","Compras dos últimos 30 dias",action("new-client","+ Novo","","primary"))+search("clientSearch","Buscar nome ou telefone")+compact([["Ativos",ss.active,["clientFilter","active"]],["Novos cadastros",ss.newClients,["clientFilter","new"]],["Recorrentes",ss.recurring,["clientFilter","recurring"]],["Arquivados",ss.archived,["clientFilter","archived"]]])+
 '<div class="results-block">'+listFilter("clientFilter",options,"Filtrar clientes")+'<div id="client-results">'+clientResults()+'</div></div></section>';
}
function clientDialog(id=""){
 const c=db.clients.find(c=>c.id===id)||{};
 dialog(id?"Editar cliente":"Novo cliente",'<form><div class="form-grid">'+nameInput("name",c.name||"","required maxlength=140")+phoneInput("phone",c.phone||"")+labelInput("Data de cadastro","createdAt",c.createdAt??(id?"":today()),"date",'max="'+today()+'"')+note("notes",c.notes)+'</div>'+formFooter("Salvar cliente")+'</form>',f=>{const data={name:f.get("name"),phone:f.get("phone"),createdAt:f.get("createdAt")||null,notes:f.get("notes")};finish(id?C.updateClient(db,id,data):C.addClient(db,data),"Cliente salvo.");});
}
function viewClient(id){
 const c=db.clients.find(x=>x.id===id);if(!c)return;
 const s=C.clientStats(db,id),legacy=c.legacy||[],phone=phoneE164(c.phone);
 lists.delete("client-sales");
 dialog("Ficha do cliente",'<div class="stack"><div class="profile-head"><span class="avatar large" aria-hidden="true">'+h(initials(c.name))+'</span><div class="list-info"><h2>'+h(c.name)+'</h2><p>'+h(c.phone||"Sem telefone")+'</p></div>'+statusClient(s)+'</div><div class="list-actions profile-actions">'+action("new-sale","Nova venda",id,"primary")+(phone?'<a class="button secondary" href="https://wa.me/'+phone+'" target="_blank" rel="noopener noreferrer">WhatsApp</a><a class="button secondary" href="tel:+'+phone+'">Ligar</a>':"")+action("edit-client","Editar",id,"secondary","Editar cadastro")+'</div>'+
 (c.notes?'<div class="notice">'+h(c.notes)+'</div>':"")+
 '<section class="screen-section">'+sectionHead("Últimos 30 dias","","","h3")+compact([["Última compra",date(s.lastDate)],["Dias sem comprar",s.daysSince??"—"],["Unidades",s.units30],["Compras",s.visits30],["Gasto no período",money(s.spent30)]])+'</section>'+
 '<section class="screen-section">'+sectionHead("Produtos dos últimos 30 dias","","","h3")+((s.items30||[]).length?listWrap(s.items30.slice().sort((a,b)=>b.qty-a.qty).map(i=>'<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(productName(i))+'</div><div class="list-sub">'+units(i.qty)+'</div></div><div class="list-value">'+money(i.spent)+'</div></div></article>').join("")):empty("Nenhum produto comprado no período."))+'</section>'+
 filterPanel("client-lifetime-"+id,"Resumo de todo o histórico",compact([["Cadastro",date(c.createdAt)],["Primeira compra",date(s.firstDate)],["Total de unidades",s.unitsTotal],["Compras totais",s.visitsTotal],["Total gasto",money(s.spentTotal)]]))+
 ((legacy.length||(s.legacyDates||[]).length)?filterPanel("client-legacy-"+id,"Histórico parcial importado",'<div class="notice warn">O programa antigo guardava somente a data inicial e o contador do cartão. Esses dados não entram nos indicadores atuais.<br>'+legacy.map(l=>"Data inicial: "+date(l.startDate)+". Contador antigo: "+h(l.purchases??"—")).join("<br>")+(legacy.length?"":(s.legacyDates||[]).map(date).join(", "))+'</div>'):"")+
 '<section class="screen-section">'+sectionHead("Histórico completo de vendas","","","h3")+tableHistory(db.sales.filter(s=>s.clientId===id).sort(byDate),"client-sales",false)+'</section></div>');
}

/* Estoque */
function stockResults(){
 const prods=db.products.filter(validStock);
 const movementName=m=>productName(m)||productName(db.products.find(p=>p.id===m.productId))||m.productId;
 if(state.stockTab==="history"){
  const history=db.movements.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.recordedAt||"").localeCompare(String(a.recordedAt||""))).filter(m=>contains(movementName(m)+" "+m.reason,state.stockSearch));
  return pagedList("movements",history,(m,i,all)=>dayHeader(m,i,all)+'<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(movementName(m))+'</div><div class="list-sub">'+h(m.reason)+'</div></div>'+pill((m.delta>0?"+":"")+m.delta+" un.",m.delta>0?"green":"")+'</div></article>',empty("Nenhuma movimentação registrada."));
 }
 if(state.stockTab==="archived"){
  const archived=db.products.filter(p=>!validStock(p)&&contains(productName(p),state.stockSearch));
  return pagedList("archived",archived,p=>'<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(productName(p))+'</div><div class="list-sub">Arquivado, '+units(p.qty)+'</div></div></div><div class="list-actions">'+action("restore-product","Reativar",p.id,"secondary")+action("stock-plus","Ajustar estoque",p.id,"secondary")+'</div></article>',empty("Nenhuma variação arquivada."));
 }
 const visible=prods.filter(p=>contains(productName(p),state.stockSearch)&&({all:true,attention:p.qty<=(p.min??1),low:p.qty>0&&p.qty<=(p.min??1),zero:p.qty===0}[state.stockFilter]));
 const brands=[...new Set([...(db.catalog?.brands||[]).map(b=>typeof b==="string"?b:b.name),...(db.catalog?.models||[]).map(m=>m.brand),...prods.map(p=>p.brand)])].filter(Boolean).sort();
 const productRows=ps=>ps.map(p=>'<div class="stock-row"><button type="button" class="stock-info" data-action="view-product" data-id="'+h(p.id)+'"><span class="list-title">'+h(p.flavor)+'</span><span class="list-meta"><span>'+money(p.price)+'</span>'+stockPill(p)+'</span></button><div class="stock-actions">'+action("stock-subtract","−",p.id,"secondary stock-step","Registrar saída de "+p.flavor)+action("stock-add","+",p.id,"secondary stock-step","Registrar entrada de "+p.flavor)+'</div></div>').join("");
 let groupIndex=0;
 const group=brands.map(brand=>{
  const models=[...new Set([...(db.catalog?.models||[]).filter(m=>m.brand===brand).map(m=>m.model),...prods.filter(p=>p.brand===brand).map(p=>p.model)])].sort();
  if(!models.length&&state.stockFilter==="all"&&contains(brand,state.stockSearch))return '<article class="list-card">'+sectionHead(brand,"Marca sem modelos cadastrados.",action("new-model","+ Modelo",brand),"h3")+'</article>';
  return models.map(model=>{
   const items=visible.filter(p=>p.brand===brand&&p.model===model),meta=(db.catalog?.models||[]).find(m=>m.brand===brand&&m.model===model),ref=encodeURIComponent(JSON.stringify([brand,model]));
   if(!items.length&&(state.stockFilter!=="all"||!contains(brand+" "+model,state.stockSearch)))return "";
   const key="stock-model-"+ref,first=groupIndex++===0;
   const open=state.stockSearch||state.stockFilter!=="all"||detailOpen(key,first);
   return '<details class="stock-model" data-expand="'+h(key)+'" '+(open?"open":"")+'><summary><span class="stock-model-name">'+h(brand+" "+model)+'</span><span class="small-text">'+items.reduce((v,p)=>v+p.qty,0)+' un.</span>'+chevron+'</summary><div class="group-body">'+(items.length?'<div class="stock-rows">'+productRows(items)+'</div>':empty("Modelo sem variações cadastradas."))+'<div class="card-foot"><span class="list-sub">'+(meta?"Custo "+money(meta.cost):"")+'</span><div class="card-actions">'+action("new-variant","+ Variação",ref,"quiet small")+action("edit-model","Editar modelo",ref,"quiet small")+'</div></div></div></details>';
  }).join("");
 }).join("");
 return '<div class="result-count" role="status">'+plural(visible.length,"variação","variações")+'</div><div class="groups">'+(group||empty("Nenhum produto encontrado.",action("new-product","+ Cadastrar produto")))+'</div>';
}
function inventory(){
 const prods=db.products.filter(validStock),total=prods.reduce((t,p)=>t+p.qty,0),val=prods.reduce((t,p)=>t+p.qty*p.cost,0),low=prods.filter(p=>p.qty>0&&p.qty<=(p.min??1)).length,zero=prods.filter(p=>p.qty===0).length;
 const filters=[["all","Todos"],["attention","Atenção"],["low","Estoque baixo"],["zero","Sem estoque"]],products=state.stockTab==="inventory";
 return '<section class="screen-section">'+sectionHead("Seus produtos","",action("new-product","+ Produto","","primary"))+search("stockSearch","Buscar marca, modelo ou sabor")+compact([["Unidades disponíveis",total],["Valor em estoque",money(val)],["Estoque baixo",low,["stockFilter","low"]],["Sem estoque",zero,["stockFilter","zero"]]])+
 seg("stockTab",[["inventory","Produtos"],["history","Movimentos"],["archived","Arquivados"]])+
 '<div class="results-block">'+(products?listFilter("stockFilter",filters,"Filtrar estoque"):"")+'<div id="stock-results">'+stockResults()+'</div></div>'+
 (products?'<div class="list-actions catalog-actions">'+action("new-brand","+ Marca","","secondary")+action("new-model","+ Modelo","","secondary")+'</div>':"")+'</section>';
}
function viewProduct(id){
 const p=db.products.find(x=>x.id===id);if(!p)return;
 const moves=db.movements.filter(x=>x.productId===id).sort(byDate).slice(0,12);
 dialog("Produto",'<div class="stack"><div class="profile-head"><div class="list-info"><p>'+h(modelName(p))+'</p><h2>'+h(p.flavor)+'</h2></div>'+stockPill(p)+'</div><div class="list-actions profile-actions">'+(validStock(p)&&p.qty>0?action("sell-product","Vender",id,"primary"):"")+action("stock-add","+ Entrada",id,"secondary")+action("stock-subtract","− Saída",id,"secondary")+'</div>'+compact([["Custo",money(p.cost)],["Preço de venda",money(p.price)],["Estoque mínimo",p.min??1]])+'<div class="list-actions">'+action("edit-product","Editar cadastro",id,"secondary")+(validStock(p)&&p.qty===0?action("archive-product","Arquivar",id,"secondary"):(!validStock(p)?action("restore-product","Reativar",id,"secondary"):""))+'</div><section class="screen-section">'+sectionHead("Movimentos recentes","","","h3")+(moves.length?listWrap(moves.map(m=>'<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(m.reason)+'</div><div class="list-sub">'+date(m.date)+(m.to!==undefined?", saldo "+m.to:"")+'</div></div>'+pill((m.delta>0?"+":"")+m.delta+" un.",m.delta>0?"green":"")+'</div>'+(m.saleId&&db.sales.some(s=>s.id===m.saleId)?action("view-sale","Ver venda",m.saleId,"quiet small link-button"):"")+'</article>').join("")):empty("Nenhuma movimentação registrada."))+'</section></div>');
}
function productDialog(id="",defaults={}){
 const p=db.products.find(x=>x.id===id)||defaults;
 const brandList=[...new Set([...(db.catalog?.brands||[]),...db.products.map(p=>p.brand)])].filter(x=>typeof x==="string");
 const modelList=[...new Set([...(db.catalog?.models||[]).map(m=>m.model),...db.products.map(p=>p.model)])];
 dialog(id?"Editar produto":"Cadastrar produto",'<form><div class="form-grid">'+catalogInput("Marca","brand",p.brand||"","required list=brands")+catalogInput("Modelo","model",p.model||"","required list=models")+catalogInput("Variação / sabor","flavor",p.flavor||"","required")+(id?labelInput("Quantidade atual (alterar em + / −)","qty",p.qty||0,"number","readonly"):labelInput("Estoque inicial","qty",p.qty||0,"number","required min=0 step=1"))+moneyInput("Custo unitário (R$)","cost",p.cost)+moneyInput("Preço padrão (R$)","price",p.price)+labelInput("Quantidade mínima","min",p.min??1,"number","required min=0 step=1")+'</div><datalist id="brands">'+brandList.map(b=>'<option value="'+h(b)+'">').join("")+'</datalist><datalist id="models">'+modelList.map(m=>'<option value="'+h(m)+'">').join("")+'</datalist>'+formFooter("Salvar produto")+'</form>',f=>{const data={brand:f.get("brand"),model:f.get("model"),flavor:f.get("flavor"),qty:Number(f.get("qty")),cost:C.cents(f.get("cost")),price:C.cents(f.get("price")),min:Number(f.get("min"))};if(id)delete data.qty;const meta=(db.catalog?.models||[]).find(m=>norm(m.brand)===norm(data.brand)&&norm(m.model)===norm(data.model));if(meta&&meta.cost!==data.cost&&!confirm("Este custo é compartilhado por todas as variantes do modelo. Atualizar o custo padrão?"))return;finish(id?C.updateProduct(db,id,data):C.addProduct(db,data),"Produto salvo.");});
 const form=$("#dialog-body form");if(!id){const prefill=()=>{const meta=(db.catalog?.models||[]).find(m=>norm(m.brand)===norm(form.elements.brand.value.trim())&&norm(m.model)===norm(form.elements.model.value.trim()));if(meta){for(const [name,value] of [["cost",dec(meta.cost)],["price",dec(meta.price)],["min",meta.min]]){form.elements[name].value=value;form.elements[name].setCustomValidity("");}}};form.elements.brand.addEventListener("change",prefill);form.elements.model.addEventListener("change",prefill);}
}
function catalogDialog(kind,brand="",model=""){
 const p=(db.catalog?.models||[]).find(x=>x.brand===brand&&x.model===model)||{};
 const html=kind==="brand"?catalogInput("Nome da marca","brand","","required maxlength=100"):catalogInput("Marca","brand",brand,model?"required readonly":"required")+catalogInput("Modelo","model",model,model?"required readonly":"required")+moneyInput("Custo unitário padrão (R$)","cost",p.cost)+moneyInput("Preço padrão (R$)","price",p.price)+labelInput("Estoque mínimo","min",p.min??1,"number","required min=0 step=1");
 dialog(kind==="brand"?"Nova marca":model?"Editar modelo":"Novo modelo",'<form><div class="form-grid">'+html+'</div>'+formFooter()+'</form>',f=>{const next=kind==="brand"?C.addCatalogBrand(db,f.get("brand")):C.upsertCatalogModel(db,{brand:f.get("brand"),model:f.get("model"),cost:C.cents(f.get("cost")),price:C.cents(f.get("price")),min:Number(f.get("min"))});finish(next,"Catálogo salvo.");});
}
const REASONS={"1":["Reposição","Devolução","Contagem de estoque"],"-1":["Perda ou avaria","Uso interno","Contagem de estoque"]};
function stockDialog(id,operation="1"){
 const p=db.products.find(x=>x.id===id);if(!p)return;
 dialog("Ajustar estoque",'<form id="stock-form"><div class="profile-head"><div class="list-info"><p>'+h(modelName(p))+'</p><h2>'+h(p.flavor)+'</h2></div>'+stockPill(p)+'</div><div class="form-grid">'+fieldSelect("Operação","operation",[["1","Entrada de unidades"],["-1","Saída / ajuste de unidades"]],operation)+labelInput("Quantidade","qty",1,"number","required min=1 step=1")+'<div class="full reason-field">'+labelInput("Motivo","reason","","text","required maxlength=200 autocomplete=off")+'<div id="reason-options" class="chips wrap"></div></div>'+labelInput("Data","date",today(),"date",'required max="'+today()+'"')+'</div><p id="stock-preview" class="stock-preview" role="status"></p><div class="notice">Use esta tela só para ajustes. Compras de clientes são registradas em Vender.</div>'+formFooter("Confirmar ajuste")+'</form>',f=>finish(C.adjustStock(db,id,Number(f.get("operation"))*Number(f.get("qty")),f.get("reason"),f.get("date")),"Estoque atualizado."));
 const form=$("#stock-form"),refresh=()=>{
  const op=form.elements.operation.value,next=p.qty+Number(op)*(Number(form.elements.qty.value)||0);
  $("#stock-preview").textContent=next<0?"Só há "+units(p.qty)+" em estoque.":"Saldo depois do ajuste: "+units(next);
  $("#reason-options").innerHTML=REASONS[op].map(r=>'<button type="button" class="chip" data-action="pick-reason" data-id="'+h(r)+'" aria-pressed="'+(form.elements.reason.value===r)+'">'+h(r)+'</button>').join("");
 };
 form.addEventListener("input",refresh);form.addEventListener("change",refresh);refresh();
}

/* Histórico de vendas */
function saleResults(){
 const list=db.sales.filter(s=>(state.saleStatus==="all"||s.status===state.saleStatus)&&(!state.saleStart||s.date>=state.saleStart)&&(!state.saleEnd||s.date<=state.saleEnd)&&contains(clientName(s.clientId)+" "+s.items.map(productName).join(" ")+" "+(s.payment||""),state.saleSearch)).sort(byDate);
 const active=list.filter(s=>s.status==="active");
 return '<div class="metrics summary-pair">'+metric("Receita",money(active.reduce((v,s)=>v+totalSale(s),0)),"","positive")+metric("Lucro das vendas",money(active.reduce((v,s)=>v+totalSale(s)-saleCost(s),0)))+'</div><div class="result-count" role="status">'+plural(list.length,"venda","vendas")+(active.length!==list.length?", "+plural(active.length,"confirmada","confirmadas"):"")+", "+units(active.reduce((v,s)=>v+totalUnits(s),0))+'</div>'+tableHistory(list,"sales");
}
function sales(){
 const hasDates=Boolean(state.saleStart||state.saleEnd);
 return '<section class="screen-section">'+sectionHead("Histórico de vendas","",action("new-sale","+ Nova","","primary"))+search("saleSearch","Buscar cliente, produto ou pagamento")+seg("saleStatus",[["all","Todas"],["active","Confirmadas"],["cancelled","Canceladas"]])+filterPanel("sales-date-filter",hasDates?"Período selecionado":"Filtrar por data",'<div class="form-grid two"><label>De<input type="date" data-state="saleStart" value="'+h(state.saleStart)+'"></label><label>Até<input type="date" data-state="saleEnd" value="'+h(state.saleEnd)+'"></label></div><div class="list-actions">'+action("reset-sales-filter","Limpar datas","","secondary")+'</div>',hasDates)+'<div id="sale-results">'+saleResults()+'</div></section>';
}

/* Rascunho da venda. O iPhone pode descartar o app quando você troca para o banco ou o WhatsApp:
   o pedido fica guardado neste aparelho até ser confirmado, descartado ou completar DRAFT_HOURS. */
function readDraft(){
 const d=local.get(DRAFT);
 if(!d||!Array.isArray(d.items)||!(Date.now()-d.at<DRAFT_HOURS*36e5))return null;
 const items=d.items.filter(i=>Number.isSafeInteger(i?.qty)&&i.qty>0&&Number.isSafeInteger(i.price)&&i.price>=0&&db.products.some(p=>p.id===i.productId&&validStock(p)&&p.qty>0));
 return items.length?{...d,items}:null;
}
const clearDraft=()=>local.remove(DRAFT);
function saveDraft(){
 const f=$("#sale-form");if(!f||editingSale)return;
 const items=[...f.querySelectorAll(".line-item")].map(r=>({productId:r.querySelector("[name=productId]").value,qty:Number(r.querySelector("[name=qty]").value)||1,price:parseMoney(r.querySelector("[name=price]").value)??0}));
 if(!items.length){clearDraft();return;}
 const e=f.elements;
 local.set(DRAFT,{at:Date.now(),day:today(),items,mode:saleClientMode,clientId:e.clientId.value,newName:e.newClientName.value,newPhone:e.newClientPhone.value,payment:e.payment.value,date:e.date.value,add:parseMoney(e.add.value)??0,freight:parseMoney(e.freight.value)??0,notes:e.notes.value});
}

/* Vender */
const SALE_PAGE=6;
let editingSale=null, saleClientMode="walkin", saleBrand="", saleLimit=SALE_PAGE, saleRank=new Map();
function saleDialog(id="",clientId="",productId=""){
 const s=db.sales.find(s=>s.id===id)||{},products=db.products.filter(p=>validStock(p)&&p.qty>0);
 if(!products.length&&!s.id){dialog("Registrar venda",empty("Nenhum produto com estoque disponível.",db.products.length?action("navigate","Ver estoque","stock","primary"):action("new-product","+ Novo produto","","primary")));return;}
 editingSale=s.id?s:null;
 const draft=s.id?null:readDraft(),from=draft||s;
 const known=draft&&draft.mode==="existing"&&db.clients.some(c=>c.id===draft.clientId)?draft.clientId:"";
 const selectedClient=s.id?(s.clientId||"__walkin__"):(clientId||known||"__walkin__");
 const newClient=draft&&draft.mode==="new"&&!clientId;
 saleClientMode=newClient?"new":selectedClient==="__walkin__"?"walkin":"existing";
 saleBrand="";saleLimit=SALE_PAGE;
 // Mais vendidos dos últimos 30 dias primeiro: a maioria das vendas sai sem abrir o teclado.
 saleRank=new Map();const since=dayShift(today(),-29);
 for(const x of db.sales)if(x.status==="active"&&x.date>=since)for(const i of x.items)saleRank.set(i.productId,(saleRank.get(i.productId)||0)+i.qty);
 const saleDate=s.date||(draft&&draft.date!==draft.day&&draft.date)||today();
 dialog(id?"Editar venda":"Nova venda",'<form id="sale-form" class="sale-form"><div class="sale-scroll">'+
 (draft?'<div class="notice draft-notice"><span>Pedido em andamento recuperado.</span>'+action("discard-draft","Começar do zero","sale","quiet small")+'</div>':"")+
 '<section class="form-section"><h3>Produtos</h3><input id="sale-product-search" class="search" type="search" placeholder="Buscar marca, modelo ou sabor" aria-label="Buscar produto" enterkeyhint="search" '+plainText+'><div id="sale-brands" class="chips" role="group" aria-label="Filtrar por marca"></div><div id="sale-product-results" class="sale-product-grid"></div></section>'+
 '<section id="sale-order" class="form-section"><div class="section-head"><h3 id="sale-order-title" tabindex="-1">Pedido</h3><span id="sale-item-count" class="muted small-text">0 unidades</span></div><div id="sale-cart-empty" class="sale-cart-empty">Toque em um produto para adicionar.</div><div id="sale-lines" class="line-items"></div></section>'+
 '<section class="form-section"><h3>Cliente</h3><input type="hidden" name="clientId" value="'+h(newClient?"__walkin__":selectedClient)+'"><details id="sale-client-picker" class="sale-client-picker filter-panel"><summary><span id="sale-client-summary" class="sale-client-summary"></span>'+chevron+'</summary><div class="filter-body"><input id="sale-client-search" class="search" type="search" placeholder="Buscar nome ou telefone" aria-label="Buscar cliente" enterkeyhint="search" '+plainText+'><div id="sale-client-results" class="picker-results"></div><div class="list-actions">'+action("quick-client-sale","+ Novo cliente","","secondary")+action("walkin-sale","Venda avulsa","","secondary")+'</div><div id="sale-new-client" '+(newClient?"":"hidden")+'><div class="form-grid">'+nameInput("newClientName",newClient?draft.newName:"","maxlength=140")+phoneInput("newClientPhone",newClient?draft.newPhone:"")+'</div><p class="small-text muted">O cadastro será criado junto com a venda.</p></div></div></details></section>'+
 '<section class="form-section"><h3>Pagamento</h3><input type="hidden" name="payment" value="'+h(from.payment||"")+'"><div class="payment-options" id="payment-options"></div></section>'+
 '<details class="filter-panel" '+((id&&s.date!==today()||from.add||from.freight||from.notes||saleDate!==today())?"open":"")+'><summary>Data, custos adicionais e observações'+chevron+'</summary><div class="filter-body form-grid">'+labelInput("Data da venda","date",saleDate,"date",'required max="'+today()+'"')+moneyInput("Custo adicional total (R$)","add",from.add)+moneyInput("Frete (custo total, R$)","freight",from.freight)+note("notes",from.notes)+'</div></details><div id="sale-totals" class="sale-totals"></div></div>'+
 '<div class="sale-checkout"><div class="notice error form-error" role="alert" hidden></div><div class="checkout-row"><div id="sale-order-shortcut" class="checkout-summary" hidden><button type="button" data-action="view-sale-order" aria-label="Ver pedido"><span class="small-text"><span id="sale-order-count">0 unidades</span></span><strong id="sale-order-total">R$ 0,00</strong><span id="sale-order-context" class="small-text"></span></button></div><button type="submit" class="primary">'+(id?"Salvar alterações":"Confirmar venda")+'</button></div></div></form>',(f,form)=>{
 const items=[...form.querySelectorAll(".line-item")].map(r=>({productId:r.querySelector("[name=productId]").value,qty:Number(r.querySelector("[name=qty]").value),price:C.cents(r.querySelector("[name=price]").value)}));
 if(!items.length)throw Error("Adicione ao menos um produto.");
 let source=db,selected=f.get("clientId");
 if(saleClientMode==="new"){
   source=C.addClient(db,{name:f.get("newClientName"),phone:f.get("newClientPhone"),createdAt:today()});
   selected=source.clients[source.clients.length-1].id;
 }
 const next=C.saveSale(source,{...(id?{id}:{}),clientId:selected==="__walkin__"?null:selected,date:f.get("date"),payment:f.get("payment"),notes:f.get("notes"),add:C.cents(f.get("add")),freight:C.cents(f.get("freight")),items});
 const saved=id?next.sales.find(x=>x.id===id):next.sales[next.sales.length-1];
 persist(next,id?"Venda atualizada.":"Venda registrada.");
 // Só depois de gravada: se a gravação falhar, o pedido continua na tela e no rascunho.
 if(!id){clearDraft();render();}
 saleReceipt(saved,!!id);
 });
 $("#sale-client-search").addEventListener("input",renderSaleClients);
 $("#sale-product-search").addEventListener("input",()=>{saleBrand="";saleLimit=SALE_PAGE;renderSaleBrands();renderSaleProducts();});
 $("#sale-form").addEventListener("input",e=>{const err=$("#sale-form .form-error");if(err)err.hidden=true;saleTotals();if(e.target.name==="qty")renderSaleProducts();if(saleClientMode==="new"&&["newClientName","newClientPhone"].includes(e.target.name))renderSaleClientSummary();});
 $("#sale-form").addEventListener("invalid",e=>{const panel=e.target.closest("details");if(panel)panel.open=true;},true);
 for(const item of from.items||[]){
   // O estoque pode ter mudado desde o rascunho: nunca recuperar mais do que há disponível.
   const qty=draft?Math.min(item.qty,saleProductAvailable(item.productId)-saleSelectedUnits(item.productId)):item.qty;
   if(qty>0)addSaleLine({...item,qty});
 }
 if(productId)pickSaleProduct(productId);
 if(newClient){$("#sale-client-picker").open=true;$("#sale-form").elements.newClientName.required=true;}
 renderSaleBrands();renderSaleProducts();renderSaleClients();renderSaleClientSummary();renderPayment();saleTotals();
}
const saleProductAvailable=id=>{const p=db.products.find(x=>x.id===id);return (p?.qty||0)+(editingSale?.items||[]).filter(i=>i.productId===id).reduce((v,i)=>v+i.qty,0);};
const saleSelectedUnits=(id,except)=>[...$("#sale-lines").querySelectorAll(".line-item")].filter(r=>r!==except&&r.querySelector("[name=productId]").value===id).reduce((v,r)=>v+(Number(r.querySelector("[name=qty]").value)||0),0);
const saleCandidate=p=>(validStock(p)&&p.qty>0)||(editingSale?.items||[]).some(i=>i.productId===p.id);
function renderSaleBrands(){
 const el=$("#sale-brands");if(!el)return;
 const brands=[...new Set(db.products.filter(saleCandidate).map(p=>p.brand))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 el.hidden=brands.length<2;
 el.innerHTML=[["",saleRank.size?"Mais vendidos":"Todas"],...brands.map(b=>[b,b])].map(([v,l])=>'<button type="button" class="chip" data-action="sale-brand" data-id="'+h(v)+'" aria-pressed="'+(saleBrand===v&&!$("#sale-product-search").value.trim())+'">'+h(l)+'</button>').join("");
}
function renderSaleProducts(){
 const el=$("#sale-product-results");if(!el)return;
 const q=$("#sale-product-search").value.trim(),byName=(a,b)=>productName(a).localeCompare(productName(b),"pt-BR");
 const matches=db.products.filter(p=>saleCandidate(p)&&(!saleBrand||p.brand===saleBrand)&&contains(productName(p),q)).sort((a,b)=>(saleBrand?0:(saleRank.get(b.id)||0)-(saleRank.get(a.id)||0))||byName(a,b));
 const shown=matches.slice(0,saleBrand?Math.max(saleLimit,12):saleLimit),left=matches.length-shown.length;
 el.innerHTML=shown.map(p=>{const selected=saleSelectedUnits(p.id),free=saleProductAvailable(p.id)-selected;return '<button type="button" class="sale-product-option'+(selected?" is-selected":"")+'" data-action="pick-sale-product" data-id="'+h(p.id)+'" '+(free<=0?"disabled":"")+'><span class="list-info"><span class="list-sub">'+h(modelName(p))+'</span><strong>'+h(p.flavor)+'</strong></span><span class="list-side"><strong>'+money(p.price)+'</strong><span class="list-sub">'+(free>0?free+" disp.":"Esgotado")+'</span></span><span class="product-add">'+(selected?selected+'<span class="sr-only"> no pedido</span>':'<span aria-hidden="true">+</span>')+'</span></button>';}).join("")+(left>0?action("more-sale-products","Mostrar mais "+Math.min(left,12)+" de "+left,"","quiet more-button"):"")+(matches.length?"":'<p class="small-text muted">Nenhum produto disponível para essa busca.</p>');
}
function addSaleLine(item={}){
 const list=$("#sale-lines");if(!list||!item.productId)return;
 const p=db.products.find(p=>p.id===item.productId);if(!p)return;
 const row=document.createElement("div");row.className="line-item";
 row.innerHTML='<input type="hidden" name="productId" value="'+h(item.productId)+'"><div class="cart-title"><div class="list-info"><div class="list-sub">'+h(item.brand?item.brand+" "+item.model:modelName(p))+'</div><strong>'+h(item.flavor||p.flavor)+'</strong></div><span class="cart-subtotal"></span>'+action("remove-line","×","","quiet icon-button","Remover item")+'</div><div class="cart-controls"><div class="qty-buttons">'+action("qty-minus","−","","qty-step","Diminuir quantidade")+'<input aria-label="Quantidade" name="qty" type="number" inputmode="numeric" value="'+h(item.qty||1)+'" required min="1" step="1">'+action("qty-plus","+","","qty-step","Aumentar quantidade")+'</div><div class="sale-price">'+moneyInput("Preço un.","price",item.price??p.price)+'</div></div>';
 list.append(row);saleTotals();
}
function renderSaleClients(){
 const el=$("#sale-client-results");if(!el)return;
 const q=$("#sale-client-search").value.trim(),last=new Map();
 // Sem busca, quem comprou por último aparece primeiro.
 for(const s of db.sales)if(s.clientId&&s.status==="active"&&s.date>(last.get(s.clientId)||""))last.set(s.clientId,s.date);
 const matches=db.clients.filter(c=>matchesClient(c,q)).sort((a,b)=>(q?0:(last.get(b.id)||"").localeCompare(last.get(a.id)||""))||a.name.localeCompare(b.name,"pt-BR")),limit=q?8:4;
 el.innerHTML=matches.slice(0,limit).map(c=>'<button type="button" class="picker-option" data-action="pick-sale-client" data-id="'+h(c.id)+'"><span class="avatar" aria-hidden="true">'+h(initials(c.name))+'</span><span class="list-info"><strong>'+h(c.name)+'</strong><span class="list-sub">'+h(c.phone||"Sem telefone")+'</span></span></button>').join("")+(matches.length?"":'<p class="small-text muted">Nenhum cliente encontrado.</p>')+(matches.length>limit?'<p class="small-text muted">Busque para ver os outros '+(matches.length-limit)+'.</p>':"");
}
function renderSaleClientSummary(){
 const f=$("#sale-form"),el=$("#sale-client-summary");if(!f||!el)return;
 const chosen=db.clients.find(c=>c.id===f.elements.clientId.value);
 if(saleClientMode==="new")el.innerHTML='<strong>Novo cadastro'+(f.elements.newClientName.value?": "+h(f.elements.newClientName.value):"")+'</strong><span>Será vinculado a esta venda</span>';
 else if(chosen)el.innerHTML='<strong>'+h(chosen.name)+'</strong><span>'+h(chosen.phone||"Cliente cadastrado")+'</span>';
 else el.innerHTML='<strong>Venda avulsa</strong><span>Toque para vincular um cliente</span>';
}
function pickSaleClient(id){
 if(!db.clients.some(c=>c.id===id))return;
 const f=$("#sale-form");saleClientMode="existing";f.elements.clientId.value=id;
 $("#sale-new-client").hidden=true;f.elements.newClientName.required=false;
 $("#sale-client-search").value="";$("#sale-client-search").blur?.();$("#sale-client-picker").open=false;
 renderSaleClientSummary();renderSaleClients();saleTotals();
}
function setSaleClientMode(mode){
 const f=$("#sale-form");if(!f)return;saleClientMode=mode;f.elements.clientId.value="__walkin__";
 $("#sale-new-client").hidden=mode!=="new";f.elements.newClientName.required=mode==="new";
 if(mode==="new"){$("#sale-client-picker").open=true;f.elements.newClientName.focus?.({preventScroll:false});}else $("#sale-client-picker").open=false;
 renderSaleClientSummary();saleTotals();
}
function pickSaleProduct(id){
 const err=$("#sale-form .form-error");if(err)err.hidden=true;
 const p=db.products.find(x=>x.id===id);if(!p||!saleCandidate(p))return;
 if(saleSelectedUnits(id)>=saleProductAvailable(id)){toast("Não há mais unidades disponíveis deste produto.",true);return;}
 const rows=[...$("#sale-lines").querySelectorAll(".line-item")];
 const row=rows.find(r=>r.querySelector("[name=productId]").value===id&&parseMoney(r.querySelector("[name=price]").value)===p.price);
 if(row)row.querySelector("[name=qty]").value=Number(row.querySelector("[name=qty]").value)+1;
 else addSaleLine({productId:id,qty:1,price:p.price});
 // A busca fica como está, para somar várias variantes sem digitar de novo.
 saleTotals();renderSaleProducts();
}
function stepSaleQty(button,delta){
 const err=$("#sale-form .form-error");if(err)err.hidden=true;
 const row=button.closest(".line-item"),input=row?.querySelector("[name=qty]");if(!input)return;
 const q=(Number(input.value)||1)+delta,id=row.querySelector("[name=productId]").value;
 if(q<1){row.remove();saleTotals();renderSaleProducts();return;}
 const max=saleProductAvailable(id)-saleSelectedUnits(id,row);
 if(q>max){toast("Estoque disponível: "+Math.max(0,max)+" un. para este item.",true);return;}
 input.value=q;saleTotals();renderSaleProducts();
}
function renderPayment(){
 const el=$("#payment-options"),value=$("#sale-form")?.elements.payment.value;if(!el)return;
 const choices=[["Pix","Pix"],["Dinheiro","Dinheiro"],["Cartão de crédito","Crédito"],["Cartão de débito","Débito"],["Outro","Outro"],["","Não informado"]];
 if(value&&!choices.some(([v])=>v===value))choices.push([value,value]);
 el.innerHTML=choices.map(([v,label])=>'<button type="button" class="payment-chip '+(value===v?"active":"")+'" aria-pressed="'+(value===v)+'" data-action="pick-payment" data-id="'+h(v)+'">'+h(label)+'</button>').join("");
}
function saleTotals(){
 const f=$("#sale-form"),t=$("#sale-totals");if(!f||!t)return;
 let count=0,revenue=0,cost=0;
 const rows=[...f.querySelectorAll(".line-item")];
 rows.forEach(r=>{const pid=r.querySelector("[name=productId]").value,q=Number(r.querySelector("[name=qty]").value)||0,price=parseMoney(r.querySelector("[name=price]").value)??0,p=db.products.find(p=>p.id===pid),old=(editingSale?.items||[]).find(i=>i.productId===pid);if(!pid)return;count+=q;revenue+=price*q;cost+=(old?.cost??p?.cost??0)*q;
 const input=r.querySelector("[name=qty]"),max=saleProductAvailable(pid)-saleSelectedUnits(pid,r);
 input.setCustomValidity(q>max?"Quantidade excede o estoque disponível ("+Math.max(0,max)+" un.).":"");
 input.max=String(Math.max(0,max));
 r.querySelector(".cart-subtotal").textContent=money(price*q);
 });
 cost+=(parseMoney(f.elements.add.value)??0)+(parseMoney(f.elements.freight.value)??0);
 const client=saleClientMode==="new"?"Novo cliente":db.clients.find(c=>c.id===f.elements.clientId.value)?.name||"Avulsa";
 $("#sale-cart-empty").hidden=rows.length>0;$("#sale-item-count").textContent=units(count);
 $("#sale-order-shortcut").hidden=!rows.length;$("#sale-order-count").textContent=units(count);$("#sale-order-total").textContent=money(revenue);
 $("#sale-order-context").textContent=(f.elements.payment.value||"Sem pagamento")+", "+client;
 t.innerHTML='<div class="sale-total-line"><span>Total de '+units(count)+'</span><strong>'+money(revenue)+'</strong></div><div class="sale-total-line minor"><span>Lucro estimado</span><strong>'+money(revenue-cost)+'</strong></div>';
 f.querySelector('button[type=submit]').disabled=!rows.length;
 saveDraft();
}
function saleReceipt(s,edited){
 const integrated=s.clientId?"Estoque, histórico do cliente e caixa atualizados.":"Estoque e caixa atualizados. Venda sem cliente associado.";
 dialog(edited?"Venda atualizada":"Venda registrada",'<div class="sale-receipt"><div class="receipt-check" aria-hidden="true">✓</div><h2>'+money(totalSale(s))+'</h2><p>'+units(totalUnits(s))+', '+h(clientName(s.clientId))+(s.payment?", "+h(s.payment):"")+'</p><p class="small-text muted">'+h(integrated)+'</p><div class="receipt-actions">'+action("new-sale","Nova venda","","primary")+action("close-dialog","Concluir","","secondary")+'</div><div class="list-actions receipt-links">'+action("share-receipt","Enviar comprovante",s.id,"quiet small")+action("view-sale","Ver venda",s.id,"quiet small")+(s.clientId?action("view-client","Ver cliente",s.clientId,"quiet small"):"")+action("navigate","Ver caixa","finance","quiet small")+'</div></div>');
}
// Texto para o cliente: nunca inclui custo nem lucro.
function receiptText(s){
 return ["Monkey Zone","Venda de "+date(s.date),"",...s.items.map(i=>i.qty+" x "+[i.brand,i.model,i.flavor].join(" ")+": "+money(i.qty*i.price)),"","Total: "+money(totalSale(s)),...(s.payment?["Pagamento: "+s.payment]:[]),"","Comprovante simples, sem valor fiscal."].join("\n");
}
async function shareReceipt(id){
 const s=db.sales.find(x=>x.id===id);if(!s)return;
 const text=receiptText(s);
 if(navigator.share){try{await navigator.share({text});}catch(e){if(e.name!=="AbortError")toast("Não foi possível compartilhar.",true);}return;}
 const phone=phoneE164(db.clients.find(c=>c.id===s.clientId)?.phone);
 window.open("https://wa.me/"+(phone||"")+"?text="+encodeURIComponent(text),"_blank","noopener");
}
function viewSale(id){
 const s=db.sales.find(s=>s.id===id);if(!s)return;
 const cancelled=s.status==="cancelled",original=label=>cancelled?label+" original":label;
 dialog("Detalhes da venda",'<div class="stack"><div class="profile-head"><div class="list-info"><h2>'+h(clientName(s.clientId))+'</h2><p>'+date(s.date)+", "+h(s.payment||"pagamento não informado")+'</p></div>'+(cancelled?pill("Cancelada","red"):pill("Confirmada","green"))+'</div>'+(cancelled?'<div class="notice">Venda estornada: valores originais abaixo não compõem o caixa.</div>':"")+compact([[original("Receita"),money(totalSale(s))],[cancelled?"Custo original":"Custo total",money(saleCost(s))],[original("Lucro"),money(totalSale(s)-saleCost(s))]])+
 listWrap(s.items.map(i=>'<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(productName(i))+'</div><div class="list-sub">'+h(i.qty)+' un. a '+money(i.price)+'. Custo '+money(i.cost)+' cada.</div></div><div class="list-value">'+money(i.qty*i.price)+'</div></div></article>').join(""))+
 (s.add||s.freight?'<div class="list-meta">'+labelValue("Adicional",money(s.add))+labelValue("Frete",money(s.freight))+'</div>':"")+(s.notes?'<div class="notice">'+h(s.notes)+'</div>':"")+
 '<div class="list-actions">'+(s.clientId?action("view-client","Ficha do cliente",s.clientId,"secondary"):"")+(cancelled?"":action("share-receipt","Enviar comprovante",id,"secondary"))+'</div><div class="form-actions">'+(cancelled?action("close-dialog","Fechar","","secondary"):action("cancel-sale","Cancelar venda",id,"danger")+action("edit-sale","Editar venda",id,"primary"))+'</div></div>');
}

/* Caixa */
function financeResults(){
 const [start,end]=period(),fin=C.finance(db,start,end),q=state.financeSearch;
 const entries=[...fin.sales.filter(s=>contains(clientName(s.clientId)+" "+s.items.map(productName).join(" ")+" "+(s.payment||""),q)).map(s=>({date:s.date,createdAt:s.createdAt,title:s.clientId?"Venda: "+clientName(s.clientId):"Venda avulsa",detail:s.items.map(i=>i.qty+" × "+productName(i)).join("\n"),origin:s.payment||"Pagamento não informado",in:totalSale(s),out:saleCost(s),actions:action("view-sale","Ver venda",s.id,"quiet small")})),
 ...fin.entries.filter(e=>contains(e.description+" "+e.category,q)).map(e=>({date:e.date,title:e.description,detail:e.notes,origin:(e.type==="income"?"Outra receita":"Despesa")+(e.category?", "+e.category:""),in:e.type==="income"?e.amount:0,out:e.type==="expense"?e.amount:0,actions:action("edit-entry","Editar",e.id,"quiet small")+action("delete-entry","Excluir",e.id,"quiet danger small")})),
 ...fin.legacyEntries.filter(e=>contains(e.product,q)).map(e=>({date:e.date,title:e.product,detail:"Custo "+money(e.cost)+", adicional "+money(e.add)+", frete "+money(e.freight),origin:"Legado financeiro",in:e.sale,out:e.cost+e.add+e.freight,actions:action("edit-legacy","Editar",e.id,"quiet small")+action("delete-legacy","Excluir",e.id,"quiet danger small")}))].sort(byDate);
 const totals=new Map();for(const e of entries)totals.set(e.date,(totals.get(e.date)||0)+e.in-e.out);
 return '<div class="result-count" role="status">'+plural(entries.length,"lançamento","lançamentos")+'</div>'+pagedList("finance",entries,(e,i,all)=>(state.financeMode==="day"?"":dayHeader(e,i,all,"Resultado "+money(totals.get(e.date))))+'<article class="list-card finance-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(e.title)+'</div><div class="list-sub">'+h(e.origin)+'</div></div><div class="list-value '+(e.in>=e.out?"positive":"negative")+'">'+money(e.in-e.out)+'</div></div>'+(e.detail?'<p class="item-summary">'+h(e.detail)+'</p>':"")+'<div class="card-foot"><div class="list-meta">'+(e.in?labelValue("Entrada",money(e.in)):"")+(e.out?labelValue(e.in?"Custo":"Saída",money(e.out)):"")+'</div><div class="card-actions">'+e.actions+'</div></div></article>',empty("Nenhum lançamento no período."));
}
function paymentBreakdown(sales){
 const map=new Map();
 for(const s of sales){const k=s.payment||"Não informado",v=map.get(k)||{total:0,count:0};v.total+=totalSale(s);v.count++;map.set(k,v);}
 const rows=[...map].sort((a,b)=>b[1].total-a[1].total),sum=rows.reduce((t,[,v])=>t+v.total,0);
 return rows.length?'<section class="screen-section">'+sectionHead("Recebido por forma de pagamento","Vendas do período")+'<div class="payment-list">'+rows.map(([name,v])=>'<div class="payment-row"><span class="list-info"><strong>'+h(name)+'</strong><span class="list-sub">'+plural(v.count,"venda","vendas")+(sum?", "+Math.round(v.total/sum*100)+"%":"")+'</span></span><strong class="list-value">'+money(v.total)+'</strong><svg class="meter" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="meter-track" width="100" height="4"/><rect class="meter-fill" width="'+(sum?(v.total/sum*100).toFixed(1):0)+'" height="4"/></svg></div>').join("")+'</div></section>':"";
}
function finance(){
 const [start,end]=period(),fin=C.finance(db,start,end),year=start.slice(0,4),annual=C.finance(db,year+"-01-01",year+"-12-31");
 const input={day:'<input type="date" value="'+h(state.financeDay)+'" data-state="financeDay" aria-label="Dia">',month:'<input type="month" value="'+h(state.financeMonth)+'" data-state="financeMonth" aria-label="Mês">',year:'<input type="number" inputmode="numeric" min="1900" max="9999" step="1" value="'+h(state.financeYear)+'" data-state="financeYear" aria-label="Ano">'}[state.financeMode];
 return '<section class="screen-section">'+sectionHead("Resultado financeiro","",action("new-entry","+ Lançamento","","primary"))+seg("financeMode",[["day","Dia"],["month","Mês"],["year","Ano"]])+
 '<div class="period-stepper">'+action("finance-step","‹","-1","secondary icon-button","Período anterior")+input+action("finance-step","›","1","secondary icon-button","Próximo período")+'</div>'+
 '<div class="metrics summary-pair">'+metric("Receita de vendas",money(fin.revenue),plural(fin.sales.length,"venda","vendas")+(fin.legacyEntries.length?" + "+fin.legacyEntries.length+" legadas":""),"positive")+metric("Lucro líquido",money(fin.profit),"Após custos e despesas",fin.profit>=0?"positive":"negative")+'</div>'+compact([["Outras receitas",money(fin.otherIncome)],["Custo das vendas",money(fin.cost)],["Despesas manuais",money(fin.expenses)]])+
 (state.financeMode==="year"?"":filterPanel("finance-annual","Acumulado de "+year,compact([["Receitas",money(annual.revenue+annual.otherIncome)],["Custos e despesas",money(annual.cost+annual.expenses)],["Lucro",money(annual.profit)]])))+'</section>'+
 paymentBreakdown(fin.sales)+
 '<section class="screen-section">'+sectionHead("Lançamentos","",action("navigate","Histórico de vendas","sales","quiet small"))+search("financeSearch","Buscar cliente, produto ou lançamento")+'<div id="finance-results">'+financeResults()+'</div></section>'+
 ((db.financeCatalog||[]).length?filterPanel("finance-legacy-catalog","Catálogo da contabilidade antiga",'<p class="small-text muted">Valores de referência; não representam saldo de estoque.</p>'+listWrap(db.financeCatalog.map(p=>'<article class="list-card"><div class="list-title">'+h(p.name)+'</div><div class="list-meta">'+labelValue("Custo",money(p.cost))+labelValue("Venda",money(p.sale))+labelValue("Adicional",money(p.add))+'</div></article>').join(""))):"");
}
function setFinanceMode(mode){
 // Ao trocar de escala, continua no mesmo período; se ele inclui hoje, vai para hoje.
 const [start,end]=period(),now=today(),anchor=now>=start&&now<=end?now:start;
 state.financeMode=mode;state.financeDay=anchor;state.financeMonth=anchor.slice(0,7);state.financeYear=anchor.slice(0,4);
}
function stepFinance(delta){
 if(state.financeMode==="day")state.financeDay=dayShift(state.financeDay,delta);
 else if(state.financeMode==="month"){const [y,m]=state.financeMonth.split("-").map(Number),d=new Date(y,m-1+delta,1,12);state.financeMonth=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
 else state.financeYear=String(Math.min(9999,Math.max(1900,Number(state.financeYear)+delta)));
}
function entryDialog(id=""){
 const e=db.entries.find(e=>e.id===id)||{};
 dialog(id?"Editar lançamento":"Novo lançamento",'<form><div class="form-grid">'+fieldSelect("Tipo","type",[["expense","Despesa"],["income","Outra receita"]],e.type||"expense")+moneyInput("Valor (R$)","amount",e.amount)+labelInput("Descrição","description",e.description||"","text","required maxlength=200 autocomplete=off")+labelInput("Categoria","category",e.category||"","text","maxlength=100 list=categories autocomplete=off")+labelInput("Data","date",e.date||today(),"date","required")+note("notes",e.notes)+'</div><datalist id="categories">'+[...new Set(db.entries.map(x=>x.category).filter(Boolean))].map(c=>'<option value="'+h(c)+'">').join("")+'</datalist><div class="notice">Vendas de produtos são registradas em Vender e já entram no caixa.</div>'+formFooter("Salvar lançamento")+'</form>',f=>finish(C.saveEntry(db,{...(id?{id}:{}),type:f.get("type"),date:f.get("date"),description:f.get("description"),category:f.get("category"),amount:C.cents(f.get("amount")),notes:f.get("notes")}),"Lançamento salvo."));
}
function legacyDialog(id){const e=db.legacyEntries.find(e=>e.id===id);if(!e)return;dialog("Editar lançamento legado",'<form><div class="form-grid">'+labelInput("Produto","product",e.product,"text","required")+labelInput("Data","date",e.date,"date","required")+["cost","sale","add","freight"].map((k,i)=>signedMoneyInput(["Custo (R$)","Venda (R$)","Adicional (R$)","Frete (R$)"][i],k,e[k])).join("")+'</div><div class="notice">Dados históricos isolados: a correção financeira não altera estoque nem compras de clientes.</div>'+formFooter()+'</form>',f=>finish(C.saveLegacyEntry(db,{id,product:f.get("product"),date:f.get("date"),cost:C.legacyCents(f.get("cost")),sale:C.legacyCents(f.get("sale")),add:C.legacyCents(f.get("add")),freight:C.legacyCents(f.get("freight"))}),"Lançamento histórico atualizado."));}

/* Ajustes */
function settings(){
 const used=storageUsed(),percent=Math.min(100,Math.round(used/STORAGE_LIMIT*100)),age=backupAge();
 const mb=v=>(v/1048576).toLocaleString("pt-BR",{maximumFractionDigits:v<1048576?2:1});
 return (waitingWorker?banner("info","Nova versão disponível","Leva um instante. Seus dados não mudam.",action("apply-update","Atualizar agora","","primary small")):"")+
 '<div class="stack"><section class="card">'+sectionHead("Backup geral",age===null?"Nenhum backup salvo por este aparelho ainda.":"Último backup "+daysAgo(age)+".")+'<div class="mini-stats three">'+mini("Clientes",db.clients.length)+mini("Produtos",db.products.length)+mini("Vendas",db.sales.length)+'</div>'+action("export","Salvar backup","","primary")+'<p class="small-text muted">Os dados ficam só neste aparelho. Guarde o arquivo no iCloud Drive, no Google Drive ou em outro local seguro. Ele contém nomes, telefones e valores.</p><div class="storage-meter"><div class="list-meta"><span>Espaço usado (estimativa)</span><strong>'+mb(used)+' de 5 MB</strong></div><svg class="meter'+(percent>75?" is-high":"")+'" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="meter-track" width="100" height="4"/><rect class="meter-fill" width="'+Math.max(percent,used?1:0)+'" height="4"/></svg></div></section>'+
 '<section class="card">'+sectionHead("Cópias automáticas","Uma por dia de uso e uma antes de cada importação.")+'<div id="vault-list"><p class="small-text muted">Procurando cópias…</p></div><p class="small-text muted">Servem para desfazer um engano. Se o app for removido, elas também são: continue salvando o backup.</p></section>'+
 '<section class="card">'+sectionHead("Importar dados","Backups dos programas antigos, lista de contatos ou backup deste sistema.")+'<form id="import-form"><div class="form-grid">'+fieldSelect("Tipo de backup","kind",[["auto","Detectar automaticamente"],["stock","Estoque original"],["finance","Contabilidade original"],["clients","Clientes / fidelidade / CSV"],["full","Restaurar backup geral"]],"auto")+'<label>Arquivo JSON ou CSV<input name="file" type="file" accept=".json,.csv,application/json,text/csv" required></label></div><p class="small-text muted">CSV de contatos: colunas Nome e Telefone (ou Número). O histórico legado é conservado sem inventar vendas. Restaurar um backup geral substitui os dados atuais, após confirmação.</p><button type="submit" class="secondary">Importar arquivo</button></form></section>'+
 '<section class="card" id="install-card">'+sectionHead("Usar no iPhone",isInstalled()?"Instalado na Tela de Início.":"")+(isInstalled()?'<p class="small-text muted">O app funciona sem internet. Para trocar de aparelho, salve o backup aqui e importe no aparelho novo.</p>':'<ol class="steps"><li>'+(db.sales.length+db.clients.length+db.products.length?"Salve o backup acima. O app instalado começa vazio, separado do Safari.":"Abra este endereço no Safari.")+'</li><li>No Safari, toque em Compartilhar e em “Adicionar à Tela de Início”.</li><li>Abra pelo ícone novo e importe o backup.</li></ol><p class="small-text muted">Aberto só no Safari, o iPhone pode apagar os dados depois de 7 dias sem uso. No Android ou computador, use “Instalar aplicativo” no menu do navegador.</p>')+'</section>'+
 '<section class="card">'+sectionHead("Sincronização online","Opcional, com o servidor privado deste sistema.",pill(revision===null?"Não conectado":"Revisão "+revision,revision===null?"":"green"))+'<label>Chave do servidor<input id="sync-token" type="password" autocomplete="off" autocapitalize="none" placeholder="Chave configurada no servidor" value="'+h(syncToken)+'"></label><div class="list-actions">'+action("sync-get","Verificar / baixar dados","","secondary")+action("sync-put","Enviar dados locais","","secondary")+'</div><p class="muted small-text" id="sync-msg" role="status">'+h(syncMessage)+'</p><p class="small-text muted">Exige HTTPS. A chave fica só na memória e some ao fechar o app.</p></section></div>';
}
async function renderVault(){
 const el=$("#vault-list");if(!el)return;
 let items=null;try{items=Vault?await Vault.list():null;}catch(e){console.warn(e);}
 if(!$("#vault-list"))return;
 $("#vault-list").innerHTML=items===null?'<p class="small-text muted">Este navegador não permite cópias automáticas. Use o backup.</p>':!items.length?'<p class="small-text muted">A primeira cópia será feita na próxima alteração.</p>':listWrap(items.map(x=>{const at=new Date(x.at);return '<article class="list-card"><div class="list-top"><div class="list-info"><div class="list-title">'+h(at.toLocaleDateString("pt-BR",{day:"numeric",month:"long"})+", "+at.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}))+'</div><div class="list-sub">'+h(x.reason+(x.counts?": "+summary(x.counts):""))+'</div></div>'+action("restore-copy","Restaurar",x.id,"quiet small")+'</div></article>';}).join(""));
}
async function restoreCopy(id){
 const raw=await Vault.read(id);if(!raw)throw Error("Cópia não encontrada.");
 let data;try{data=JSON.parse(raw);C.validate(data);}catch{throw Error("Esta cópia guarda dados inválidos e não pode ser restaurada.");}
 if(!confirm("Voltar para esta cópia? O que foi registrado depois dela sai da tela, mas o estado atual também será guardado nas cópias automáticas."))return;
 if(!await safetyCopy("Antes de restaurar uma cópia"))throw Error("Não foi possível guardar o estado atual. Nada foi alterado.");
 persist(data,"Cópia restaurada.",true);
}

/* Arquivos. No app instalado no iPhone um download comum abre só uma prévia; o menu Compartilhar salva em Arquivos. */
function downloadText(text,filename,type="application/json"){
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
const backupName=()=>"monkey-gestao-backup-"+today()+".json";
function exportInvalid(){downloadText(localStorage.getItem(C.KEY)||"","monkey-dados-locais-invalidos.txt","text/plain");}
function exportBackup(){downloadText(JSON.stringify(db,null,2),backupName());}
async function saveBackup(){
 if(startupError){exportInvalid();toast("Dados locais originais baixados.");return;}
 if(isIOS()&&typeof File==="function"&&navigator.canShare){
   const file=new File([JSON.stringify(db,null,2)],backupName(),{type:"application/json"});
   if(navigator.canShare({files:[file]})){
     try{await navigator.share({files:[file]});}
     catch(e){if(e.name==="AbortError"){toast("Backup não salvo.",true);return;}exportBackup();}
     setPrefs({backupAt:today()});render();toast("Backup enviado. Confira se o arquivo foi salvo.");return;
   }
 }
 exportBackup();setPrefs({backupAt:today()});render();toast("Backup baixado.");
}
function importSummary(before,after){
 const parts=[["clients","cliente","clientes"],["products","produto","produtos"],["sales","venda","vendas"],["entries","lançamento","lançamentos"],["legacyEntries","lançamento antigo","lançamentos antigos"],["movements","movimento","movimentos"]].map(([k,one,many])=>[after[k].length-before[k].length,one,many]).filter(([n])=>n>0).map(([n,one,many])=>plural(n,one,many));
 return parts.length?"Importado: "+parts.join(", ")+".":"Importação concluída sem registros novos.";
}
async function importForm(ev){
 ev.preventDefault();const data=new FormData(ev.target),file=data.get("file"),kind=data.get("kind");
 if(!file||!file.size)return;
 try{const text=await file.text();let raw;try{raw=JSON.parse(text.replace(/^\uFEFF/,""));}catch{raw=text;}
 const full=kind==="full"||raw?.schema===1,before=db;
 const next=C.importData(db,raw,full?"full":kind);
 if(!full&&JSON.stringify(next)===JSON.stringify(before)){toast("Este arquivo já tinha sido importado. Nada mudou.");return;}
 if(full&&!confirm("Restaurar este backup ("+summary({clients:next.clients.length,products:next.products.length,sales:next.sales.length})+") e substituir os dados atuais ("+(startupError?"inválidos":summary(counts()))+")? Uma cópia dos dados atuais será guardada antes."))return;
 const copied=await safetyCopy(full?"Antes de restaurar um backup":"Antes de importar");
 // No iPhone a cópia automática evita abrir uma prévia de arquivo no meio da restauração.
 if(full&&!(copied&&isIOS())){if(startupError)exportInvalid();else exportBackup();}
 if(db!==before)throw Error("Os dados mudaram durante a importação. Tente de novo.");
 persist(next,full?"Backup restaurado: "+summary({clients:next.clients.length,products:next.products.length,sales:next.sales.length})+".":importSummary(before,next),full);
 }catch(e){toast(e.message||String(e),true);}
}
// Sem limite de tempo, uma rede ruim deixaria o botão preso em "Consultando servidor…".
async function request(options){
 const signal=typeof AbortSignal!=="undefined"&&AbortSignal.timeout?{signal:AbortSignal.timeout(30000)}:{};
 try{return await fetch("/api/state",{...options,...signal,cache:"no-store"});}
 catch(e){
   if(options.method==="PUT"){revision=null;throw Error("O servidor não confirmou o envio. Verifique o servidor antes de enviar de novo. A cópia local foi preservada.");}
   throw Error("Sem resposta do servidor. Confira a internet e tente de novo. Nada foi alterado.");
 }
}
async function sync(mode){
 if(syncBusy){toast("Aguarde a sincronização em andamento.");return;}
 const input=$("#sync-token");
 if(input)syncToken=input.value.trim();
 if(!syncToken){toast("Informe a chave do servidor.",true);return;}
 if(location.protocol!=="https:"&&!["localhost","127.0.0.1","[::1]"].includes(location.hostname)){toast("Sincronização exige HTTPS.",true);return;}
 if(mode==="put"&&startupError){toast("Dados locais inválidos. Restaure um backup ou uma cópia remota válida antes de enviar.",true);return;}
 const requestToken=syncToken,requestRevision=revision,requestLocal=JSON.stringify(db),requestStartupError=startupError;
 const checkToken=()=>{if(syncToken.trim()!==requestToken)throw Error("A chave foi alterada. Verifique o servidor novamente.");};
 let requestRaw;
 const checkLocal=()=>{if(localStorage.getItem(C.KEY)!==requestRaw||JSON.stringify(db)!==requestLocal||startupError!==requestStartupError||(!startupError&&JSON.stringify(C.load())!==requestLocal))throw Error("Dados locais mudaram durante a consulta. Tente novamente; nenhuma informação foi substituída.");};
 syncBusy=true;
 const msg=$("#sync-msg");if(msg)msg.textContent="Consultando servidor…";
 try{
 requestRaw=localStorage.getItem(C.KEY);
 const headers={Authorization:"Bearer "+requestToken,"Content-Type":"application/json"};
 if(mode==="get"){
 const response=await request({method:"GET",headers});if(!response.ok)throw Error("Servidor recusou acesso (HTTP "+response.status+").");
 const body=await response.json();checkToken();checkLocal();if(!Number.isSafeInteger(body.revision)||body.revision<0)throw Error("Resposta de sincronização inválida.");
 if(body.data!==null){
   C.validate(body.data);
   if(startupError||JSON.stringify(body.data)!==JSON.stringify(db)){
     if($("#dialog")?.open)throw Error("Conclua a operação aberta antes de restaurar dados do servidor.");
     if(!confirm("O servidor possui dados diferentes. Baixar os dados e substituir a cópia local? Um backup local será guardado antes.")){syncMessage="Download cancelado; as revisões permanecem separadas.";revision=null;return;}
     if(await safetyCopy("Antes de baixar do servidor")&&isIOS()){checkLocal();persist(body.data,startupError?"Dados locais recuperados pelo servidor.":"Dados remotos baixados.",!!startupError);}
     else{checkLocal();if(startupError){exportInvalid();persist(body.data,"Dados locais recuperados pelo servidor.",true);}
     else{exportBackup();persist(body.data,"Dados remotos baixados.");}}
   }
 }else if(startupError){revision=null;throw Error("Servidor vazio e dados locais inválidos. Restaure um backup válido antes de enviar.");}
 revision=body.revision;syncMessage=body.data===null?"Servidor vazio. Você pode enviar a primeira cópia.":"Cópia local verificada.";
 }else{
 if(requestRevision===null)throw Error("Verifique o servidor antes de enviar.");
 checkLocal();
 if(!confirm("Enviar esta cópia local ao servidor privado? A revisão será validada para evitar conflitos."))return;
 const response=await request({method:"PUT",headers,body:JSON.stringify({revision:requestRevision,data:JSON.parse(requestLocal)})});
 checkToken();
 if(response.status===409){revision=null;throw Error("Conflito: outro dispositivo enviou dados. Verifique e baixe a versão remota antes de tentar novamente. A cópia local foi preservada.");}
 if(!response.ok)throw Error("Não foi possível enviar (HTTP "+response.status+").");
 const body=await response.json();checkToken();if(!Number.isSafeInteger(body.revision)||body.revision<0)throw Error("Resposta de sincronização inválida.");
 // If another tab or a restore invalidated the revision, keep that invalidation.
 if(revision===requestRevision){
   revision=body.revision;syncMessage=JSON.stringify(db)===requestLocal?"Cópia enviada ao servidor.":"Cópia enviada. Há alterações locais posteriores ainda não enviadas.";
 }else syncMessage="Cópia enviada; a base local mudou. Verifique o servidor antes de enviar novamente.";
 toast(syncMessage);
 }
 }catch(e){syncMessage=e.message||String(e);toast(syncMessage,true)}finally{syncBusy=false;render();}
}
function more(){
 return '<section class="screen-section">'+sectionHead("Mais recursos")+'<div class="menu-list">'+menuRow("sales","Vendas","Histórico de compras e correções")+menuRow("finance","Caixa","Receitas, custos, despesas e lucro")+menuRow("settings","Ajustes","Backups, importação e sincronização")+'</div></section>';
}

/* Telas e navegação */
const pages={dashboard,clients,stock:inventory,sales,finance,settings,more};
function render(){
 page=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):"dashboard";
 renderedDay=today();
 const sub=subpages[page],activePage=page==="sales"?"finance":page,title=sub?sub[0]:nav.find(n=>n[0]===page)[1],pending=Boolean(readDraft());
 $("#main-content").setAttribute?.("data-module",page);
 $("#nav").innerHTML=nav.map(([id,label])=>id==="new-sale"?'<button type="button" class="nav-sale" data-action="new-sale" aria-label="'+(pending?"Continuar venda em andamento":"Nova venda")+'"><span class="nav-sale-icon">'+icon("plus")+(pending?'<i class="nav-dot"></i>':"")+'</span><span class="nav-label">'+h(label)+'</span></button>':'<a href="#'+id+'" class="'+(activePage===id?"active":"")+'" '+(activePage===id?'aria-current="page"':'')+'>'+icon(id)+'<span class="nav-label">'+h(label)+'</span></a>').join("");
 $("#page-title").textContent=title;
 const back=$("#page-back");if(back){back.hidden=!sub;if(sub)back.setAttribute?.("data-id",sub[1]);}
 $("#main-content").setAttribute?.("data-subpage",sub?"true":"false");
 if($("#current-date"))$("#current-date").textContent=longDate(today(),{day:"numeric",month:"long",year:"numeric"});
 $("#view").innerHTML=(startupError?'<div class="notice error">Dados locais inválidos. Salve o conteúdo atual em Ajustes antes de restaurar uma cópia válida. '+h(startupError)+'</div>':"")+pages[page]();
 $("#import-form")?.addEventListener("submit",importForm);
 // Alturas do gráfico via propriedade, não por atributo style: a política de segurança bloqueia estilo embutido no HTML.
 for(const bar of $("#view").querySelectorAll?.("[data-bar]")||[]){const fill=bar.querySelector("i");if(fill?.style)fill.style.height=bar.dataset.bar+"%";}
 if(page==="settings")renderVault();
}
function navigate(p){close();if(location.hash==="#"+p)render();else location.hash=p;}
const showStock=filter=>{state.stockTab="inventory";state.stockFilter=filter;state.stockSearch="";navigate("stock");};
function doAction(a,id,button){
 switch(a){
 case "navigate":navigate(id);break;
 case "open-today":state.financeMode="day";state.financeDay=today();navigate("finance");break;
 case "finance-step":stepFinance(Number(id));lists.delete("finance");render();break;
 case "close-dialog":requestClose();break;
 case "show-more":showMore(id,button);break;
 case "new-client":clientDialog();break;
 case "edit-client":clientDialog(id);break;
 case "view-client":viewClient(id);break;
 case "new-product":productDialog();break;
 case "edit-product":productDialog(id);break;
 case "view-product":viewProduct(id);break;
 case "sell-product":saleDialog("","",id);break;
 case "new-brand":catalogDialog("brand");break;
 case "new-model":catalogDialog("model",id||"");break;
 case "edit-model":{const [b,m]=JSON.parse(decodeURIComponent(id));catalogDialog("model",b,m);break;}
 case "new-variant":{const [brand,model]=JSON.parse(decodeURIComponent(id)),p=(db.catalog?.models||[]).find(m=>m.brand===brand&&m.model===model)||{};productDialog("",{brand,model,cost:p.cost,min:p.min,price:p.price});break;}
 case "stock-plus":stockDialog(id);break;
 case "stock-add":stockDialog(id,"1");break;
 case "stock-subtract":stockDialog(id,"-1");break;
 case "pick-reason":{const form=$("#stock-form");if(form){form.elements.reason.value=id;formDirty=true;form.dispatchEvent?.(new Event("change"));}break;}
 case "archive-product":if(confirm("Arquivar esta variação zerada? O histórico será mantido."))finish(C.archiveProduct(db,id),"Produto arquivado.");break;
 case "restore-product":if(confirm("Reativar esta variação?"))finish(C.updateProduct(db,id,{archived:false}),"Produto reativado.");break;
 case "new-sale":saleDialog("",id);break;
 case "resume-sale":saleDialog();break;
 case "discard-draft":if(confirm("Descartar o pedido em andamento?")){clearDraft();if(id==="sale")saleDialog();else render();}break;
 case "view-sale-order":$("#sale-product-search")?.blur?.();$("#sale-order-title")?.focus?.({preventScroll:true});$("#sale-order")?.scrollIntoView?.({block:"start",behavior:"auto"});break;
 case "view-sale":viewSale(id);break;
 case "edit-sale":saleDialog(id);break;
 case "cancel-sale":if(confirm("Cancelar esta venda? O estoque será devolvido e os indicadores serão recalculados."))finish(C.cancelSale(db,id),"Venda cancelada e estoque restaurado.");break;
 case "share-receipt":shareReceipt(id);break;
 case "qty-plus":stepSaleQty(button,1);break;
 case "qty-minus":stepSaleQty(button,-1);break;
 case "quick-client-sale":setSaleClientMode("new");break;
 case "walkin-sale":setSaleClientMode("walkin");break;
 case "pick-payment":if($("#sale-form")){$("#sale-form").elements.payment.value=id;renderPayment();saleTotals();}break;
 case "sale-brand":saleBrand=id;saleLimit=SALE_PAGE;$("#sale-product-search").value="";renderSaleBrands();renderSaleProducts();break;
 case "more-sale-products":saleLimit=Math.max(saleLimit,saleBrand?12:0)+12;renderSaleProducts();break;
 case "stock-attention":case "stock-low":case "stock-zero":showStock(a.replace("stock-",""));break;
 case "pick-sale-client":pickSaleClient(id);break;
 case "pick-sale-product":pickSaleProduct(id);break;
 case "remove-line":button.closest(".line-item").remove();saleTotals();renderSaleProducts();break;
 case "reset-sales-filter":state.saleStart=state.saleEnd="";lists.clear();render();break;
 case "new-entry":entryDialog();break;
 case "edit-entry":entryDialog(id);break;
 case "delete-entry":if(confirm("Excluir este lançamento?"))persist(C.deleteEntry(db,id),"Lançamento excluído.");break;
 case "edit-legacy":legacyDialog(id);break;
 case "delete-legacy":if(confirm("Excluir este lançamento antigo?"))persist(C.deleteLegacyEntry(db,id),"Lançamento excluído.");break;
 case "export":saveBackup().catch(e=>toast(e.message||String(e),true));break;
 case "restore-copy":restoreCopy(id).catch(e=>toast(e.message||String(e),true));break;
 case "snooze":{const [key,days]=id.split(":");setPrefs({["snooze_"+key]:dayShift(today(),Number(days))});render();break;}
 case "show-install":navigate("settings");setTimeout(()=>$("#install-card")?.scrollIntoView?.({block:"start"}),60);break;
 case "apply-update":if(waitingWorker){applyingUpdate=true;waitingWorker.postMessage("SKIP_WAITING");}break;
 case "sync-get":sync("get");break;
 case "sync-put":sync("put");break;
 }
}

/* Eventos */
document.addEventListener("toggle",e=>{const el=e.target,key=el.dataset?.expand;if(!key)return;if(key.startsWith("stock-")&&(state.stockSearch||state.stockFilter!=="all"))return;expanded.set(key,Boolean(el.open));},true);
document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b)return;
 if(b.dataset.filter){
   const {filter,value,off}=b.dataset;
   if(filter==="financeMode")setFinanceMode(value);
   else state[filter]=off&&state[filter]===value?off:value;
   if(filter==="stockFilter")state.stockTab="inventory";
   lists.clear();render();return;
 }
 if(b.dataset.action){if(b.closest?.("#dialog"))clearDialogAlert();try{doAction(b.dataset.action,b.dataset.id||"",b)}catch(err){toast(err.message||String(err),true);}}
});
document.addEventListener("input",e=>{
 const el=e.target;
 if(el.closest?.("#dialog")){clearDialogAlert();formDirty=true;}
 if(el.dataset?.money!==undefined)el.setCustomValidity?.(el.value.trim()&&parseMoney(el.value,el.dataset.money==="signed")===null?"Digite um valor como 25,90.":"");
 if(el.id==="sync-token"){syncToken=el.value;revision=null;return;}
 const key=el.dataset.state;if(!key||el.type!=="search")return;
 state[key]=el.value;
 const resultViews={clientSearch:["#client-results",clientResults,"clients"],stockSearch:["#stock-results",stockResults,"movements"],saleSearch:["#sale-results",saleResults,"sales"],financeSearch:["#finance-results",financeResults,"finance"]};
 const [target,build,list]=resultViews[key];lists.delete(list);
 if($(target))$(target).innerHTML=build();
});
document.addEventListener("change",e=>{
 if(e.target.closest?.("#dialog"))clearDialogAlert();
 const key=e.target.dataset.state;if(!key||e.target.type==="search")return;
 const v=e.target.value;if(key==="financeYear"&&(!/^\d{4}$/.test(v)||Number(v)<1900))return;if(["financeMonth","financeDay"].includes(key)&&!v)return;
 state[key]=v;lists.clear();render();
});
// "Buscar", "OK" e Enter no teclado fecham o teclado. Antes, na tela de venda, eles confirmavam o pedido.
document.addEventListener("keydown",e=>{
 const el=e.target;
 if(e.key!=="Enter"||e.isComposing||el.tagName!=="INPUT")return;
 if(el.type==="search"||el.closest("#sale-form")){e.preventDefault();el.blur();}
});
// Tocar em um valor seleciona tudo: basta digitar por cima.
document.addEventListener("focusin",e=>{
 const el=e.target;if(el.tagName!=="INPUT"||el.readOnly||!(el.dataset.money!==undefined||el.name==="qty"))return;
 setTimeout(()=>{if(document.activeElement===el)try{el.select();}catch{/* tipo sem seleção */}},0);
});
document.addEventListener("focusout",e=>{
 const el=e.target;if(el.tagName!=="INPUT")return;
 if(el.dataset.money!==undefined){const v=parseMoney(el.value,el.dataset.money==="signed");if(v!==null&&el.value.trim())el.value=dec(v);}
 if(el.dataset.phone!==undefined&&el.value)el.value=formatPhone(el.value);
});
function readChart(e){
 const chart=e.target.closest?.(".chart");if(!chart)return;
 const bars=[...chart.children],box=chart.getBoundingClientRect(),bar=bars[Math.min(bars.length-1,Math.max(0,Math.floor((e.clientX-box.left)/box.width*bars.length)))];
 for(const x of bars)x.classList.toggle("is-read",x===bar);
 chart.parentElement.querySelector(".chart-readout").textContent=bar.dataset.text;
}
document.addEventListener("pointerdown",readChart);
document.addEventListener("pointermove",readChart);
if(window.visualViewport){
 window.visualViewport.addEventListener("resize",fitDialogViewport);
 window.visualViewport.addEventListener("scroll",fitDialogViewport);
 window.addEventListener("resize",fitDialogViewport);
}
$("#dialog-close").addEventListener("click",requestClose);
$("#dialog").addEventListener("cancel",e=>{e.preventDefault();requestClose();});
window.addEventListener("hashchange",()=>{const kept=saleHasItems()&&!editingSale;close();lists.clear();render();window.scrollTo(0,0);if(kept)toast("Pedido guardado. Toque em Vender para continuar.");});
window.addEventListener("storage",e=>{if(e.key!==C.KEY)return;close();try{db=C.load();startupError="";revision=null;render();toast("Dados atualizados por outra aba.");}catch(err){startupError=err.message;render();}});
window.addEventListener("online",()=>{$("#local-status").textContent="Dados neste dispositivo"});
window.addEventListener("offline",()=>{$("#local-status").textContent="Offline · dados locais"});
if(!navigator.onLine)$("#local-status").textContent="Offline · dados locais";

// No topo da página o fundo do módulo chega até o relógio; a faixa só aparece quando há conteúdo passando por baixo.
window.addEventListener("scroll",()=>document.body?.toggleAttribute?.("data-scrolled",window.scrollY>6),{passive:true});

/* O app instalado fica aberto por dias: ao voltar, conferir o dia e procurar versão nova. */
let registration=null, applyingUpdate=false;
document.addEventListener("visibilitychange",()=>{
 if(document.visibilityState!=="visible")return;
 registration?.update().catch(()=>{});
 if(today()===renderedDay||$("#dialog").open)return;
 if(state.financeDay===renderedDay)state.financeDay=today();
 if(state.financeMonth===renderedDay.slice(0,7))state.financeMonth=today().slice(0,7);
 if(state.financeYear===renderedDay.slice(0,4))state.financeYear=today().slice(0,4);
 render();
});
render();
if(!startupError&&db.products.length+db.clients.length+db.sales.length>0)dailyCopy();
if("serviceWorker" in navigator && (location.protocol==="https:"||["localhost","127.0.0.1"].includes(location.hostname))){
 // A versão nova só entra quando a pessoa pede, para nunca trocar arquivos no meio de uma venda.
 // Exige uma versão já ativa: na primeira instalação não há o que atualizar.
 const offer=()=>{if(!registration.waiting||!registration.active)return;waitingWorker=registration.waiting;if(!$("#dialog").open)render();};
 navigator.serviceWorker.register("./sw.js").then(r=>{
   registration=r;offer();
   r.addEventListener("updatefound",()=>{const w=r.installing;w?.addEventListener("statechange",()=>{if(w.state==="installed")offer();});});
 }).catch(console.warn);
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(applyingUpdate)location.reload();});
}
})();
