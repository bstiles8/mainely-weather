'use strict';
// Mainely Weather. Forecast, conditions, warnings, wind, seas, snow and rain come from the National Weather Service,
// tide times and radar pictures from NOAA, and the map from USGS. Sunrise, sunset and the moon are worked out on the phone (sun.js).
// Nothing else is contacted. The last forecast is kept on the phone so it opens with no signal.
const API='https://api.weather.gov',TIDE='https://api.tidesandcurrents.noaa.gov',H=36e5,WMS='https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows',KEY='radar:v1';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const icon=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const num=v=>typeof v==='number'&&isFinite(v);

// ---------- cards ----------
// The page is a stack of cards. Which ones are on, and their order, are kept on the phone.
const CARDS=[['now','Right now'],['radar','Radar'],['hours','Next 12 hours'],['wet','Snow and rain'],['wind','Wind'],['days','The week'],['sea','On the water'],['tide','Tides'],['sun','Sun and moon'],['links','Before you head out']];
const on=id=>!S.off.includes(id);

// ---------- what is kept on the phone ----------
// spot: where the forecast is for. place: what the weather service calls that spot. wx: the last forecast for it.
// cards, off: the order of the cards and the ones turned off. spots: saved places. kt: wind in knots. sea: the marine area picked by hand.
// A saved copy that does not look right is dropped piece by piece rather than trusted.
function load(){const ids=CARDS.map(c=>c[0]),o={v:1,spot:null,place:null,wx:null,cards:ids.slice(),off:[],spots:[],kt:false,sea:''};
  try{const s=JSON.parse(localStorage.getItem(KEY)),str=v=>typeof v==='string',arr=Array.isArray;if(!s||s.v!==1)return o;
    const okSpot=p=>p&&num(p.lat)&&num(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180;
    if(arr(s.cards))o.cards=[...s.cards.filter((c,i,a)=>ids.includes(c)&&a.indexOf(c)===i),...ids.filter(c=>!s.cards.includes(c))];
    if(arr(s.off))o.off=ids.filter(c=>s.off.includes(c));
    if(arr(s.spots))o.spots=s.spots.filter(p=>okSpot(p)&&str(p.name)).slice(0,8).map(p=>({lat:p.lat,lon:p.lon,name:p.name.slice(0,40)}));
    o.kt=s.kt===true;if(str(s.sea)&&/^[A-Z]{3}\d{3}$/.test(s.sea))o.sea=s.sea;
    const sp=s.spot,p=s.place,w=s.wx;if(!okSpot(sp))return o;
    const ts=v=>num(v)&&v>=0&&v<4e12,day=v=>str(v)&&!isNaN(Date.parse(v));
    const okP=p&&str(p.key)&&ts(p.at)&&(p.none===true||(str(p.name)&&str(p.hourly)&&str(p.forecast)&&str(p.stations)&&str(p.grid)&&str(p.zone)&&(p.sta==null||arr(p.sta))));
    const okA=a=>a&&str(a.id)&&str(a.event),okH=h=>h&&day(h.t)&&day(h.end)&&str(h.short)&&str(h.wind)&&(h.temp===null||num(h.temp))&&num(h.pop)&&(h.name===undefined||str(h.name)&&str(h.detail)),nums=a=>arr(a)&&a.length<=48&&a.every(v=>v===null||num(v)),blocks=a=>arr(a)&&a.every(x=>arr(x)&&x.length===3&&x.every(num));
    const okW=w&&str(w.key)&&[w.hours,w.parts,w.alerts].every(arr)&&w.hours.every(okH)&&w.parts.every(okH)&&w.alerts.every(okA)&&[w.hoursAt,w.partsAt,w.alertsAt,w.tryAt].every(ts);
    const okG=g=>g&&ts(g.t0)&&['wind','gust','dir','wave','per'].every(k=>nums(g[k]))&&['snow','rain','ice'].every(k=>blocks(g[k]));
    if(okP)p.marine=p.marine===true;
    if(okW){if(!okG(w.grid)||!ts(w.gridAt)){w.grid=null;w.gridAt=0}
      if(!(w.obs&&str(w.obs.t)&&num(w.obs.temp)))w.obs=null;
      if(!(w.tide&&str(w.tide.name)&&num(w.tide.km)&&arr(w.tide.ev)&&w.tide.ev.every(e=>e&&ts(e.t)&&num(e.v)&&typeof e.hi==='boolean')&&ts(w.tideAt))){w.tide=null;w.tideAt=0}
      const x=w.sea;if(!(x&&str(x.zone)&&str(x.name)&&str(x.issued)&&arr(x.text)&&x.text.every(p=>p&&str(p.name)&&str(p.detail))&&arr(x.alerts)&&x.alerts.every(okA)&&[x.textAt,x.alertsAt].every(ts)))w.sea=null;else{x.own=!!(okP&&p.marine);x.bad=x.bad===true}}
    o.spot={lat:sp.lat,lon:sp.lon,mine:!!sp.mine};o.place=okP?p:null;o.wx=okP&&okW?w:null;return o}catch(e){return o}}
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
const whenH=t=>dayKey(t)===dayKey(Date.now())?hourOf(t):fmt({weekday:'short',hour:'numeric'}).format(new Date(t));
const compass=d=>num(d)?['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(d/22.5)%16]:'';
const degF=p=>p.temperature&&typeof p.temperature==='object'?toF(p.temperature):num(p.temperature)?(p.temperatureUnit==='C'?p.temperature*9/5+32:p.temperature):null;
const deg=v=>Math.round(v)+'°';
// Wind is kept in mph and shown in mph or knots, whichever was picked on the Wind card.
const spd=v=>Math.round(S.kt?v*.868976:v),unit=()=>S.kt?'kt':'mph';
const windText=(w,g,d,kt)=>{const k=kt?.868976:1,a=Math.round(w*k),b=num(g)?Math.round(g*k):0;return a<1&&b<1?'Calm':`${compass(d)} ${a} ${kt?'kt':'mph'}${b>a?`, gusts ${b}`:''}`.trim()};
// Miles between two spots, near enough for picking the closest station.
const miles=(a,b,c,d)=>{const r=Math.PI/180;return Math.hypot(((d-b+540)%360-180)*r*Math.cos((a+c)*r/2),(c-a)*r)*3959};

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
  if(typeof url!=='string'||!(url.startsWith(API+'/')||url.startsWith(TIDE+'/')))throw Error('address');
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
// Airports report barometricPressure; buoys and coast stations report seaLevelPressure instead.
const paOf=o=>[o.barometricPressure,o.seaLevelPressure].map(q=>q&&num(q.value)?q.value:0).find(Boolean)||0;
// Some stations are listed in capitals with a trailing code ("BRUNSWICK        ME  USTG"). Shown as "Brunswick ME".
const tidy=n=>{n=String(n||'').replace(/\s+/g,' ').trim();return/[a-z]/.test(n)?n:n.split(' ').filter(w=>!/^(USTG|ASOS|AWOS)$/.test(w)).map(w=>w.length>2?w[0]+w.slice(1).toLowerCase():w).join(' ')};
const freshAt=t=>{const age=Date.now()-Date.parse(t);return age<2*36e5&&age>-6e5};
async function observe(place){
  if(!place.sta){const d=await get(place.stations+'?limit=3',2,8000);place.sta=d.features.map(f=>({id:f.properties.stationIdentifier,name:tidy(f.properties.name)})).filter(s=>/^[A-Za-z0-9]{3,8}$/.test(s.id))}
  let reached=!place.sta.length;
  for(const s of place.sta){let o;try{o=(await get(`${API}/stations/${s.id}/observations/latest`,1,8000)).properties}catch(e){if(e.none)reached=true;continue}
    reached=true;const temp=toF(o.temperature);if(temp==null||!freshAt(o.timestamp))continue;
    const chill=toF(o.windChill),heat=toF(o.heatIndex);
    return{t:o.timestamp,temp,feels:chill!=null?chill:heat,mph:toMph(o.windSpeed),gust:toMph(o.windGust),dir:compass(o.windDirection&&o.windDirection.value),hum:o.relativeHumidity&&num(o.relativeHumidity.value)?o.relativeHumidity.value:null,dew:toF(o.dewpoint),mb:paOf(o)?paOf(o)/100:null,vis:o.visibility&&num(o.visibility.value)?o.visibility.value/1609.344:null,trend:null,text:o.textDescription||'',name:s.name,id:s.id}}
  if(!reached)throw Error('stations');
  return null}
// How far the barometer moved over the last three hours, in millibars. Stations report every 5 to 60 minutes,
// so it takes the oldest and newest readings in that time and needs them at least two and a half hours apart.
// The two readings must be the same kind of pressure, so one field is used for both.
async function trendOf(id){
  const d=await get(`${API}/stations/${id}/observations?start=${encodeURIComponent(new Date(Date.now()-3.6*H).toISOString().slice(0,19)+'Z')}`,1,8000);
  for(const k of['barometricPressure','seaLevelPressure']){
    const r=d.features.map(f=>({t:Date.parse(f.properties.timestamp),p:f.properties[k]&&f.properties[k].value})).filter(x=>x.t&&num(x.p)).sort((a,b)=>a.t-b.t),a=r[0],b=r[r.length-1];
    if(a&&b.t-a.t>=2.5*H)return(b.p-a.p)/100*3*H/(b.t-a.t)}
  return null}

// ---------- the detailed numbers ----------
// The weather service gives wind, waves, snow and rain as stretches of time with one value each ("from 1 PM for 6 hours: 12").
// durH reads the length of a stretch ("PT6H", "P1DT3H") in hours.
const durH=s=>{const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(s||'');return m?(+m[1]||0)*24+(+m[2]||0)+(+m[3]||0)/60:0};
function spans(q,k){const out=[];for(const x of q&&Array.isArray(q.values)?q.values:[]){const p=String(x.validTime).split('/'),t=Date.parse(p[0]),h=durH(p[1]);if(num(x.value)&&t&&h)out.push([t,t+h*H,+(x.value*k).toFixed(2)])}return out}
// Wind in mph, waves in feet, snow, rain and ice in inches. Wind and waves become one number per hour for the next 48 hours;
// amounts stay as the stretches they came in, because an amount belongs to its whole stretch.
function gridOf(d){const p=d.properties,t0=Math.floor(Date.now()/H)*H,end=t0+54*H,mph=q=>q&&/m_s/.test(q.uom)?2.23694:.621371;
  const hourly=(q,k)=>{const s=spans(q,k);return Array.from({length:48},(_,i)=>{const t=t0+i*H,x=s.find(x=>x[0]<=t&&t<x[1]);return x?x[2]:null})};
  const blocks=q=>spans(q,1/25.4).filter(x=>x[1]>t0&&x[0]<end);
  return{t0,wind:hourly(p.windSpeed,mph(p.windSpeed)),gust:hourly(p.windGust,mph(p.windGust)),dir:hourly(p.windDirection,1),wave:hourly(p.waveHeight,3.28084),per:hourly(p.wavePeriod,1),snow:blocks(p.snowfallAmount),rain:blocks(p.quantitativePrecipitation),ice:blocks(p.iceAccumulation)}}

// ---------- tides ----------
// The nearest NOAA tide station within 30 miles, from the list the app carries (coast.js).
function tideNear(s){let best=null;for(const t of TIDES){if(Math.abs(t[2]-s.lat)>.5)continue;const d=miles(s.lat,s.lon,t[2],t[3]);if(d<30&&(!best||d<best.km))best={id:t[0],name:t[1],km:d}}return best}
// High and low tides from half a day back to three days ahead, so the last and next ones are both known.
async function tideFor(spot){const st=tideNear(spot);if(!st)return null;
  const b=new Date(Date.now()-14*H).toISOString(),begin=b.slice(0,10).replace(/-/g,'')+' '+b.slice(11,16);
  const d=await get(`${TIDE}/api/prod/datagetter?product=predictions&application=MainelyWeather&datum=MLLW&interval=hilo&time_zone=gmt&units=english&format=json&station=${st.id}&range=86&begin_date=${encodeURIComponent(begin)}`);
  if(!Array.isArray(d.predictions))throw Error('tides');
  return{...st,ev:d.predictions.map(p=>({t:Date.parse(String(p.t).replace(' ','T')+':00Z'),v:parseFloat(p.v),hi:p.type==='H'})).filter(e=>e.t&&num(e.v))}}

// ---------- on the water ----------
// The marine forecast areas near a spot on land, nearest first, from the list the app carries (coast.js).
const watersNear=s=>WATERS.map(w=>({id:w[0],name:w[1],lat:w[2],lon:w[3],mi:miles(s.lat,s.lon,w[2],w[3])})).filter(w=>w.mi<80).sort((a,b)=>a.mi-b.mi);
// The marine forecast: the wording and warnings the weather service writes for a stretch of water.
// On the water it is the spot's own area, and the Wind numbers for that spot give the hour-by-hour seas.
// On land it is the nearest area, or the one picked with "Other waters nearby". A point picked for a whole area
// would not match its forecast, so the hour-by-hour seas are only shown for a spot that is itself on the water.
// Each piece is shown as it arrives and keeps the time it was fetched; a piece that fails leaves the last one in place.
async function seaLoad(me,place,spot,wx){
  let w;if(place.marine)w={id:place.zone,name:(WATERS.find(x=>x[0]===place.zone)||[])[1]||''};
  else{const near=watersNear(spot);w=near.find(x=>x.id===S.sea)||near[0]}
  if(!w||!/^[A-Z]{3}\d{3}$/.test(w.id)){wx.sea=null;return}
  if(!wx.sea||wx.sea.zone!==w.id)wx.sea={zone:w.id,name:w.name,own:!!place.marine,text:[],issued:'',alerts:[],textAt:0,alertsAt:0,bad:false};
  // `bad` marks a warnings check that failed, so it is said even when the last full try was fine.
  const sea=wx.sea,job=(p,f,no)=>p.then(v=>{if(S.wx!==wx||wx.sea!==sea)return;f(v);save();render()}).catch(()=>{if(no&&S.wx===wx&&wx.sea===sea){no();save()}});
  const jobs=[
    job(get(`${API}/zones/forecast/${w.id}/forecast`),d=>{sea.text=d.properties.periods.slice(0,6).map(p=>({name:String(p.name||''),detail:String(p.detailedForecast||'')}));sea.issued=d.properties.updated||'';sea.textAt=Date.now()}),
    job(get(`${API}/alerts/active?zone=${w.id}`),d=>{sea.alerts=d.features.map(alertRow);sea.alertsAt=Date.now();sea.bad=false},()=>{sea.bad=true})];
  if(!sea.name)jobs.push(job(get(`${API}/zones?id=${w.id}&include_geometry=false`),d=>{sea.name=String(d.features[0].properties.name||'')}));
  await Promise.all(jobs)}

// Each part (hours, days, warnings, station reading) is shown as soon as it arrives and carries the time it was last fetched.
// tryAt is when the last full try started, so a part older than that is one the last try could not get.
// refresh('wind') gets only what that one card needs, for when a card is turned on or other waters are picked.
// It leaves tryAt alone, so a piece it could not get still reads as older than the last full try.
let seq=0,tried=0,busy=false;
async function refresh(only){
  const spot=S.spot;if(!spot)return;
  const key=keyOf(spot);
  if(only&&(busy||!(S.wx&&S.wx.key===key&&S.wx.tryAt&&S.place&&S.place.key===key&&!S.place.none)))only='';
  const me=++seq,started=Date.now();if(!only)tried=started;
  busy=true;$('refresh').classList.add('busy');msg('wx','');render();
  try{
    let place=S.place&&S.place.key===key?S.place:null;
    if(!place||place.none||Date.now()-place.at>864e5){
      try{const p=(await get(`${API}/points/${key}`)).properties,r=p.relativeLocation&&p.relativeLocation.properties,far=r&&r.distance&&r.distance.value>25000;
        const marine=p.type==='marine';
        place={key,name:r&&r.city?`${marine?'Off ':far?'Near ':''}${r.city}, ${r.state}`:'Your spot',tz:p.timeZone||'',hourly:p.forecastHourly,forecast:p.forecast,stations:p.observationStations,grid:p.forecastGridData,marine,zone:String(p.forecastZone||'').split('/').pop(),state:r&&r.state||'',cwa:p.cwa||'',sta:null,at:Date.now()}}
      catch(e){if(me!==seq)return;
        if(e.none)place={key,none:true,at:Date.now()};
        else if(!place||place.none){msg('wx','Could not reach the weather service. Check your signal, then tap the refresh button.');return}}
      if(me!==seq)return;
      S.place=place;if(S.wx&&S.wx.key!==key)S.wx=null;save();render()}
    if(place.none){S.wx=null;save();msg('wx','The National Weather Service has no forecast for this spot. It covers the United States.');return}
    if(!S.wx||S.wx.key!==key)S.wx={key,hours:[],parts:[],alerts:[],obs:null,grid:null,tide:null,sea:null,hoursAt:0,partsAt:0,alertsAt:0,gridAt:0,tideAt:0,tryAt:0,water:false};
    const wx=S.wx,lost={};
    const put=(k,job)=>job.then(v=>{if(S.wx!==wx)return;wx[k]=v;if(k!=='obs')wx[k+'At']=Date.now();save();render()},e=>{lost[k]=e});
    // The hour-by-hour and week forecasts are for land. A spot on the water gets the marine forecast instead.
    // Cards that are turned off are not fetched.
    // Tide predictions do not change, so a set fetched in the last six hours that still reaches ahead is kept.
    const land=!place.marine,need=(...ids)=>ids.some(id=>on(id)&&(!only||only===id)),tideOk=wx.tide&&Date.now()-wx.tideAt<6*H&&wx.tide.ev.filter(e=>e.t>Date.now()).length>=4;
    await Promise.all([
      !only&&land&&put('hours',get(place.hourly).then(d=>d.properties.periods.slice(0,36).map(hourRow))),
      !only&&land&&put('parts',get(place.forecast).then(d=>d.properties.periods.map(partRow))),
      !only&&put('alerts',get(`${API}/alerts/active?point=${key}`).then(d=>d.features.map(alertRow))),
      need('now')&&put('obs',observe(place)).then(()=>wx.obs&&wx.obs.id&&trendOf(wx.obs.id).then(v=>{if(S.wx!==wx||!wx.obs)return;wx.obs.trend=v;save();render()},()=>{})),
      (need('wind','wet','now')||(!land&&need('sea')))&&typeof place.grid==='string'&&put('grid',get(place.grid).then(gridOf)),
      need('tide')&&!tideOk&&put('tide',tideFor(spot)),
      need('sea')&&seaLoad(me,place,spot,wx)]);
    if(me!==seq)return;
    if(!only){
      wx.water=!land||!!(lost.hours&&lost.hours.none&&lost.parts&&lost.parts.none);
      if(wx.water){wx.hours=[];wx.parts=[];wx.hoursAt=wx.partsAt=started}
      wx.tryAt=started}
    save()}
  finally{if(me===seq){busy=false;$('refresh').classList.remove('busy');render()}}}
// What the last try could not get, said in plain words. Worked out from the saved times so it is still true when the app is opened again.
function status(wx){
  if(!wx||!wx.tryAt)return'';
  const out=[],f=Math.min(wx.hoursAt,wx.partsAt),some=Math.max(wx.hoursAt,wx.partsAt);
  if(wx.water){if(!on('sea'))out.push('This spot is on the water. Turn on the "On the water" card under Customize for its forecast.');
    else if(!(wx.sea&&wx.sea.textAt)&&!wx.gridAt)out.push('Could not reach the weather service. Check your signal, then tap the refresh button.')}
  else if(f<wx.tryAt)out.push(!some?'Could not reach the weather service. Check your signal, then tap the refresh button.':f?`Could not get the latest forecast. Showing the one from ${when(f)}.`:'Part of the forecast could not be loaded. Tap the refresh button to try again.');
  if(wx.alertsAt<wx.tryAt)out.push(wx.alertsAt?`Warnings could not be checked. They were last checked ${when(wx.alertsAt)}.`:'Warnings could not be checked. Tap the refresh button to try again.');
  const sea=on('sea')&&wx.sea;if(sea&&(sea.bad||sea.alertsAt<wx.tryAt))out.push(sea.alertsAt?`Warnings for the waters could not be checked. They were last checked ${when(sea.alertsAt)}.`:'Warnings for the waters could not be checked.');
  return out.join(' ')}

// ---------- drawing the page ----------
const open={alerts:new Set(),days:new Set()};
function keep(box,set){box.querySelectorAll('details').forEach(d=>d.open?set.add(d.dataset.k):set.delete(d.dataset.k))}
// One reading with its name. A picture goes in front when one is given, and a long reading takes the full width.
function fact(dl,k,v,ic){const d=el('div',ic&&v.length>14?'wide':'');if(ic)d.innerHTML=icon(ic);d.append(el('dt','',k),el('dd','',v));dl.append(d)}
// A day is its daytime half and the night after it. A night already under way stands alone at the top.
function dayRows(parts,now){
  const rows=[];
  for(const p of parts){if(!(Date.parse(p.end)>now))continue;const last=rows[rows.length-1];
    if(!p.day&&last&&last.d&&!last.n)last.n=p;else rows.push(p.day?{d:p}:{n:p})}
  return rows.map(r=>{const lead=r.d||r.n,late=!r.d&&Date.parse(lead.t)<=now&&dayKey(lead.t)!==dayKey(now),snow=[];
    if(r.d&&snowOf(r.d.detail))snow.push(snowOf(r.d.detail));
    if(r.n&&snowOf(r.n.detail))snow.push((r.d?'Night: ':'')+snowOf(r.n.detail));
    return{k:lead.t,name:late?'Overnight':lead.name,short:lead.short,icon:iconFor(lead.short,lead.day),hi:r.d?r.d.temp:null,lo:r.n?r.n.temp:null,snow,parts:[r.d,r.n].filter(Boolean)}})}

// A card shows when it is turned on and has something to show. `has` remembers which ones had nothing, for the Customize list.
const has={};
const boxOf=id=>$(id+'Box');
function show(id,ok){has[id]=!!ok;boxOf(id).hidden=!(ok&&on(id));return ok&&on(id)}
// "Could not update" line for a card whose numbers are older than the last try.
const late=(at,wx)=>wx.tryAt&&at<wx.tryAt&&!busy?(at?` Could not get the latest. These came in ${when(at)}.`:' Could not get the latest.'):'';
// A card whose numbers have not arrived yet says so instead of vanishing: "Getting ..." while loading, "Could not get ..." after.
function waiting(id,can,what,lead,...rest){
  if(!show(id,can))return;
  $(lead).textContent=busy?`Getting ${what}.`:`Could not get ${what}. Check your signal, then tap the refresh button.`;
  for(const r of rest)$(r).textContent=''}
// A row of hour columns that keeps its sideways scroll when redrawn.
function strip(box,cols){const left=box.scrollLeft;box.textContent='';
  for(const c of cols){const e=el('div',c.lines[0].t==='Now'?'hour cur':'hour');e.setAttribute('role','listitem');e.setAttribute('aria-label',c.say);
    for(const x of c.lines){if(x.arrow!=null)e.insertAdjacentHTML('beforeend',`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(${(Math.round(x.arrow)+180)%360} 12 12)">${ICONS['arrow-up']}</g></svg>`);else e.append(el('div',x.c,x.t))}
    box.append(e)}
  box.scrollLeft=left}
function alertList(box,list,set,now){
  const sevRank=a=>({Extreme:0,Severe:1,Moderate:2,Minor:3}[a.sev]??4);
  keep(box,set);box.textContent='';
  // A warning stays up until the weather it is about is over; one with no such time stays until its notice runs out.
  for(const a of list.filter(a=>!(Date.parse(a.ends||a.expires)<=now)).sort((x,y)=>sevRank(x)-sevRank(y))){
    const d=el('details','alert'+(sevRank(a)<2?' bad':'')),s=el('summary'),t=el('span','',a.event),b=el('div','body');
    d.dataset.k=a.id;d.open=set.has(a.id);
    const sub=[a.where,a.ends&&!isNaN(Date.parse(a.ends))?'until '+when(a.ends):''].filter(Boolean).join(', ');if(sub)t.append(el('small','',sub));
    s.insertAdjacentHTML('beforeend',icon('triangle-alert'));s.append(t);s.insertAdjacentHTML('beforeend',icon('chevron-down').replace('"i"','"i chev"'));
    for(const x of[a.head,a.desc,a.instr])if(x)b.append(el('p','',x));
    d.append(s,b);box.append(d)}}
const inches=(v,d)=>v.toFixed(d)+' in';

// One line under the temperature for "do I go out": the strongest gusts in the next 12 hours when they reach 20 mph, and when rain or snow is likely.
function brief(wx,hrs,now){
  const g=wx&&now-wx.gridAt<2*H&&wx.grid,out=[];let top=null;
  if(g)for(let i=Math.max(0,Math.floor((now-g.t0)/H)),n=0;i<48&&n<12;i++,n++)if(num(g.gust[i])&&(!top||g.gust[i]>top.g))top={g:g.gust[i],t:g.t0+i*H};
  if(top&&top.g>=20)out.push(`Gusts to ${spd(top.g)} ${unit()} ${top.t<=now?'now':'around '+whenH(top.t)}.`);
  const wet=wetWhen(hrs.slice(0,12),now);if(wet)out.push(wet);
  $('brief').hidden=!out.length;$('brief').textContent=out.join(' ')}

// Wind for the next 24 hours from the detailed numbers. The arrow points the way the wind is blowing; the letters say where it comes from.
function drawWind(wx,now){
  const g=wx&&wx.grid,rows=[];
  if(g)for(let i=Math.max(0,Math.floor((now-g.t0)/H)),n=0;i<48&&n<24;i++,n++)if(num(g.wind[i]))rows.push({t:g.t0+i*H,w:g.wind[i],g:g.gust[i],d:g.dir[i]});
  if(!rows.length)return waiting('wind',!!wx,'the wind forecast','windNow','windHours','windSrc');
  show('wind',true);
  const peak=r=>num(r.g)?Math.max(r.g,r.w):r.w,top=rows.reduce((m,r)=>peak(r)>peak(m)?r:m),first=rows[0].t<=now;
  $('windNow').textContent=`${first?'This hour':whenH(rows[0].t)}: ${windText(rows[0].w,rows[0].g,rows[0].d,S.kt)}.`+(spd(peak(top))>=1&&top!==rows[0]?` Strongest${num(top.g)&&top.g>top.w?' gusts':''}: ${spd(peak(top))} ${unit()} around ${whenH(top.t)}.`:'');
  strip($('windHours'),rows.map((r,i)=>{const label=i===0&&first?'Now':hourOf(r.t),calm=spd(r.w)<1;
    return{say:`${label}, ${windText(r.w,r.g,r.d,S.kt)}`,lines:[{c:'t',t:label},calm||!num(r.d)?{c:'gap',t:''}:{arrow:r.d},{c:'d',t:spd(r.w)},{c:'p',t:calm?'calm':compass(r.d)},{c:'p',t:num(r.g)&&spd(r.g)>spd(r.w)?'gust '+spd(r.g):''}]}}));
  $('uMph').setAttribute('aria-pressed',!S.kt);$('uKt').setAttribute('aria-pressed',S.kt);
  $('windSrc').textContent='Forecast for this spot from the National Weather Service.'+late(wx.gridAt,wx)}

// When rain or snow is likely: the first run of hours at 55 percent or more, the level the weather service words as "likely".
function wetWhen(hrs,now){
  const i=hrs.findIndex(h=>h.pop>=55);if(i<0)return'';
  let j=i;while(j+1<hrs.length&&hrs[j+1].pop>=55)j++;
  const txt=hrs.slice(i,j+1).map(h=>h.short).join(' ').toLowerCase().replace(/snow showers?/g,'snow'),snow=/snow|flurr|blizzard/.test(txt),rain=/rain|shower|drizzle|thunder/.test(txt),ice=/sleet|freezing|ice|wintry/.test(txt);
  const kind=ice?'A wintry mix is':snow&&rain?'Rain and snow are':snow?'Snow is':rain?'Rain is':'Rain or snow is',end=Date.parse(hrs[j].end);
  return`${kind} likely ${Date.parse(hrs[i].t)<=now?'now':'from '+whenH(hrs[i].t)}${j===hrs.length-1?', through at least '+whenH(end):' until about '+whenH(end)}.`}
// Snow, rain and ice amounts in six-hour rows, the way the weather service gives them. An amount spread over a stretch is shared out by time.
// The first row is the six hours under way, so the total is worded "from ... through ...". A row counts only when the rain-and-melted-snow
// number covers it or it has snow or ice in it; a stretch with no numbers is left out and said so, never read as dry.
function drawWet(wx,hrs,now){
  const g=wx&&wx.grid,rows=[],six=6*H,w0=Math.floor(now/six)*six;
  const share=(list,a,b)=>list.reduce((s,x)=>{const o=Math.min(b,x[1])-Math.max(a,x[0]);return o>0?s+x[2]*o/(x[1]-x[0]):s},0),h0=Math.floor(now/H)*H,full=(a,b)=>{a=Math.max(a,h0);return g.rain.reduce((s,x)=>s+Math.max(0,Math.min(b,x[1])-Math.max(a,x[0])),0)>=b-a-1};let gap=false;
  if(g)for(let k=0;k<8;k++){const a=w0+k*six,b=a+six,r={a,b,snow:share(g.snow,a,b),rain:share(g.rain,a,b),ice:share(g.ice,a,b),part:!full(a,b)};if(!r.part||r.snow>=.05||r.ice>=.005||r.rain>=.005)rows.push(r)}
  if(rows.length){const last=rows[rows.length-1].b;gap=rows.some(r=>r.part)||rows.length<(last-w0)/six}
  if(!rows.length)return waiting('wet',!!wx,'the snow and rain amounts','wetWhen','wetRows','wetSrc');
  show('wet',true);
  const sum=k=>rows.reduce((s,r)=>s+r[k],0),snow=sum('snow'),rain=sum('rain'),ice=sum('ice'),end=whenH(rows[rows.length-1].b),parts=[];
  if(snow>=.05)parts.push(inches(snow,1)+' of snow');if(ice>=.005)parts.push(inches(ice,2)+' of ice');
  if(rain>=.005)parts.push(inches(rain,2)+(parts.length?' of water in all (rain plus melted snow and ice)':' of rain'));
  $('wetWhen').textContent=[wetWhen(hrs,now),parts.length?`Expected from ${whenH(rows[0].a)} through ${end}: ${parts.join(', ')}.`:gap?`No snow or rain in the numbers through ${end}, but some hours in that time have no numbers yet.`:`No snow or rain expected through ${end}.`,gap&&parts.length?'Some hours in that time have no amounts yet.':''].filter(Boolean).join(' ');
  const box=$('wetRows');box.textContent='';
  for(const r of rows){const bits=[];
    if(r.snow>=.05)bits.push('Snow '+inches(r.snow,1));if(r.ice>=.005)bits.push('Ice '+inches(r.ice,2));if(!bits.length&&r.rain>=.005)bits.push('Rain '+inches(r.rain,2));
    if(!bits.length)continue;const d=el('div','row');d.append(el('span','',`${whenH(r.a)} to ${hourOf(r.b)}`),el('b','',bits.join(', ')));box.append(d)}
  $('wetSrc').textContent='Expected amounts for this spot from the National Weather Service. They change as a storm gets closer.'+late(wx.gridAt,wx)}

// The marine forecast for the waters at or near the spot. Wind here is always in knots and seas in feet, as marine forecasts are.
// A spot on the water also gets seas and wind hour by hour.
function drawSea(wx,pl,now){
  const sea=wx&&wx.sea,g=sea&&sea.own&&wx.grid,rows=[];
  if(g)for(let i=Math.max(0,Math.floor((now-g.t0)/H)),n=0;i<48&&n<24;i++,n++)if(num(g.wave[i])||num(g.wind[i]))rows.push({t:g.t0+i*H,h:g.wave[i],p:g.per[i],w:g.wind[i],g:g.gust[i],d:g.dir[i]});
  if(!show('sea',!!sea))return;
  $('seaName').textContent=sea.name||'Marine forecast area '+sea.zone;
  const ft=h=>h<.5?'under 1 ft':Math.round(h)+' ft',seas=r=>num(r.h)?`seas ${ft(r.h)}${num(r.p)&&r.p>=1?` at ${Math.round(r.p)} seconds`:''}`:'',wind=r=>num(r.w)?'wind '+windText(r.w,r.g,r.d,true):'';
  $('seaNow').hidden=!rows.length;
  if(rows.length){const a=rows[0],t=[seas(a),wind(a)].filter(Boolean).join(', ');$('seaNow').textContent=`${a.t<=now?'This hour':whenH(a.t)}: ${t[0].toUpperCase()+t.slice(1)}.`}
  // The print carries this hour's seas and wind in big type; the sentence above says the same to a screen reader.
  $('seaArt').hidden=!rows.length;
  if(rows.length){const a=rows[0],big=$('seaBig');big.hidden=!num(a.h);
    if(num(a.h)){big.textContent=a.h<.5?'<1':Math.round(a.h);big.append(el('small','',' ft'))}
    $('seaPer').textContent=[a.t>now?whenH(a.t):'',num(a.h)&&num(a.p)&&a.p>=1?Math.round(a.p)+' sec period':''].filter(Boolean).join(', ');
    $('seaWind').textContent=num(a.w)?windText(a.w,a.g,a.d,true):''}
  $('seaHours').hidden=!rows.length;
  strip($('seaHours'),rows.map((r,i)=>{const label=i===0&&r.t<=now?'Now':hourOf(r.t),k=v=>Math.round(v*.868976);
    return{say:`${label}, ${[seas(r),wind(r)].filter(Boolean).join(', ')}`,lines:[{c:'t',t:label},{c:'d',t:num(r.h)?(r.h<.5?'<1':Math.round(r.h))+' ft':''},{c:'p',t:num(r.p)&&r.p>=1?Math.round(r.p)+' sec':''},num(r.w)&&num(r.d)&&k(r.w)>=1?{arrow:r.d}:{c:'gap',t:''},{c:'p b',t:num(r.w)?(k(r.w)<1?'calm':`${compass(r.d)} ${k(r.w)} kt`):''},{c:'p',t:num(r.g)&&k(r.g)>k(r.w)?'gust '+k(r.g):''}]}}));
  const tx=$('seaText');tx.textContent='';
  for(const p of sea.text){const x=el('p');x.append(el('b','',p.name+': '),p.detail);tx.append(x)}
  $('seaNext').hidden=sea.own||!S.spot||watersNear(S.spot).length<2;$('seaTip').hidden=sea.own;
  const iss=Date.parse(sea.issued),any=sea.text.length||rows.length,old=!busy&&wx.tryAt,note=[];
  if(any)note.push(`National Weather Service marine forecast${iss?', issued '+when(iss):''}.`,rows.length?'The hour-by-hour seas and wind are for this spot.':'','Not for navigation.');
  else note.push(busy?'Getting the marine forecast.':'Could not get the marine forecast. Check your signal, then tap the refresh button.');
  if(!busy&&any&&!sea.text.length)note.push('Could not get the forecast wording.');
  if(!busy&&any&&sea.own&&!rows.length)note.push('Could not get the hour-by-hour seas.');
  if(old&&sea.text.length&&sea.textAt<wx.tryAt)note.push(`Could not get the latest forecast wording. This came in ${when(sea.textAt)}.`);
  if(old&&rows.length&&wx.gridAt<wx.tryAt)note.push(`Could not get the latest hour-by-hour numbers. These came in ${when(wx.gridAt)}.`);
  $('seaSrc').textContent=note.filter(Boolean).join(' ')}

// High and low tides at the nearest NOAA station.
function drawTide(wx,now){
  const tide=wx&&wx.tide,ev=tide?tide.ev.filter(e=>e.t>now).slice(0,6):[];
  if(!ev.length)return waiting('tide',!!(wx&&S.spot&&tideNear(S.spot)),'the tides','tideNow','tideRows','tideSrc');
  show('tide',true);
  const n=ev[0],ft=v=>(Math.round(v*10)/10||0).toFixed(1)+' ft';
  $('tideNow').textContent=`${n.hi?'Rising':'Falling'}. ${n.hi?'High':'Low'} tide at ${when(n.t)}, ${ft(n.v)}.`;
  const box=$('tideRows');box.textContent='';
  for(const e of ev){const d=el('div','row');d.append(el('span','',e.hi?'High':'Low'),el('span','grow',dayKey(e.t)===dayKey(now)?clock(e.t):dayClock(e.t)),el('b','',ft(e.v)));box.append(d)}
  const mi=Math.round(tide.km);
  $('tideSrc').textContent=`NOAA predictions for ${tide.name}, ${mi<1?'under a mile':mi===1?'about 1 mile':`about ${mi} miles`} away. Heights are above the average lowest tide. Wind and weather can change the real level.`+(now-wx.tideAt>6*H?late(wx.tideAt,wx):'')}

// Sun and moon, worked out on the phone from the spot and the date. After dark it shows tomorrow.
// The clock offset of the place (minutes ahead of UTC) tells the sun math which calendar day is meant.
function tzMin(t){try{const p={};for(const x of fmt({hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(new Date(t)))p[x.type]=+x.value;
  return Math.round((Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute)-Math.floor(t/6e4)*6e4)/6e4)}catch(e){return-new Date(t).getTimezoneOffset()}}
function drawSun(spot,now){
  if(!show('sun',!!spot))return;
  const z=tzMin(now),noon=now-(((Math.floor(now/6e4)+z)%1440+1440)%1440-720)*6e4,day=d=>sunTimes(spot.lat,spot.lon,noon+d*24*H,tzMin(noon+d*24*H));
  let s=sunTimes(spot.lat,spot.lon,now,z),tom=false;
  if(now>(s.dusk||s.set||Infinity)){tom=true;s=day(1)}
  const dl=$('sunRows'),at=t=>t?clock(t):'none',m=moonPhase(now),len=s.rise&&s.set?Math.round((s.set-s.rise)/6e4):null;
  $('sunDay').textContent=tom?'Tomorrow':'Today';dl.textContent='';
  fact(dl,'First light',at(s.dawn));fact(dl,'Sunrise',at(s.rise));fact(dl,'Sunset',at(s.set));fact(dl,'Last light',at(s.dusk));
  if(len!=null)fact(dl,'Daylight',`${Math.floor(len/60)} hr ${len%60} min`);
  fact(dl,tom?'Moon tonight':'Moon',`${m.name}, ${Math.round(m.lit*100)}% lit`);
  // The print shows whichever comes next, first light or last light. The days either side are looked at too,
  // because far north a summer sunset can fall after midnight.
  const ev=[];
  for(const d of[-1,0,1]){const x=day(d);ev.push([x.dawn||x.rise,x.dawn?'First light':'Sunrise'],[x.dusk||x.set,x.dusk?'Last light':'Sunset'])}
  const nx=ev.filter(e=>e[0]>now).sort((a,b)=>a[0]-b[0])[0],[hm,ap]=nx?clock(nx[0]).split(/\s/):[''],big=$('sunBig');
  big.textContent=hm;if(ap)big.append(el('small','',' '+ap));
  $('sunLab').textContent=nx?nx[1]+(dayKey(nx[0])===dayKey(now)?'':' tomorrow'):'No sunrise or sunset today';
  $('sunLen').textContent=len!=null?`${Math.floor(len/60)} hr ${len%60} min of daylight`:'';
  $('sunHead').textContent=tideNear(spot)?'Sun and moon':'In the woods'}

// Pages Maine people check that have no feed an app can read. Each was opened and checked on December 30, 2026.
const LINKS=[
  ['Snowfall forecast by town','National Weather Service, Gray','https://www.weather.gov/gyx/winter','GYX','cloud-snow'],
  ['Snowfall forecast by town','National Weather Service, Caribou','https://www.weather.gov/car/winter','CAR','cloud-snow'],
  ['Buoys: waves, wind, water temperature','NERACOOS Mariners\' Dashboard','https://mariners.neracoos.org/','','life-buoy'],
  ['Portland buoy','NOAA buoy 44007','https://www.ndbc.noaa.gov/station_page.php?station=44007','','anchor'],
  ['Road conditions','New England 511','https://newengland511.org/region/Maine','','car'],
  ['Snow on the ground','NOAA snow depth reports','https://www.nohrsc.noaa.gov/nsa/reports.html?region=Northeast&var=snowdepth','','snowflake'],
  ['Fishing report and ice safety','Maine Inland Fisheries & Wildlife','https://www1.maine.gov/ifw/fishing-boating/fishing/fishing-report.html','','fish'],
  ['Snowmobile trail reports','Maine Snowmobile Association','https://www.mainesnowmobileassociation.com/trail-conditions/','','tree-pine'],
  ['Higher summits forecast','Mount Washington Observatory','https://mountwashington.org/weather/higher-summits-forecast/','','mountain-snow'],
  ['River levels','USGS water dashboard','https://dashboard.waterdata.usgs.gov/app/nwd/en/?aoi=state-me','','waves']];
function drawLinks(pl){
  if(!show('links',!!(pl&&pl.state==='ME')))return;
  const box=$('links');if(box.dataset.cwa===pl.cwa)return;box.dataset.cwa=pl.cwa;box.textContent='';
  for(const l of LINKS){if(l[3]&&l[3]!==(pl.cwa==='CAR'?'CAR':'GYX'))continue;
    const a=el('a','link');a.href=l[2];a.target='_blank';a.rel='noopener noreferrer';a.innerHTML=icon(l[4]);const t=el('span','grow',l[0]);t.append(el('small','',l[1]));a.append(t);a.insertAdjacentHTML('beforeend',icon('external-link'));box.append(a)}}

// Saved places sit in a row under the name. The one on screen is marked; a spot that is not saved yet gets a "Save this place" button.
function drawPlaces(pl){
  const nav=$('places'),k=S.spot&&keyOf(S.spot),saved=S.spots.some(p=>keyOf(p)===k),sig=JSON.stringify([S.spots,k,pl&&pl.name]);
  nav.hidden=!(S.spots.length||pl);if(nav.dataset.sig===sig)return;nav.dataset.sig=sig;nav.textContent='';
  S.spots.forEach((p,i)=>{const b=el('button','chip2',p.name);b.type='button';b.dataset.i=i;b.setAttribute('aria-pressed',keyOf(p)===k);nav.append(b)});
  if(pl&&!saved&&S.spots.length<8){const b=el('button','chip2 add','Save this place');b.type='button';b.id='keep';nav.append(b)}
  const c=el('button','chip2 add','Customize');c.type='button';c.id='editChip';nav.append(c)}

// The Customize list: every card with a switch and up and down buttons, then the saved places with a name box and a remove button.
function drawEdit(focus){
  const box=$('editCards');box.textContent='';
  S.cards.forEach((id,i)=>{const row=el('div','erow'),name=el('span','grow',CARDS.find(c=>c[0]===id)[1]),sw=el('button','sw'),up=el('button','round sm'),dn=el('button','round sm');
    if(on(id)&&has[id]===false&&S.spot)name.append(el('small','',id==='links'?'Shows for places in Maine':'Nothing for this place'));
    for(const[b,k,label,ic,off]of[[up,'up','Move '+name.firstChild.textContent+' up','chevron-up',i===0],[dn,'dn','Move '+name.firstChild.textContent+' down','chevron-down',i===S.cards.length-1]]){b.type='button';b.dataset.k=k+id;b.setAttribute('aria-label',label);b.innerHTML=icon(ic);b.disabled=off;
      b.onclick=()=>{const j=k==='up'?i-1:i+1;S.cards.splice(j,0,S.cards.splice(i,1)[0]);save();render();drawEdit((j===0&&k==='up'||j===S.cards.length-1&&k==='dn'?(k==='up'?'dn':'up'):k)+id)}}
    sw.type='button';sw.dataset.k='sw'+id;sw.setAttribute('role','switch');sw.setAttribute('aria-checked',on(id));sw.setAttribute('aria-label',name.firstChild.textContent);sw.textContent=on(id)?'On':'Off';
    sw.onclick=()=>{S.off=on(id)?[...S.off,id]:S.off.filter(x=>x!==id);save();render();drawEdit('sw'+id);if(on(id)&&S.spot&&['now','wet','wind','sea','tide'].includes(id))refresh(id)};
    row.append(name,up,dn,sw);box.append(row)});
  const pb=$('editPlaces');pb.textContent='';$('editPlacesHead').hidden=$('editPlacesTip').hidden=!S.spots.length;
  S.spots.forEach((p,i)=>{const row=el('div','erow'),inp=el('input'),rm=el('button','round sm');
    inp.value=p.name;inp.maxLength=40;inp.setAttribute('aria-label','Name of saved place '+(i+1));inp.onchange=()=>{p.name=inp.value.trim()||p.name;inp.value=p.name;save();render()};
    rm.type='button';rm.innerHTML=icon('x');rm.setAttribute('aria-label','Remove '+p.name);rm.dataset.k='rm'+i;
    rm.onclick=()=>{if(rm.classList.contains('sure')){S.spots.splice(i,1);save();render();drawEdit(S.spots.length?'rm'+Math.min(i,S.spots.length-1):'editDone');return}
      rm.classList.add('sure');rm.textContent='Remove?';rm.setAttribute('aria-label','Tap again to remove '+p.name);setTimeout(()=>{if(!rm.isConnected)return;rm.classList.remove('sure');rm.innerHTML=icon('x');rm.setAttribute('aria-label','Remove '+p.name)},5000)};
    row.append(inp,rm);pb.append(row)});
  if(focus){const f=$('edit').querySelector(`[data-k="${focus}"]`)||$(focus);if(f)f.focus()}}

// Words on a print sit in its open sky. When they do not fit there, even a size down, or the screen is very narrow,
// the print gives them a plain panel of their own so nothing is ever written over the picture.
function fit(){for(const a of document.querySelectorAll('.art')){const s=a.firstElementChild,over=()=>s.scrollHeight>s.clientHeight+1||s.scrollWidth>s.clientWidth+1;
  a.classList.remove('tight','split');if(!a.offsetParent)continue;
  if(innerWidth<360||over()&&(a.classList.add('tight'),over())){a.classList.remove('tight');a.classList.add('split')}}}
addEventListener('resize',fit);if(document.fonts)document.fonts.addEventListener('loadingdone',fit);
for(const[id,ic]of[['radar','radar'],['hours','clock'],['wet','cloud-snow'],['wind','wind'],['days','calendar-days'],['tide','waves'],['links','signpost']])boxOf(id).querySelector('h2').insertAdjacentHTML('afterbegin',icon(ic));

function render(){
  const spot=S.spot,key=spot&&keyOf(spot),pl=here(),wx=S.wx&&S.wx.key===key?S.wx:null,now=Date.now();
  $('welcome').hidden=!!spot;$('refresh').hidden=!spot;
  // Cards sit on the page in the saved order. The radar stays up until a spot is picked, because the map is one way to pick it.
  const stack=$('cards');S.cards.forEach((id,i)=>{const e=boxOf(id);if(stack.children[i]!==e)stack.insertBefore(e,stack.children[i]||null)});
  const radarOn=on('radar')||!spot;has.radar=true;if($('radarBox').hidden===radarOn){$('radarBox').hidden=!radarOn;if(radarOn){map.invalidateSize();radarRefresh()}}
  drawPlaces(pl);
  $('place').textContent=pl?pl.name:'Mainely Weather';$('place').className=pl?'':'sr';$('radarHead').hidden=!spot;
  // The forecast is as old as its older half.
  const at=!wx?0:wx.water?Math.max(on('sea')&&wx.sea?wx.sea.textAt:0,wx.gridAt):Math.min(wx.hoursAt||wx.partsAt,wx.partsAt||wx.hoursAt),upd=at?'Updated '+when(at):busy?'Getting the forecast':'';
  if($('updated').textContent!==upd)$('updated').textContent=upd;
  say();
  const hrs=wx?wx.hours.filter(h=>Date.parse(h.end)>now):[],cur=hrs[0],obs=wx&&wx.obs&&freshAt(wx.obs.t)?wx.obs:null;
  // Right now: a measurement from the nearest station when there is a fresh one, else this hour's forecast.
  if(show('now',obs||cur)){
    const temp=obs?obs.temp:cur.temp,sky=obs&&obs.text?obs.text:cur?cur.short:'',dl=$('facts');
    $('temp').textContent=num(temp)?deg(temp):'';$('nowIcon').innerHTML=icon(iconFor(sky,cur?cur.day:true));$('sky').textContent=sky;
    dl.textContent='';
    if(obs){
      if(num(obs.feels)&&Math.round(obs.feels)!==Math.round(obs.temp))fact(dl,'Feels like',deg(obs.feels),'thermometer');
      if(num(obs.mph))fact(dl,'Wind',spd(obs.mph)<1?'Calm':`${obs.dir} ${spd(obs.mph)} ${unit()}${num(obs.gust)?`, gusts ${spd(obs.gust)}`:''}`.trim(),'wind');
      if(num(obs.hum))fact(dl,'Humidity',Math.round(obs.hum)+'%','droplets');
      if(num(obs.dew))fact(dl,'Dew point',deg(obs.dew),'thermometer');
      // The barometer in inches and millibars. Under 1 millibar in three hours is called steady, over 3.5 fast.
      if(num(obs.mb)){const d=obs.trend,a=Math.abs(d);fact(dl,'Barometer',`${(obs.mb/33.8639).toFixed(2)} in, ${Math.round(obs.mb)} mb${num(d)?', '+(a<1?'steady':(d>0?'rising':'falling')+(a>3.5?' fast':'')):''}`,'gauge')}
      if(num(obs.vis))fact(dl,'Visibility',obs.vis>=9.5?'10 miles or more':obs.vis<1?`${obs.vis.toFixed(obs.vis<.25?2:1).replace(/^0/,'')} mile`:Math.round(obs.vis)+(Math.round(obs.vis)===1?' mile':' miles'),'eye')}
    else if(cur.wind)fact(dl,'Wind',cur.wind,'wind');
    if(cur&&cur.pop>0)fact(dl,'Rain or snow chance',cur.pop+'%','cloud-rain');
    $('nowSrc').textContent=obs?`Measured at ${obs.name||'the nearest station'}, ${when(obs.t)}`:Date.parse(cur.t)<=now?'Forecast for this hour':'Forecast for '+hourOf(cur.t)}

  // Warnings for the spot, then those for the waters shown on the "On the water" card, each once.
  const sea=wx&&on('sea')&&wx.sea,top=wx?[...wx.alerts,...(sea?sea.alerts.filter(a=>!wx.alerts.some(b=>b.id===a.id)).map(a=>({...a,where:sea.name})):[])]:[];alertList($('alerts'),top,open.alerts,now);
  brief(wx,hrs,now);

  show('hours',hrs.length);const hb=$('hours'),left=hb.scrollLeft;hb.textContent='';
  hrs.slice(0,12).forEach((h,i)=>{const label=i===0&&Date.parse(h.t)<=now?'Now':hourOf(h.t),c=el('div',label==='Now'?'hour cur':'hour');c.setAttribute('role','listitem');
    c.append(el('div','t',label));c.insertAdjacentHTML('beforeend',icon(iconFor(h.short,h.day)));
    c.append(el('div','d',num(h.temp)?deg(h.temp):''),el('div','p'+(h.pop>=30?' wet':''),h.pop>0?h.pop+'%':''));
    c.setAttribute('aria-label',`${label}, ${num(h.temp)?Math.round(h.temp)+' degrees':''}, ${h.short}${h.pop>0?', '+h.pop+' percent chance of rain or snow':''}`);
    hb.append(c)});hb.scrollLeft=left;

  const rows=wx?dayRows(wx.parts,now):[],db=$('days');
  show('days',rows.length);keep(db,open.days);db.textContent='';
  for(const r of rows){const d=el('details','day'),s=el('summary'),n=el('span','name',r.name),hl=el('span','hl'),m=el('div','more');
    d.dataset.k=r.k;d.open=open.days.has(r.k);
    n.append(el('span','short',r.short));
    if(num(r.hi))hl.append(deg(r.hi));if(num(r.lo))hl.append(el('span','',deg(r.lo)));
    hl.setAttribute('role','img');hl.setAttribute('aria-label',[num(r.hi)?'high '+Math.round(r.hi):'',num(r.lo)?'low '+Math.round(r.lo):''].filter(Boolean).join(', '));
    s.insertAdjacentHTML('beforeend',icon(r.icon));s.append(n,hl);
    for(const x of r.snow)s.append(el('span','chip',x[0].toUpperCase()+x.slice(1)));
    for(const p of r.parts){const x=el('p');x.append(el('b','',(p===r.parts[0]?r.name:p.name)+': '),p.detail||p.short);m.append(x)}
    d.append(s,m);db.append(d)}

  drawWind(wx,now);drawWet(wx,hrs,now);drawSea(wx,pl,now);drawTide(wx,now);drawSun(spot,now);drawLinks(pl);
  fit();
}

// ---------- the map and the radar loop ----------
const map=L.map('map',{zoomControl:false,attributionControl:false,minZoom:4,maxZoom:11,maxBounds:[[-20,-180],[75,180]],maxBoundsViscosity:.7});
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
  if($('radarBox').hidden)return;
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
setInterval(()=>{const ready=readyOf(R.set);if(!R.play||document.hidden||$('radarBox').hidden||ready.length<2)return;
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
$('refresh').onclick=()=>{refresh();if(!$('radarBox').hidden)radarRefresh()};
$('spot').onclick=()=>{const c=map.getCenter();locSeq++;$('locate').classList.remove('busy');msg('loc','');setSpot(c.lat,c.lng,false,true)};
// Saved places: tap one to go there, or save the spot on screen under the name the weather service gives it.
$('places').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='editChip'){$('editBtn').onclick();return}
  if(b.id==='keep'){const pl=here();if(pl&&S.spot){S.spots.push({lat:S.spot.lat,lon:S.spot.lon,name:pl.name});save();render();if(!$('edit').hidden)drawEdit()}return}
  const p=S.spots[+b.dataset.i];if(p){locSeq++;$('locate').classList.remove('busy');msg('loc','');setSpot(p.lat,p.lon,false,true)}};
$('uMph').onclick=$('uKt').onclick=e=>{S.kt=e.currentTarget.id==='uKt';save();render()};
// Step to the next marine forecast area near this spot, and remember the pick.
$('seaNext').onclick=()=>{const near=S.spot?watersNear(S.spot):[],at=near.findIndex(w=>S.wx&&S.wx.sea&&w.id===S.wx.sea.zone);if(near.length<2)return;S.sea=near[(at+1)%near.length].id;save();refresh('sea')};
$('editBtn').onclick=()=>{$('edit').hidden=false;$('editBtn').hidden=true;drawEdit('editHead');$('edit').scrollIntoView({block:'start'})};
$('editDone').onclick=()=>{$('edit').hidden=true;$('editBtn').hidden=false;$('editBtn').focus()};
$('play').onclick=()=>{R.play=!R.play;R.hold=0;playButton()};
$('scrub').oninput=e=>{R.play=false;playButton();R.i=+e.target.value;showFrame()};
// Catch up when the app comes back to the front, and every so often while it is open.
function tick(){if(document.hidden)return;
  if(S.spot&&Date.now()-tried>6e5)refresh();
  if(!$('radarBox').hidden&&Date.now()-R.at>12e4)radarRefresh();showFrame();
  render()}
document.addEventListener('visibilitychange',tick);addEventListener('online',()=>{tried=0;R.at=0;tick()});setInterval(tick,6e4);

try{render()}catch(e){S.wx=S.place=null;save();render()}
drawPin();if(!$('radarBox').hidden)radarRefresh();
if(S.spot){refresh();
  if(S.spot.mine&&navigator.permissions&&navigator.permissions.query)navigator.permissions.query({name:'geolocation'}).then(p=>{if(p.state==='granted')locate(true)}).catch(()=>{})}

$('install').hidden=navigator.standalone||matchMedia('(display-mode: standalone)').matches||!/iPhone|iPad|iPod/.test(navigator.userAgent);
// Keeps the app's files on the phone, and picks up a new version only if the screen has not been touched yet.
// Some places the page can be shown (a preview frame) do not allow this, and the app must still run there.
try{if('serviceWorker' in navigator){const had=navigator.serviceWorker.controller;let used=false;for(const k of['pointerdown','keydown'])addEventListener(k,()=>used=true,{once:true});
  navigator.serviceWorker.register('./sw.js');document.addEventListener('visibilitychange',()=>{if(!document.hidden)navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).catch(()=>{})});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!used)location.reload()})}}catch(e){}
