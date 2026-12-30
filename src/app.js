'use strict';
// Local Radar. Forecast, conditions and warnings come from the National Weather Service, radar pictures from NOAA,
// and the map from USGS. Nothing else is contacted. The last forecast is kept on the phone so it opens with no signal.
const API='https://api.weather.gov',WMS='https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows',KEY='radar:v1';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const icon=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const num=v=>typeof v==='number'&&isFinite(v);

// ---------- what is kept on the phone ----------
// spot: where the forecast is for. place: what the weather service calls that spot. wx: the last forecast for it.
// A saved copy that does not look right is dropped piece by piece rather than trusted.
function load(){const none={v:1,spot:null,place:null,wx:null};
  try{const s=JSON.parse(localStorage.getItem(KEY)),str=v=>typeof v==='string';if(!s||s.v!==1)return none;
    const sp=s.spot,p=s.place,w=s.wx;
    if(!(sp&&num(sp.lat)&&num(sp.lon)&&Math.abs(sp.lat)<=85&&Math.abs(sp.lon)<=180))return none;
    const okP=p&&str(p.key)&&num(p.at)&&(p.none===true||(str(p.name)&&str(p.hourly)&&str(p.forecast)&&str(p.stations)&&(p.sta==null||Array.isArray(p.sta))));
    const okW=w&&str(w.key)&&[w.hours,w.parts,w.alerts].every(Array.isArray)&&[w.hoursAt,w.partsAt,w.alertsAt,w.tryAt].every(num);
    return{v:1,spot:{lat:sp.lat,lon:sp.lon,mine:!!sp.mine},place:okP?p:null,wx:okP&&okW?w:null}}catch(e){return none}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
const keyOf=s=>`${+s.lat.toFixed(2)},${+s.lon.toFixed(2)}`;
let S=load();
// The weather service gets the spot rounded to two decimals, about half a mile.

// ---------- clock and units ----------
// The place the weather service gave for the spot on screen, if it has one.
const here=()=>S.spot&&S.place&&S.place.key===keyOf(S.spot)&&!S.place.none?S.place:null;
function fmt(o){const h=here(),tz=h&&h.tz;try{return new Intl.DateTimeFormat('en-US',tz?{...o,timeZone:tz}:o)}catch(e){return new Intl.DateTimeFormat('en-US',o)}}
const clock=t=>fmt({hour:'numeric',minute:'2-digit'}).format(new Date(t));
const hourOf=t=>fmt({hour:'numeric'}).format(new Date(t));
const dayKey=t=>fmt({year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const dayClock=t=>fmt({weekday:'short',hour:'numeric',minute:'2-digit'}).format(new Date(t));
const when=t=>dayKey(t)===dayKey(Date.now())?clock(t):dayClock(t);
const toF=q=>q&&num(q.value)?(/degF/.test(q.unitCode)?q.value:q.value*9/5+32):null;
const toMph=q=>q&&num(q.value)?(/km_h/.test(q.unitCode)?q.value*.621371:/m_s/.test(q.unitCode)?q.value*2.23694:q.value):null;
const compass=d=>num(d)?['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(d/22.5)%16]:'';
const degF=p=>p.temperature&&typeof p.temperature==='object'?toF(p.temperature):num(p.temperature)?(p.temperatureUnit==='C'?p.temperature*9/5+32:p.temperature):null;
const deg=v=>Math.round(v)+'°';

function iconFor(text,day){const s=String(text||'').toLowerCase();
  if(/thunder|t-storm/.test(s))return'cloud-lightning';
  if(/sleet|freezing|ice|wintry|hail/.test(s))return'cloud-hail';
  if(/snow|flurr|blizzard/.test(s))return'cloud-snow';
  if(/drizzle/.test(s))return'cloud-drizzle';
  if(/rain|shower/.test(s))return'cloud-rain';
  if(/fog|haze|mist|smoke/.test(s))return'cloud-fog';
  if(/partly|mostly sunny|mostly clear|few clouds/.test(s))return day?'cloud-sun':'cloud-moon';
  if(/cloud|overcast/.test(s))return'cloud';
  if(/wind|breezy|blustery/.test(s))return'wind';
  return day?'sun':'moon'}
// The forecast text says how much snow to expect; pull that out so it can sit on the day's row.
// It keeps the kind (snow, sleet, ice) and the word "possible" as the forecaster wrote them.
function snowOf(d){const out=[],re=/\b((?:snow|sleet|ice)(?: and (?:snow|sleet|ice))?) accumulation of (.+?)( possible| expected)?\.(?=\s|$)/gi;let m;
  while((m=re.exec(d||'')))out.push(m[1].toLowerCase()+' '+m[2].replace(/(\d) inch(es)?\b/,'$1 in').trim()+(/possible/i.test(m[3]||'')?' possible':''));
  return out.join(', ')}

// ---------- messages ----------
const M={loc:'',wx:''};
function msg(k,t){M[k]=t;say()}
function say(){const w=S.spot&&S.wx&&S.wx.key===keyOf(S.spot)?S.wx:null,s=[M.loc,M.wx,M.wx||busy?'':status(w)].filter(Boolean).join(' ');if($('say').textContent!==s)$('say').textContent=s;$('say').hidden=!s}

// ---------- the weather service ----------
async function get(url,tries=2,ms=15000){
  if(typeof url!=='string'||!url.startsWith(API+'/'))throw Error('address');
  for(let n=1;;n++){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
    try{const r=await fetch(url,{signal:c.signal,cache:'no-cache'});
      if(r.status===404)throw Object.assign(Error('none'),{none:true});
      if(!r.ok)throw Error(r.status);
      return await r.json()}
    catch(e){if(e.none||n>=tries)throw e;await sleep(900)}
    finally{clearTimeout(t)}}}
const hourRow=p=>({t:p.startTime,end:p.endTime,temp:degF(p),pop:p.probabilityOfPrecipitation&&num(p.probabilityOfPrecipitation.value)?p.probabilityOfPrecipitation.value:0,wind:[p.windDirection,p.windSpeed].filter(Boolean).join(' '),short:p.shortForecast||'',day:!!p.isDaytime});
const partRow=p=>({...hourRow(p),name:p.name||'',detail:p.detailedForecast||''});
const alertRow=f=>{const p=f.properties||{};return{id:String(p.id||f.id||p.event),event:p.event||'Weather alert',sev:p.severity||'',head:p.headline||'',desc:p.description||'',instr:p.instruction||'',ends:p.ends||'',expires:p.expires||''}};
// The nearest stations, closest first. A station that has no fresh temperature is skipped for the next one.
// Gives null when the stations answered but none had a reading, and fails when none could be reached, so a reading already on screen is kept.
const freshAt=t=>{const age=Date.now()-Date.parse(t);return age<2*36e5&&age>-6e5};
async function observe(place){
  if(!place.sta){const d=await get(place.stations+'?limit=3',2,8000);place.sta=d.features.map(f=>({id:f.properties.stationIdentifier,name:String(f.properties.name||'').replace(/\s+/g,' ').trim()})).filter(s=>/^[A-Za-z0-9]{3,8}$/.test(s.id))}
  let reached=!place.sta.length;
  for(const s of place.sta){let o;try{o=(await get(`${API}/stations/${s.id}/observations/latest`,1,8000)).properties}catch(e){if(e.none)reached=true;continue}
    reached=true;const temp=toF(o.temperature);if(temp==null||!freshAt(o.timestamp))continue;
    const chill=toF(o.windChill),heat=toF(o.heatIndex);
    return{t:o.timestamp,temp,feels:chill!=null?chill:heat,mph:toMph(o.windSpeed),gust:toMph(o.windGust),dir:compass(o.windDirection&&o.windDirection.value),hum:o.relativeHumidity&&num(o.relativeHumidity.value)?o.relativeHumidity.value:null,text:o.textDescription||'',name:s.name}}
  if(!reached)throw Error('stations');
  return null}

// Each part (hours, days, warnings, station reading) is shown as soon as it arrives and carries the time it was last fetched.
// tryAt is when the last full try started, so a part older than that is one the last try could not get.
let seq=0,tried=0,busy=false;
async function refresh(){
  const spot=S.spot;if(!spot)return;
  const me=++seq,key=keyOf(spot),started=tried=Date.now();
  busy=true;$('refresh').classList.add('busy');msg('wx','');render();
  try{
    let place=S.place&&S.place.key===key?S.place:null;
    if(!place||place.none||Date.now()-place.at>864e5){
      try{const p=(await get(`${API}/points/${key}`)).properties,r=p.relativeLocation&&p.relativeLocation.properties,far=r&&r.distance&&r.distance.value>25000;
        place={key,name:r&&r.city?`${far?'Near ':''}${r.city}, ${r.state}`:'Your spot',tz:p.timeZone||'',hourly:p.forecastHourly,forecast:p.forecast,stations:p.observationStations,sta:null,at:Date.now()}}
      catch(e){if(me!==seq)return;
        if(e.none)place={key,none:true,at:Date.now()};
        else if(!place||place.none){msg('wx','Could not reach the weather service. Check your signal, then tap the refresh button.');return}}
      if(me!==seq)return;
      S.place=place;if(S.wx&&S.wx.key!==key)S.wx=null;save();render()}
    if(place.none){S.wx=null;save();msg('wx','The National Weather Service has no forecast for this spot. It covers the United States.');return}
    if(!S.wx||S.wx.key!==key)S.wx={key,hours:[],parts:[],alerts:[],obs:null,hoursAt:0,partsAt:0,alertsAt:0,tryAt:0,water:false};
    const wx=S.wx,lost={};
    const put=(k,job)=>job.then(v=>{if(me!==seq)return;wx[k]=v;if(k!=='obs')wx[k+'At']=Date.now();save();render()},e=>{lost[k]=e});
    await Promise.all([
      put('hours',get(place.hourly).then(d=>d.properties.periods.slice(0,36).map(hourRow))),
      put('parts',get(place.forecast).then(d=>d.properties.periods.map(partRow))),
      put('alerts',get(`${API}/alerts/active?point=${key}`).then(d=>d.features.map(alertRow))),
      put('obs',observe(place))]);
    if(me!==seq)return;
    // Spots on the water get warnings and a station reading, but the weather service has no forecast for them yet.
    wx.water=!!(lost.hours&&lost.hours.none&&lost.parts&&lost.parts.none);
    if(wx.water){wx.hours=[];wx.parts=[];wx.hoursAt=wx.partsAt=started}
    wx.tryAt=started;save()}
  finally{if(me===seq){busy=false;$('refresh').classList.remove('busy');render()}}}
// What the last try could not get, said in plain words. Worked out from the saved times so it is still true when the app is opened again.
function status(wx){
  if(!wx||!wx.tryAt)return'';
  const out=[],f=Math.min(wx.hoursAt,wx.partsAt),some=Math.max(wx.hoursAt,wx.partsAt);
  if(wx.water)out.push('The weather service has no forecast for spots on the water yet. Pick a spot on land nearby for the forecast.');
  else if(f<wx.tryAt)out.push(!some?'Could not reach the weather service. Check your signal, then tap the refresh button.':f?`Could not get the latest forecast. Showing the one from ${when(f)}.`:'Part of the forecast could not be loaded. Tap the refresh button to try again.');
  if(wx.alertsAt<wx.tryAt)out.push(wx.alertsAt?`Warnings could not be checked. They were last checked ${when(wx.alertsAt)}.`:'Warnings could not be checked. Tap the refresh button to try again.');
  return out.join(' ')}

// ---------- drawing the page ----------
const open={alerts:new Set(),days:new Set()};
function keep(box,set){box.querySelectorAll('details').forEach(d=>d.open?set.add(d.dataset.k):set.delete(d.dataset.k))}
function fact(dl,k,v){const d=el('div');d.append(el('dt','',k),el('dd','',v));dl.append(d)}
// A day is its daytime half and the night after it. A night already under way stands alone at the top.
function dayRows(parts,now){
  const rows=[];
  for(const p of parts){if(!(Date.parse(p.end)>now))continue;const last=rows[rows.length-1];
    if(!p.day&&last&&last.d&&!last.n)last.n=p;else rows.push(p.day?{d:p}:{n:p})}
  return rows.map(r=>{const lead=r.d||r.n,late=!r.d&&Date.parse(lead.t)<=now&&dayKey(lead.t)!==dayKey(now),snow=[];
    if(r.d&&snowOf(r.d.detail))snow.push(snowOf(r.d.detail));
    if(r.n&&snowOf(r.n.detail))snow.push((r.d?'Night: ':'')+snowOf(r.n.detail));
    return{k:lead.t,name:late?'Overnight':lead.name,short:lead.short,icon:iconFor(lead.short,lead.day),hi:r.d?r.d.temp:null,lo:r.n?r.n.temp:null,snow,parts:[r.d,r.n].filter(Boolean)}})}

function render(){
  const spot=S.spot,key=spot&&keyOf(spot),pl=here(),wx=S.wx&&S.wx.key===key?S.wx:null,now=Date.now();
  $('welcome').hidden=!!spot;$('refresh').hidden=!spot;
  $('place').textContent=pl?pl.name:'Local Radar';
  // The forecast is as old as its older half.
  const at=wx?Math.min(wx.hoursAt||wx.partsAt,wx.partsAt||wx.hoursAt):0,upd=at?'Updated '+when(at):busy?'Getting the forecast':'';
  if($('updated').textContent!==upd)$('updated').textContent=upd;
  say();
  const hrs=wx?wx.hours.filter(h=>Date.parse(h.end)>now):[],cur=hrs[0],obs=wx&&wx.obs&&freshAt(wx.obs.t)?wx.obs:null;
  // Right now: a measurement from the nearest station when there is a fresh one, else this hour's forecast.
  $('now').hidden=!(obs||cur);
  if(obs||cur){
    const temp=obs?obs.temp:cur.temp,sky=obs&&obs.text?obs.text:cur?cur.short:'',dl=$('facts');
    $('temp').textContent=num(temp)?deg(temp):'';$('nowIcon').innerHTML=icon(iconFor(sky,cur?cur.day:true));$('sky').textContent=sky;
    dl.textContent='';
    if(obs){
      if(num(obs.feels)&&Math.round(obs.feels)!==Math.round(obs.temp))fact(dl,'Feels like',deg(obs.feels));
      if(num(obs.mph))fact(dl,'Wind',obs.mph<1?'Calm':`${obs.dir} ${Math.round(obs.mph)} mph${num(obs.gust)?`, gusts ${Math.round(obs.gust)}`:''}`.trim());
      if(num(obs.hum))fact(dl,'Humidity',Math.round(obs.hum)+'%')}
    else if(cur.wind)fact(dl,'Wind',cur.wind);
    if(cur&&cur.pop>0)fact(dl,'Rain or snow chance',cur.pop+'%');
    $('nowSrc').textContent=obs?`Measured at ${obs.name||'the nearest station'}, ${when(obs.t)}`:Date.parse(cur.t)<=now?'Forecast for this hour':'Forecast for '+hourOf(cur.t)}

  const sevRank=a=>({Extreme:0,Severe:1,Moderate:2,Minor:3}[a.sev]??4),box=$('alerts');
  keep(box,open.alerts);box.textContent='';
  // A warning stays up until the weather it is about is over; one with no such time stays until its notice runs out.
  for(const a of(wx?wx.alerts:[]).filter(a=>!(Date.parse(a.ends||a.expires)<=now)).sort((x,y)=>sevRank(x)-sevRank(y))){
    const d=el('details','alert'+(sevRank(a)<2?' bad':'')),s=el('summary'),t=el('span','',a.event),b=el('div','body');
    d.dataset.k=a.id;d.open=open.alerts.has(a.id);
    if(a.ends&&!isNaN(Date.parse(a.ends)))t.append(el('small','','until '+when(a.ends)));
    s.insertAdjacentHTML('beforeend',icon('triangle-alert'));s.append(t);s.insertAdjacentHTML('beforeend',icon('chevron-down').replace('"i"','"i chev"'));
    for(const x of[a.head,a.desc,a.instr])if(x)b.append(el('p','',x));
    d.append(s,b);box.append(d)}

  $('hoursBox').hidden=!hrs.length;const hb=$('hours'),left=hb.scrollLeft;hb.textContent='';
  hrs.slice(0,12).forEach((h,i)=>{const c=el('div','hour');c.setAttribute('role','listitem');
    const label=i===0&&Date.parse(h.t)<=now?'Now':hourOf(h.t);c.append(el('div','t',label));c.insertAdjacentHTML('beforeend',icon(iconFor(h.short,h.day)));
    c.append(el('div','d',num(h.temp)?deg(h.temp):''),el('div','p'+(h.pop>=30?' wet':''),h.pop>0?h.pop+'%':''));
    c.setAttribute('aria-label',`${label}, ${num(h.temp)?Math.round(h.temp)+' degrees':''}, ${h.short}${h.pop>0?', '+h.pop+' percent chance of rain or snow':''}`);
    hb.append(c)});hb.scrollLeft=left;

  const rows=wx?dayRows(wx.parts,now):[],db=$('days');
  $('daysBox').hidden=!rows.length;keep(db,open.days);db.textContent='';
  for(const r of rows){const d=el('details','day'),s=el('summary'),n=el('span','name',r.name),hl=el('span','hl'),m=el('div','more');
    d.dataset.k=r.k;d.open=open.days.has(r.k);
    n.append(el('span','short',r.short));
    if(num(r.hi))hl.append(deg(r.hi));if(num(r.lo))hl.append(el('span','',deg(r.lo)));
    hl.setAttribute('role','img');hl.setAttribute('aria-label',[num(r.hi)?'high '+Math.round(r.hi):'',num(r.lo)?'low '+Math.round(r.lo):''].filter(Boolean).join(', '));
    s.insertAdjacentHTML('beforeend',icon(r.icon));s.append(n,hl);
    for(const x of r.snow)s.append(el('span','chip',x[0].toUpperCase()+x.slice(1)));
    for(const p of r.parts){const x=el('p');x.append(el('b','',(p===r.parts[0]?r.name:p.name)+': '),p.detail||p.short);m.append(x)}
    d.append(s,m);db.append(d)}
}

// ---------- the map and the radar loop ----------
const map=L.map('map',{zoomControl:false,attributionControl:false,minZoom:4,maxZoom:11,maxBounds:[[12,-180],[72,-50]],maxBoundsViscosity:.7});
L.control.zoom({position:'topright'}).addTo(map);
L.control.attribution({prefix:false}).addAttribution('Map: USGS · Radar: NOAA').addTo(map);
L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',{maxZoom:11,className:'base'}).addTo(map);
map.setView(S.spot?[S.spot.lat,S.spot.lon]:[39.5,-96],S.spot?8:4);
let pin=null,moved=false;
function drawPin(){if(pin)pin.remove();pin=S.spot?L.marker([S.spot.lat,S.spot.lon],{icon:L.divIcon({className:'me',iconSize:[20,20]}),interactive:false,keyboard:false}).addTo(map):null}
// After the map is dragged away, offer the forecast for the middle of the map.
function spotButton(){const c=map.getCenter(),far=!S.spot||(map.distance(c,[S.spot.lat,S.spot.lon])>3000&&map.latLngToContainerPoint(c).distanceTo(map.latLngToContainerPoint([S.spot.lat,S.spot.lon]))>70),show=moved&&far&&map.getZoom()>=6;$('spot').hidden=$('cross').hidden=!show}

// R.set is the loop on screen and R.box the ground it covers; R.next is the one loading for a new map view (R.want).
// The old one stays up until the new one has the frame being shown.
const R={times:[],at:0,q:0,set:[],box:null,url:'',next:null,want:null,wantUrl:'',zoom:0,gen:0,i:0,hold:0,failed:false,play:!matchMedia('(prefers-reduced-motion: reduce)').matches};
// NOAA lists the times it has pictures for, about every two minutes over two hours. Take eight of them, eight minutes apart.
async function radarTimes(){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),15000);
  try{const r=await fetch(WMS+'?service=WMS&version=1.3.0&request=GetCapabilities',{signal:c.signal});if(!r.ok)throw Error(r.status);
    const m=/<Dimension[^>]*name="time"[^>]*>([^<]+)</.exec(await r.text());
    const all=(m?m[1]:'').split(',').map(s=>s.trim()).filter(s=>/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s)&&!isNaN(Date.parse(s))).sort((a,b)=>Date.parse(a)-Date.parse(b));
    if(!all.length)throw Error('times');
    const last=Date.parse(all[all.length-1]),pick=[];
    // The older pictures sit on a fixed 8-minute clock, so each check downloads only the newest one.
    const step=8*6e4,base=Math.floor((last-1)/step)*step;
    for(let k=7;k>=0;k--){const want=k?base-(k-1)*step:last;let best=all[0];for(const s of all)if(Math.abs(Date.parse(s)-want)<Math.abs(Date.parse(best)-want))best=s;if(!pick.includes(best))pick.push(best)}
    return pick}
  finally{clearTimeout(t)}}
// Only the newest check counts, so a slow old answer cannot undo a newer one.
async function radarRefresh(){
  const q=++R.q;
  try{const times=await radarTimes();if(q!==R.q)return;R.at=Date.now();R.failed=false;
    if(times.join()!==R.times.join()||(!R.next&&!R.set.some(f=>f.ready))){R.times=times;frames(true)}else showFrame()}
  catch(e){if(q!==R.q)return;R.failed=true;showFrame()}}
// One picture per time, a bit bigger than the screen so small drags need no new download.
// same: only the times changed. If the view is still covered, the pictures already on the phone are kept and only new times are downloaded.
function frames(same){
  const size=map.getSize();if(!size.x||!size.y||!R.times.length)return;
  const z=map.getZoom(),keep=!!(same&&!R.next&&R.url&&R.box&&R.zoom===z&&R.box.contains(map.getBounds()));
  let b=R.box,url=R.url;
  if(!keep){b=map.getBounds().pad(.3);const sw=b.getSouthWest(),ne=b.getNorthEast(),a=map.project(sw,z),c=map.project(ne,z);
    let w=c.x-a.x,h=a.y-c.y;const k=Math.min(1,1200/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k);
    const A=L.CRS.EPSG3857.project(sw),C=L.CRS.EPSG3857.project(ne);
    url=`${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image%2Fpng8&transparent=true&crs=EPSG%3A3857&width=${w}&height=${h}&bbox=${A.x},${A.y},${C.x},${C.y}&time=`}
  const gen=++R.gen,fresh=[];
  if(R.next)R.next.forEach(f=>{if(!R.set.includes(f))f.ov.remove()});
  const set=R.next=R.times.map(t=>{const old=keep&&R.set.find(f=>f.t===t&&f.ready);if(old)return old;
    const f={t,ready:false,done:false,ov:L.imageOverlay(url+encodeURIComponent(t),b,{opacity:0,className:'radar',alt:''})};fresh.push(f);return f});
  R.want=b;R.wantUrl=url;R.zoom=z;
  for(const f of fresh){f.ov.on('load',()=>{f.ready=f.done=true;settle(gen)});f.ov.on('error',()=>{f.done=true;settle(gen)});f.ov.addTo(map)}
  if(!fresh.length)return settle(gen);
  // A picture that has neither arrived nor failed after 20 seconds is counted as failed.
  setTimeout(()=>{if(gen!==R.gen)return;let late=false;for(const f of set)if(!f.done){f.ov.off();f.done=late=true}if(late)settle(gen)},20000);
  showFrame()}
function settle(gen){
  if(gen!==R.gen)return;
  const n=R.next;
  if(n){const first=!R.set.some(f=>f.ready),i=first?n.length-1:Math.min(R.i,n.length-1);
    if(n[i].ready||n.every(f=>f.done)){R.set.forEach(f=>{if(!n.includes(f))f.ov.remove()});R.set=n;R.box=R.want;R.url=R.wantUrl;R.next=null;if(first)R.i=i}}
  showFrame()}
const readyOf=s=>s.map((f,i)=>f.ready?i:-1).filter(i=>i>=0);
function showFrame(){
  const s=R.set,ready=readyOf(s),sc=$('scrub'),note=$('radarNote'),c=map.getCenter(),loading=!!R.next;
  // NOAA's radar picture covers the lower 48 states. Outside it an empty map does not mean clear skies.
  const out=c.lng<-130||c.lng>-60||c.lat<20||c.lat>55?'This radar covers the lower 48 states only. ':'';
  const say=t=>{if(note.textContent!==out+t)note.textContent=out+t};
  sc.disabled=ready.length<2;sc.max=Math.max(0,s.length-1);
  if(!ready.length){$('frameTime').textContent='Radar';$('frameAge').textContent=loading||(!s.length&&!R.failed)?'loading':'no picture';
    say(!loading&&(R.failed||s.length)?'Radar could not load. Check your signal, then tap the refresh button.':'');return}
  if(!ready.includes(R.i))R.i=ready.reduce((a,b)=>Math.abs(b-R.i)<Math.abs(a-R.i)?b:a);
  s.forEach((f,i)=>f.ov.setOpacity(i===R.i?.82:0));
  const t=Date.parse(s[R.i].t),min=Math.round((Date.now()-t)/6e4),newest=Date.parse(s[ready[ready.length-1]].t),covered=R.box&&R.box.contains(map.getBounds());
  $('frameTime').textContent=clock(t);$('frameAge').textContent=loading&&!covered?'loading this view':min<1?'just now':min+' min ago';sc.value=R.i;
  sc.setAttribute('aria-valuetext',clock(t)+', '+(min<1?'just now':min===1?'1 minute ago':min+' minutes ago'));
  say(Date.now()-newest>25*6e4?`Radar is running behind. The newest picture is from ${when(newest)}.`:R.failed?'Radar could not update. Check your signal.':'')}
function playButton(){$('play').innerHTML=icon(R.play?'pause':'play');$('play').setAttribute('aria-label',R.play?'Pause the radar loop':'Play the radar loop')}
// Step through the pictures that loaded, resting on the newest before starting over.
setInterval(()=>{const ready=readyOf(R.set);if(!R.play||document.hidden||ready.length<2)return;
  const at=ready.indexOf(R.i);
  if(at>=ready.length-1){if(++R.hold<4)return;R.hold=0;R.i=ready[0]}else R.i=ready[at+1];
  showFrame()},600);
let mv=0;
map.on('dragstart',()=>{moved=true});
map.on('moveend',()=>{spotButton();showFrame();clearTimeout(mv);mv=setTimeout(()=>{const box=R.next?R.want:R.box;if(!box||map.getZoom()!==R.zoom||!box.contains(map.getBounds()))frames()},500)});

// ---------- where you are ----------
function setSpot(lat,lon,mine,center){
  S.spot={lat:+lat.toFixed(4),lon:+lon.toFixed(4),mine:!!mine};save();drawPin();
  if(center){moved=false;map.setView([lat,lon],Math.max(map.getZoom(),8))}
  spotButton();refresh()}
const DRAG='drag the map to your town, zoom in, and tap "Weather for this spot".';
// quiet: a check on opening the app, with no message if it fails and no jump if you have not moved.
// Only the newest request counts, and picking a spot by hand cancels one still on its way.
let locSeq=0;
function locate(quiet){const me=++locSeq;
  if(!navigator.geolocation){if(!quiet)msg('loc','This phone will not share its location here. Instead, '+DRAG);return}
  $('locate').classList.add('busy');
  navigator.geolocation.getCurrentPosition(p=>{if(me!==locSeq)return;$('locate').classList.remove('busy');msg('loc','');
    const lat=p.coords.latitude,lon=p.coords.longitude;if(!num(lat)||!num(lon)||Math.abs(lat)>85)return;
    if(quiet&&(!S.spot||!S.spot.mine||map.distance([lat,lon],[S.spot.lat,S.spot.lon])<1500))return;
    setSpot(lat,lon,true,!quiet||!moved)},
  e=>{if(me!==locSeq)return;$('locate').classList.remove('busy');if(quiet)return;
    msg('loc',e.code===1?'Your phone is not sharing its location with this page. '+(/iPhone|iPad|iPod/.test(navigator.userAgent)?'On an iPhone, open Settings, then Privacy & Security, then Location Services, and make sure it is on and allowed for Safari.':'Allow location for this page in your browser settings.')+' Then tap the location button again. Or '+DRAG:'Could not find your location. Try again near a window, or '+DRAG)},
  {enableHighAccuracy:false,timeout:15000,maximumAge:quiet?6e5:6e4})}

// ---------- buttons and timers ----------
$('locate').innerHTML=icon('locate-fixed');$('refresh').innerHTML=icon('refresh-cw');playButton();
$('start').onclick=$('locate').onclick=()=>locate(false);
$('refresh').onclick=()=>{refresh();radarRefresh()};
$('spot').onclick=()=>{const c=map.getCenter();locSeq++;$('locate').classList.remove('busy');msg('loc','');setSpot(c.lat,c.lng,false,true)};
$('play').onclick=()=>{R.play=!R.play;R.hold=0;playButton()};
$('scrub').oninput=e=>{R.play=false;playButton();R.i=+e.target.value;showFrame()};
// Catch up when the app comes back to the front, and every so often while it is open.
function tick(){if(document.hidden)return;
  if(S.spot&&Date.now()-tried>6e5)refresh();
  if(Date.now()-R.at>12e4)radarRefresh();showFrame();
  render()}
document.addEventListener('visibilitychange',tick);addEventListener('online',()=>{tried=0;R.at=0;tick()});setInterval(tick,6e4);

try{render()}catch(e){S.wx=S.place=null;save();render()}
drawPin();radarRefresh();
if(S.spot){refresh();
  if(S.spot.mine&&navigator.permissions&&navigator.permissions.query)navigator.permissions.query({name:'geolocation'}).then(p=>{if(p.state==='granted')locate(true)}).catch(()=>{})}

$('install').hidden=navigator.standalone||matchMedia('(display-mode: standalone)').matches||!/iPhone|iPad|iPod/.test(navigator.userAgent);
// Keeps the app's files on the phone, and picks up a new version only if the screen has not been touched yet.
// Some places the page can be shown (a preview frame) do not allow this, and the app must still run there.
try{if('serviceWorker' in navigator){const had=navigator.serviceWorker.controller;let used=false;for(const k of['pointerdown','keydown'])addEventListener(k,()=>used=true,{once:true});
  navigator.serviceWorker.register('./sw.js');document.addEventListener('visibilitychange',()=>{if(!document.hidden)navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).catch(()=>{})});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!used)location.reload()})}}catch(e){}
