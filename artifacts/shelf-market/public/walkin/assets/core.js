/* Shop data, rules and wording shared by the InRaf walk-in pages. Load i18n.js first. */
/* =====================================================================
   1. DATA. Replace with live records from inraf.com when you integrate.
   f converts the euro sample rents into a round local price.
   ===================================================================== */
const C={
 pt:{n:'Portugal',city:'Lisbon',shop:'Casa Alma',cur:v=>'€'+v,f:1,r:1,sym:'€',m:{
  s0:['Barro & Sal','Wheel-thrown stoneware and terracotta, fired in small batches.',['Terracotta vase',38],['Stoneware mug',16],['Blue bottle vase',34]],
  s2:['Luz Lenta','Soy wax candles poured by hand into reusable amber glass.',['Amber candle, large',24],['White candle, small',12],['Sage bath salts',15]],
  s3:['Mel da Serra','Raw mountain honey, one hive site to a jar.',['Wildflower honey',9],['Heather honey',11]],
  s4:['Fio Solto','Merino throws and plant-dyed yarn, spun nearby.',['Wool throw',62],['Ball of yarn',7]],
  s6:['Papel Miúdo','Notebooks and sketchbooks, sewn and bound by hand.',['Pocket notebook',14],['Hardcover sketchbook',22],['Pencil pot',12]],
  wL:['Forno Alto','Large vases made for windows, tables and long branches.',['Tall blue vase',88],['Round terracotta vase',74]]}},
 hu:{n:'Hungary',city:'Budapest',shop:'Aranykapu',cur:v=>v+' Ft',f:400,r:500,sym:'Ft',m:{
  s0:['Piros Arany Ház','Sweet, smoked and hot paprika, milled in small lots.',['Sweet paprika tin',3200],['Smoked paprika tin',3600]],
  s2:['Kékfestő Műhely','Indigo blue-dye cotton, printed from carved wooden blocks.',['Blue-dye tablecloth',18500],['Blue-dye cushion',9800],['Fabric roll, 2 m',12000]],
  s3:['Fehér Porcelán','White porcelain with a hand-painted cobalt rim.',['Porcelain vase',24000],['Tea cup',6500]],
  s4:['Dűlő Pince','Sweet golden wine from volcanic hillsides.',['Late harvest wine',7900],['Amber reserve',14500]],
  s6:['Mézes Szív','Painted gingerbread hearts, iced by hand.',['Large heart',4200],['Small heart',1900]],
  wL:['Matyó Virág','Embroidered textiles and window arrangements.',['Embroidered throw',29000],['Table wine set',16500]]}},
 tr:{n:'Türkiye',city:'Istanbul',shop:'Lale Han',cur:v=>'₺'+v,f:50,r:50,sym:'₺',m:{
  s0:['Bakır Usta','Copper and brass coffee pots, hammered by hand.',['Large copper pot',2900],['Brass coffee pot',1850],['Copper tray',1400]],
  s2:['Renkli Işık','Mosaic glass lamps, each piece cut and set by hand.',['Blue mosaic lamp',2200],['Amber mosaic lamp',2600]],
  s3:['Çini Evi','Painted bowls and tiles in cobalt, turquoise and coral.',['Turquoise bowl',950],['Painted tile',480]],
  s4:['Tatlı Köşe','Rose, pistachio and lemon lokum, cut fresh each week.',['Rose lokum box',420],['Mixed lokum box',520]],
  s6:['Baharat Yolu','Whole and ground spices by the scoop.',['Paprika, 250 g',180],['Sumac, 250 g',210],['Turmeric, 250 g',160]],
  wL:['Gece Lambası','Statement lamps and copper for the front of the house.',['Large blue lamp',3900],['Copper pot, tall',3400]]}},
 eg:{n:'Egypt',city:'Cairo',shop:'Beit El Fanous',cur:v=>'E£'+v,f:55,r:50,sym:'E£',m:{
  s0:['Nour Lanterns','Pierced brass lanterns, soldered and lit by hand.',['Brass lantern, large',2400],['Copper lantern',1750],['Table lantern',980]],
  s2:['Attar House','Hand-blown bottles filled with jasmine, amber and lotus oil.',['Amber oil bottle',650],['Lotus oil bottle',720]],
  s3:['Souk Spice Co.','Hibiscus, saffron and spice blends, sold by weight.',['Hibiscus, 250 g',160],['Turmeric, 250 g',140],['Dried mint, 100 g',90]],
  s4:['Papyrus Studio','Papyrus sheets made and painted by hand.',['Painted papyrus',850],['Blank roll',320]],
  s6:['Alabaster & Clay','Carved stone bowls and hand-turned clay jars.',['Clay jar',1100],['Alabaster vase',1650],['Stone bowl',780]],
  wL:['Fanous Street','Tall lanterns for doorways, terraces and evenings.',['Tall brass lantern',4200],['Copper lantern, medium',2300]]}},
 ae:{n:'United Arab Emirates',city:'Dubai',shop:'Dar Al Noor',cur:v=>'AED '+v,f:4.2,r:10,sym:'AED',m:{
  s0:['Oud & Amber','Small-batch oud, rose and amber perfumes.',['Oud extrait, 50 ml',420],['Rose amber, 50 ml',360]],
  s2:['Dallah House','Coffee pots and cups for serving Arabic coffee.',['Gold dallah',590],['Silver dallah',540],['Set of four cups',180]],
  s3:['Palm & Date','Stuffed and plain dates in gift boxes.',['Gift box, large',210],['Gift box, small',120]],
  s4:['Linen Majlis','Soft throws and structured bags in quiet colours.',['Cashmere throw',680],['Structured bag',950]],
  s6:['Desert Glow','Scented candles in white and gold vessels.',['Tall candle',160],['Low candle',130]],
  wL:['Maison Zahra','Large perfume bottles made for display.',['Amber noir, 100 ml',720],['White musk, 100 ml',640]]}}};
const KIND={shelf:'Shelf',window:'Window display',table:'Central display table',vitrine:'Glass vitrine',till:'By the till',corner:'Brand corner',wall:'Wall display',pavement:'Pavement stand'};
const ABOUT={shelf:'Lit from above, at eye level or just below.',window:'Seen by everyone who walks past, day and night.',table:'The first thing people walk around when they come in.',vitrine:'A lit glass case at the counter, for small and precious things.',till:'Right where people pay. Best for small extras.',corner:'A corner of the shop that is all yours, for a full range or large pieces.',wall:'For prints, textiles and anything that hangs.',pavement:'Outside by the door, during opening hours.'};
const STAGE={window:0,pavement:0,table:.55,vitrine:.55,till:.55,corner:.55,wall:.55,shelf:1};
/* Who is looking. On inraf.com pass it in the address: ?embed=1&role=renter|shopper|owner&shop=pt */
const Q=new URLSearchParams(location.search),EMBED=Q.has('embed'),LOCK={renter:'make',shopper:'shop',owner:'own'}[Q.get('role')];
let mode=LOCK||'make',role=mode;
const SLIM=EMBED&&Q.has('slim'),INSIDE=SLIM||Q.get('start')=='inside';
const send=(type,d)=>{if(EMBED&&parent!==window)parent.postMessage({type:'inraf:'+type,...d},location.origin)};
const KEY='inraf-shops-v2',EXPOSE={A:1.75,B:1.45,C:1.25,D:1.25};
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
/* Languages. English is the key; translations live in i18n.js. Follows the site's own setting (localStorage "inraf.lang"). */
const LANGS={en:['en','en-IE','ltr'],ar:['ar-EG','ar-EG-u-nu-latn','rtl'],tr:['tr-TR','tr-TR','ltr'],pt:['pt-PT','pt-PT','ltr']},LKEY='inraf.lang';
let LANG='en';const okLang=l=>LANGS[l=String(l||'').slice(0,2).toLowerCase()]?l:null;
try{LANG=okLang(new URLSearchParams(location.search).get('lang'))||okLang(localStorage.getItem(LKEY))||'en'}catch(e){}
const _T=(s,...v)=>{const w=LANG=='en'?s:I18N[s]?.[LANG]||s;return v.length?w.replace(/\{(\d)\}/g,(m,i)=>v[i]):w};
const isR=()=>LANGS[LANG][2]=='rtl',place_=c=>_T('{0}, {1}',_T(C[c].city),_T(C[c].n));
const nSpaces=n=>{if(LANG=='ar')return n==0?'مفيش أماكن للإيجار':n==1?'مكان واحد للإيجار':n==2?'مكانين للإيجار':n<11?n+' أماكن للإيجار':n+' مكان للإيجار';if(LANG=='tr')return n+' kiralık alan';if(LANG=='pt')return n+(n==1?' espaço':' espaços')+' para alugar';return n+(n==1?' space':' spaces')+' to rent'};
function applyLang(){const h=document.documentElement;h.lang=LANGS[LANG][0];h.dir=LANGS[LANG][2];document.querySelectorAll('[data-i]').forEach(e=>e.textContent=_T(e.dataset.i));document.querySelectorAll('[data-ia]').forEach(e=>e.setAttribute('aria-label',_T(e.dataset.ia)))}
let onLang=()=>{};
function setLang(l,keep){l=okLang(l);if(!l||l==LANG)return;LANG=l;if(keep)try{localStorage.setItem(LKEY,l)}catch(e){}applyLang();onLang()}
addEventListener('storage',e=>{if(e.key==LKEY)setLang(e.newValue)});
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const EXTRA=['wL','wR','wall','tab','vit','till','cor','pav'];
const fresh=(id,c,name,own)=>({id,c,name,own:!!own,rent:{},shut:own?Object.fromEntries(EXTRA.map(k=>[k,1])):{},mine:{},bag:[]}); // a new shop starts with shelves on, other spaces off
function load(){try{const s=JSON.parse(localStorage.getItem(KEY));if(s?.length)return s}catch(e){}
  const L=Object.keys(C).map(c=>fresh(c,c,C[c].shop));
  try{const o=JSON.parse(localStorage.getItem('inraf-shop-v1'));if(o){const p=L[0];p.name=o.name||p.name;for(const k in o.mine||{})p.mine['s'+k]=o.mine[k];(o.rent||[]).forEach((r,i)=>{if(r!=(i<4?45:40))p.rent['s'+i]=r});(o.open||[]).forEach((v,i)=>{if(!v)p.shut['s'+i]=1})}}catch(e){}return L}
const L=load();let S=L[0],full=false;const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(L));full=false}catch(e){full=true}};
const AR={hu:v=>v+' فورنت',eg:v=>v+' جنيه',ae:v=>v+' درهم'};
const cc=()=>C[S.c],eur=n=>{n=+n;const d=n%1?2:0;return(LANG=='ar'&&AR[S.c]||cc().cur)(n.toLocaleString(LANGS[LANG][1],{minimumFractionDigits:d,maximumFractionDigits:2}))};
const base=s=>Math.max(cc().r,Math.round(s.rent*cc().f/cc().r)*cc().r),rent=s=>S.rent[s.id]??base(s),fee=s=>Math.max(rent(s)*.1,Math.round(4*cc().f));
const maker=s=>S.own?null:cc().m[s.id],mine=s=>S.mine[s.id],rented=s=>!!(maker(s)||mine(s)?.live),isOpen=s=>!S.shut[s.id];
// what each viewer may choose: renters only free spaces the owner offers, shoppers everything on show, owners everything
const can=s=>mode=='own'||!!info(s)?.open||(mode=='make'?!maker(s)&&!mine(s)?.other&&(isOpen(s)||!!mine(s)?.live):rented(s)||isOpen(s));
const nav=()=>SP.filter(can),lit=s=>mode=='make'&&!can(s)?.1:1;
let INFO=null;const info=s=>INFO?.spaces?.[s.id]; // facts the site sends, already in the reader's language
let SP=[];const by=id=>SP.find(s=>s.id==id);
const label=s=>{const n=S.names?.[s.id];if(typeof n=='string')return esc(n);if(n)return(n[2]?n[2]+(n[1]?'abcdefgh'[n[1]-1]:'')+' · ':'')+_T(n[0])+(n[1]&&!n[2]?' '+n[1]:'');return s.kind=='shelf'?_T('Shelf {0}',+s.id[1]+1):s.id=='wL'?_T('Left window'):s.id=='wR'?_T('Right window'):_T(KIND[s.kind])};
const pc=v=>Math.round(v*100),cm=s=>info(s)?.size?esc(info(s).size):s.kind=='wall'?_T('{0} by {1} cm',pc(s.w),pc(s.h)):_T('{0} by {1} cm, {2} cm high',pc(s.w),pc(s.d),pc(s.h));
const units=s=>S.units?.[s.id]||1,left=s=>Math.max(0,units(s)-(mine(s)?.live&&!mine(s).other?1:0)); // how many units of a space are offered, and still free
const month=s=>_T('{0} a month',(units(s)>1?units(s)+' × ':'')+eur(rent(s))),about=s=>_T(ABOUT[s.kind]);
const who=s=>maker(s)?.[0]||(mine(s)?.live?mine(s).brand||_T('Your brand'):isOpen(s)?_T('For rent, {0} a month',eur(rent(s))):_T('Not for rent'));

