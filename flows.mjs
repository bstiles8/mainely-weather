// Walks the app at phone size and checks what a person would see. The weather service, radar and map are stood in for
// by made-up answers so the checks do not depend on today's weather. Run: node flows.mjs <url> [chromium|webkit]
import {createRequire} from 'module';import fs from 'fs';import vm from 'vm';
const pw=createRequire(process.env.PW_HOME||'/home/user/')('playwright'),url=process.argv[2],kind=process.argv[3]||'chromium',dir=process.env.SHOTS;
const out=[],errs=[],ok=(n,c)=>out.push((c?'PASS ':'FAIL ')+n);let shots=0;
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
const iso=ms=>new Date(ms).toISOString(),H=36e5,q=(v,u='wmoUnit:degC')=>({unitCode:u,value:v});
// The page clock is pinned to 10 AM in Maine on Wed Dec 30 2026 and then runs on, so the expected words and times are the same
// whatever the hour the checks are run. `off` starts a world that many ms later (a night visit).
const PIN=Date.parse('2026-12-30T15:00:00Z'),T0=Date.now(),vnow=()=>PIN+Date.now()-T0,KM=1.609344;
// Local Maine clock words, worked out here (not by the app) to say what the page should show.
const NY='America/New_York',F=o=>new Intl.DateTimeFormat('en-US',{...o,timeZone:NY}),sp=s=>String(s).replace(/[\u202f\u00a0]/g,' ');
const clk=t=>sp(F({hour:'numeric',minute:'2-digit'}).format(t)),hr=t=>sp(F({hour:'numeric'}).format(t)),dk=t=>F({year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const dclk=t=>sp(F({weekday:'short',hour:'numeric',minute:'2-digit'}).format(t)),whenH=(t,now)=>dk(t)===dk(now)?hr(t):sp(F({weekday:'short',hour:'numeric'}).format(t));
const nyOff=t=>{const p={};for(const x of F({hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(t))p[x.type]=+x.value;return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-Math.floor(t/1e3)*1e3};
// Mock wind (mph by hour from now): a peak at hour 5, gusts for the first 12 hours, NW then SSW. Snow, rain and ice in six-hour blocks (mm).
const MPH=i=>i===5?20:10+(i%3),GUST=i=>i===5?35:i<12?MPH(i)+6:null,DIR=i=>i<6?310:200;
const WET={snow:[25.4,50.8,12.7,0],rain:[2.54,5.08,1.27,0],ice:[0,.254,0,0]};
// Tides: a low at 11:30 AM (-0.04 ft, which must not show as "-0.0"), then a high or low every 6.2 hours.
const tideEv=a=>Array.from({length:18},(_,j)=>{const k=j-3;return{t:Math.floor((a+1.5*H+k*6.2*H)/6e4)*6e4,hi:k%2!==0,v:k%2?9+.1*k:k===0?-.04:k===2?-.3:.2*(k%3)}});
// Places the mock weather service knows. 43.7 is on the water (Casco Bay); Greenville is inland, Burlington outside Maine.
const PLACE=k=>k.startsWith('43.9')?{city:'Bath',g:'GYX/85,72',zone:'MEZ025',cwa:'GYX'}:k.startsWith('43.7')?{city:'Phippsburg',g:'GYX/90,60',zone:'ANZ153',cwa:'GYX',marine:true}:
  k==='45.46,-69.59'?{city:'Greenville',g:'CAR/50,60',zone:'MEZ010',cwa:'CAR'}:k==='44.48,-73.21'?{city:'Burlington',state:'VT',g:'BTV/80,50',zone:'VTZ006',cwa:'BTV'}:
  k.startsWith('44')&&k!=='45.5,-73.6'?{city:'Augusta',g:'GYX/76,96',zone:'MEZ024',cwa:'GYX'}:null;
// One made-up weather service. `net` switches say which parts are down; `seen` lists every address the page asked for.
function world(off=0){
  const net={points:true,hourly:true,forecast:true,alerts:true,obs:true,radar:true,pictures:true,grid:true,tide:true,sea:true,all:true,obsAge:0.5,press:0.5,slow:0,newer:0},seen=[],A=PIN+off,now0=()=>vnow()+off;
  const json=(r,b,s=200)=>r.fulfill({status:s,contentType:'application/geo+json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(b)});
  const vals=(f,from,n,dur='PT1H',step=H)=>({uom:'wmoUnit:km_h-1',values:Array.from({length:n},(_,i)=>({validTime:iso(from+i*step).replace(/\.\d+Z/,'+00:00')+'/'+dur,value:f(i)})).filter(x=>x.value!=null)});
  const handle=async r=>{const u=new URL(r.request().url()),p=u.pathname,now=now0(),h0=Math.floor(now/H)*H;seen.push(u.href);
    if(!net.all)return r.abort();
    if(net.slow)await new Promise(f=>setTimeout(f,net.slow));
    if(u.host==='basemap.nationalmap.gov')return r.fulfill({status:200,contentType:'image/png',body:PNG});
    if(u.host==='opengeo.ncep.noaa.gov'){
      if(!net.radar)return r.abort();
      if(/GetCapabilities/.test(u.search)){const t=[];const top=Math.floor(now/12e4)*12e4-12e4+net.newer*12e4;for(let i=59;i>=0;i--)t.push(iso(top-i*12e4).replace(/\.\d+Z/,'.000Z'));
        return r.fulfill({status:200,contentType:'text/xml',headers:{'access-control-allow-origin':'*'},body:`<WMS_Capabilities><Layer><Dimension name="time" default="x" units="ISO8601">${t.join(',')}</Dimension></Layer></WMS_Capabilities>`})}
      return net.pictures?r.fulfill({status:200,contentType:'image/png',body:PNG}):r.abort()}
    if(u.host==='api.tidesandcurrents.noaa.gov'){if(!net.tide)return r.abort();
      if(net.tide==='error'||p!=='/api/prod/datagetter')return json(r,{error:{message:'No Predictions data was found. Please make sure the Datum input is valid.'}});
      return json(r,{predictions:tideEv(A).map(e=>({t:iso(e.t).slice(0,16).replace('T',' '),v:e.v.toFixed(3),type:e.hi?'H':'L'}))})}
    if(u.host!=='api.weather.gov')return r.abort();
    if(p.startsWith('/points/')){if(!net.points)return json(r,{},500);
      const k=p.slice(8),pl=PLACE(k);if(!pl)return json(r,{title:'Data Unavailable For Requested Point'},404);const g=pl.g;
      return json(r,{properties:{type:pl.marine?'marine':'land',cwa:pl.cwa,timeZone:'America/New_York',forecast:`https://api.weather.gov/gridpoints/${g}/forecast`,forecastHourly:`https://api.weather.gov/gridpoints/${g}/forecast/hourly`,forecastGridData:`https://api.weather.gov/gridpoints/${g}`,
        forecastZone:`https://api.weather.gov/zones/forecast/${pl.zone}`,observationStations:`https://api.weather.gov/gridpoints/${g}/stations`,relativeLocation:{properties:{city:pl.city,state:pl.state||'ME'}}}})}
    // The detailed numbers: one value per hour for wind (km/h) and waves (m, seconds); amounts in six-hour blocks (mm).
    if(/^\/gridpoints\/[A-Z]{3}\/\d+,\d+$/.test(p)){if(!net.grid)return json(r,{},503);
      if(p==='/gridpoints/GYX/90,60')return json(r,{properties:{windSpeed:vals(i=>27.78,h0-2*H,62),windGust:vals(i=>37.04,h0-2*H,62),windDirection:{uom:'wmoUnit:degree_(angle)',...vals(i=>200,h0-2*H,62)},
        waveHeight:{...vals(i=>i===5?.1:1.2192,h0-2*H,62),uom:'wmoUnit:m'},wavePeriod:{...vals(i=>7,h0-2*H,62),uom:'nwsUnit:s'},snowfallAmount:{uom:'wmoUnit:mm',values:[]}}});
      const w0=Math.floor(now/(6*H))*6*H,amt=a=>({uom:'wmoUnit:mm',values:a.map((v,i)=>({validTime:iso(w0+i*6*H).replace(/\.\d+Z/,'+00:00')+(i===3?'/PT12H':'/PT6H'),value:v}))});
      return json(r,{properties:{windSpeed:vals(i=>i<2?null:MPH(i-2)*KM,h0-2*H,62),windGust:vals(i=>i<2||GUST(i-2)==null?null:GUST(i-2)*KM,h0-2*H,62),windDirection:{...vals(i=>i<2?null:DIR(i-2),h0-2*H,62),uom:'wmoUnit:degree_(angle)'},
        snowfallAmount:amt(WET.snow),quantitativePrecipitation:amt(WET.rain),iceAccumulation:amt(WET.ice)}})}
    if(p.includes('GYX/90,60/forecast'))return json(r,{title:'Marine Forecast Not Supported'},404);
    // The marine forecast wording for a stretch of water.
    if(p.startsWith('/zones/forecast/')){if(!net.sea)return json(r,{},503);const z=p.split('/')[3];
      return json(r,{properties:{updated:iso(now-2*H),periods:z==='ANZ153'?[{name:'Today',detailedForecast:'NW winds 10 to 15 kt. Seas 2 to 4 ft.'},{name:'Tonight',detailedForecast:'N winds 5 to 10 kt. Seas 1 to 3 ft.'}]:[{name:'Today',detailedForecast:'Plain words for '+z+'.'}]}})}
    if(p==='/zones')return json(r,{features:[{properties:{name:'Zone '+u.searchParams.get('id')}}]});
    if(p.endsWith('/forecast/hourly')){if(!net.hourly)return json(r,{},503);
      return json(r,{properties:{periods:Array.from({length:60},(_,i)=>({startTime:iso(h0+i*H),endTime:iso(h0+(i+1)*H),isDaytime:true,temperature:30+i,temperatureUnit:'F',probabilityOfPrecipitation:q(i===0?40:i===1?0:i<5?70:10,'wmoUnit:percent'),windSpeed:'10 mph',windDirection:'NW',shortForecast:i<5?'Light Snow':'Mostly Cloudy'}))}})}
    if(p.endsWith('/forecast')){if(!net.forecast)return json(r,{},503);
      // Half-days starting with the one under way in Maine, so it holds at any hour: Today, Tonight, ... or Tonight, Thursday, ...
      const loc=now+nyOff(now),lh=Math.floor(loc/H)%24,day0=Math.floor(loc/864e5)*864e5,dayFirst=lh>=6&&lh<18,base=(lh>=18?day0+18*H:dayFirst?day0+6*H:day0-6*H)-nyOff(now);
      const wd=t=>F({weekday:'long'}).format(t),list=Array.from({length:dayFirst?6:7},(_,i)=>{const isDay=dayFirst?i%2===0:i%2===1,s=base+i*12*H;return{i,isDay,s,name:i===0?(dayFirst?'Today':'Tonight'):i===1&&dayFirst?'Tonight':wd(s+H)+(isDay?'':' Night')}});
      return json(r,{properties:{periods:list.map(({i,isDay,s,name:n})=>({name:n,startTime:iso(s),endTime:iso(s+12*H),isDaytime:isDay,temperature:isDay?34+i:20-i,temperatureUnit:'F',probabilityOfPrecipitation:q(i<2?80:null,'wmoUnit:percent'),windSpeed:'5 to 10 mph',windDirection:'N',shortForecast:i<2?'Heavy Snow':i<4?'Mostly Sunny':'Rain Showers',
        detailedForecast:dayFirst&&i===0?'Snow, mainly after 1pm. High near 34. New snow accumulation of 2 to 4 inches possible.':dayFirst&&i===1?'Snow. Low around 19. New snow accumulation of 5 to 9 inches possible.':dayFirst&&i===2?'Mostly sunny, with a high near 36. Little or no snow accumulation expected.':'Plain words for '+n+'.'}))}})}
    if(p==='/alerts/active'){if(!net.alerts)return json(r,{},500);const z=u.searchParams.get('zone');
      const storm={properties:{id:'a-storm',event:'Winter Storm Warning',severity:'Severe',headline:'Winter Storm Warning until tomorrow',description:'Heavy snow expected.\nTotal snow accumulations of 8 to 12 inches.',instruction:'Travel only in an emergency.',ends:iso(A+20*H),expires:iso(now+6*H)}};
      if(z==='ANZ153')return json(r,{features:[storm,{properties:{id:'a-sca',event:'Small Craft Advisory',severity:'Minor',headline:'Small Craft Advisory until 6 PM',description:'Seas 4 to 6 ft.',ends:iso(A+8*H),expires:iso(now+8*H)}}]});
      if(z)return json(r,{features:z==='ANZ152'?[{properties:{id:'a-gale',event:'Gale Warning',severity:'Moderate',headline:'Gale Warning',description:'Gusts to 40 kt.',ends:iso(A+9*H),expires:iso(now+9*H)}}]:[]});
      return json(r,{features:[
        {properties:{id:'a-minor',event:'Special Weather Statement',severity:'Minor',headline:'Slick roads this evening',description:'Roads may be slick.',instruction:null,ends:null,expires:iso(now+3*H)}},
        {properties:{id:'a-old',event:'Wind Advisory',severity:'Moderate',headline:'Over',description:'Old.',ends:iso(now-H),expires:iso(now-H)}},storm]})}
    if(p.endsWith('/stations'))return net.obs?json(r,{features:[{properties:{stationIdentifier:'KIWI',name:'Wiscasset Airport'}},{properties:{stationIdentifier:'KBXM',name:'BRUNSWICK        ME  USTG'}},{properties:{stationIdentifier:'KLEW',name:'Auburn-Lewiston'}}]}):json(r,{},500);
    if(p.includes('/observations/latest')){if(!net.obs)return json(r,{},500);
      // The nearest station has no temperature right now; the second one does.
      const first=p.includes('KIWI');
      return json(r,{properties:{timestamp:iso(now-net.obsAge*H),textDescription:'Light Snow',temperature:q(first?null:-2),windChill:q(first?null:-7),heatIndex:q(null),windSpeed:q(16.0934,'wmoUnit:km_h-1'),windGust:q(null,'wmoUnit:km_h-1'),windDirection:q(310,'wmoUnit:degree_(angle)'),relativeHumidity:q(69.4,'wmoUnit:percent'),
        dewpoint:q(-6),barometricPressure:q(101320,'wmoUnit:Pa'),seaLevelPressure:q(101500,'wmoUnit:Pa'),visibility:q(16093,'wmoUnit:m')}})}
    // Readings over the last few hours, for the barometer trend: it moved `press` millibars over the 2.8 hours shown.
    if(p.endsWith('/observations')){if(!net.obs)return json(r,{},500);
      return json(r,{features:[3,1.5,.2].map(h=>({properties:{timestamp:iso(now-h*H),barometricPressure:q(101320-(h>1?net.press*100*(h===3?1:.5):0),'wmoUnit:Pa'),seaLevelPressure:q(null,'wmoUnit:Pa')}}))})}
    return json(r,{},404)};
  return{net,seen,handle,now:now0}}
const B=await pw[kind].launch(kind==='chromium'?{channel:'chromium',headless:true}:{headless:true});
vm.runInThisContext(fs.readFileSync(new URL('./src/sun.js',import.meta.url),'utf8'));
try{
const BATH={latitude:43.9106,longitude:-69.8206};
const fresh=async(o={})=>{const{off=0,...opt}=o,W=world(off),C=await B.newContext({viewport:{width:375,height:740},timezoneId:'America/New_York',locale:'en-US',serviceWorkers:'block',...opt});
  await C.clock.install({time:W.now()});await C.route(u=>!u.href.startsWith(new URL(url).origin),W.handle);return{C,W}};
const tab=async(C,to=url)=>{const p=await C.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&!/Failed to load resource|net::ERR|due to access control|Could not connect|cancelled|Load failed/i.test(m.text())&&errs.push(m.text()));await p.goto(to);return p};
const t=async(p,id)=>sp(await p.locator('#'+id).innerText()),snap=async p=>{if(dir)fs.writeFileSync(`${dir}/${kind}-${String(++shots).padStart(2,'0')}.png`,await p.screenshot({fullPage:true}))};
const flat=s=>sp(s).replace(/\s+/g,' ').trim(),texts=async(p,sel)=>(await p.locator(sel).allInnerTexts()).map(flat),vis=(p,id)=>p.locator('#'+id).isVisible(),pnow=p=>p.evaluate(()=>Date.now());
const over=async(p,n)=>ok('no sideways scroll '+n,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
// Words on a print stay in its open sky: inside the box at the upper left, or on a plain panel of their own above the picture.
const prints=p=>p.evaluate(()=>{fit();return[...document.querySelectorAll('.art')].filter(a=>a.offsetParent).map(a=>{const s=a.firstElementChild,A=a.getBoundingClientRect(),B=s.getBoundingClientRect(),split=a.classList.contains('split');
  const fits=s.scrollWidth<=s.clientWidth+1&&s.scrollHeight<=s.clientHeight+1&&(split?B.bottom<=A.bottom-A.width/2+1:B.right<=A.left+A.width*.45&&B.bottom<=A.top+A.height*(a.classList.contains('woods')?.64:.58));
  return a.classList[1]+(split?' split':'')+(fits?'':' OVER')}).join(', ')});
const loaded=p=>p.waitForFunction(()=>!document.getElementById('nowBox').hidden&&!document.getElementById('refresh').classList.contains('busy'));
const again=async p=>{await p.click('#refresh');await p.waitForFunction(()=>!document.getElementById('refresh').classList.contains('busy'))};
const radar=p=>p.waitForFunction(()=>R.set.length&&R.set.every(f=>f.done)&&!R.next);
const drag=async(p,dx,dy)=>{await p.locator('#map').scrollIntoViewIfNeeded();const b=await p.locator('#map').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await p.mouse.move(x,y);await p.mouse.down();for(let i=1;i<=8;i++)await p.mouse.move(x+dx*i/8,y+dy*i/8);await p.waitForTimeout(150);await p.mouse.up();await p.waitForTimeout(900)};
const fact=async(p,k)=>{for(const d of await texts(p,'#facts > div'))if(d.startsWith(k+' '))return d.slice(k.length+1);return null};
const ALL=['now','radar','hours','wet','wind','days','sea','tide','sun','links'];
const go=async(p,lat,lon,name)=>{await p.evaluate(([a,b])=>setSpot(a,b,false,true),[lat,lon]);await p.waitForFunction(n=>document.getElementById('place').textContent==n,name);await loaded(p)};
const sunMin=s=>{const m=/^(\d+):(\d\d) ([AP])M$/.exec(s);return m?(+m[1]%12+(m[3]=='P'?12:0))*60+ +m[2]:NaN},sunRow=async(p,k)=>{for(const d of await texts(p,'#sunRows > div'))if(d.startsWith(k+' '))return d.slice(k.length+1);return''};

// First open, location allowed
let {C,W}=await fresh({geolocation:BATH,permissions:['geolocation']}),P=await tab(C);
ok('first open asks before using the location',await P.locator('#welcome').isVisible()&&await P.locator('#start').isVisible()&&await P.locator('#nowBox').isHidden()&&await P.locator('#refresh').isHidden());
ok('named Mainely Weather',await P.title()=='Mainely Weather'&&await t(P,'place')=='Mainely Weather');
ok('nothing is asked of the weather service or the tide service before the tap',!W.seen.some(u=>/api\.weather\.gov|tidesandcurrents/.test(u)));
await radar(P);ok('radar draws before any location is given',await P.evaluate(()=>R.set.length==8&&R.set.every(f=>f.ready)));
await over(P,'on the first screen');await snap(P);
await P.click('#start');await loaded(P);
ok('shows the town the weather service names',await t(P,'place')=='Bath, ME'&&await P.locator('#welcome').isHidden());
ok('says when it was updated',/^Updated \d{1,2}:\d\d [AP]M$/.test(await t(P,'updated')));
ok('temperature comes from the nearest station that has one, in Fahrenheit',await t(P,'temp')=='28°'&&await t(P,'sky')=='Light Snow');
ok('says where and when it was measured',/^Measured at Brunswick ME, \d{1,2}:\d\d [AP]M$/.test(await t(P,'nowSrc')));
const facts=flat(await t(P,'facts'));
ok('feels like, wind in mph, humidity, dew point, barometer, visibility and chance shown: '+facts,facts=='Feels like 19° Wind NW 10 mph Humidity 69% Dew point 21° Barometer 29.92 in, 1013 mb, steady Visibility 10 miles or more Rain or snow chance 40%');
ok('the weather service gets the spot rounded to two decimals',W.seen.some(u=>u.endsWith('/points/43.91,-69.82'))&&W.seen.some(u=>u.endsWith('point=43.91,-69.82'))&&!W.seen.some(u=>/43\.910|69\.820/.test(u)));
ok('only the weather service, NOAA (radar and tides) and USGS are contacted',W.seen.every(u=>/^https:\/\/(api\.weather\.gov|opengeo\.ncep\.noaa\.gov|basemap\.nationalmap\.gov|api\.tidesandcurrents\.noaa\.gov)\//.test(u)));
{const td=W.seen.filter(u=>u.includes('tidesandcurrents'));ok('the tide service gets only the station number, not the spot',td.length>0&&td.every(u=>new URL(u).searchParams.get('station')=='8417227'&&!/43\.9|69\.8|lat|lon/.test(u)))}
const hrs=await P.locator('.hour').allInnerTexts();
{const h=await texts(P,'#hours .hour');ok('12 hours, starting with Now',h.length==12&&h[0]=='Now 30° 40%'&&/^\d{1,2} [AP]M 31°$/.test(h[1]))}
const days=await texts(P,'.day summary');
ok('three days with highs and lows: '+days.join(' / '),days.length==3&&days[0].startsWith('Today Heavy Snow 34°19°')&&days[1]=='Thursday Mostly Sunny 36°17°'&&days[2]=='Friday Rain Showers 38°15°');
ok('snow amounts from the forecast sit on the day, the night marked',days[0].endsWith('Snow 2 to 4 in possible Night: snow 5 to 9 in possible')&&!/snow/i.test(days[1]));
await P.locator('.day summary').first().click();
ok('a day opens to the full wording',(await P.locator('.day .more').first().innerText()).includes('Tonight: Snow. Low around 19.'));
const al=await texts(P,'#alerts .alert summary');
ok('warnings shown worst first, ended ones left out, the nearby waters\' own one added once and named: '+al.join(' / '),al.length==3&&/^Winter Storm Warning until \w{3} \d{1,2}:\d\d [AP]M$/.test(al[0])&&al[1]=='Special Weather Statement'&&/^Small Craft Advisory Casco Bay, until \d{1,2}:\d\d [AP]M$/.test(al[2]));
ok('a serious warning is marked',await P.locator('#alerts .alert').first().evaluate(e=>e.classList.contains('bad'))&&!(await P.locator('#alerts .alert').nth(1).evaluate(e=>e.classList.contains('bad'))));
await P.locator('#alerts .alert summary').first().click();
ok('a warning opens to what it says and what to do',(await P.locator('#alerts .alert .body').first().innerText()).includes('Total snow accumulations of 8 to 12 inches.')&&(await P.locator('#alerts .alert .body').first().innerText()).includes('Travel only in an emergency.'));
await P.evaluate(()=>render());
ok('open rows stay open when the page redraws',await P.locator('#alerts .alert').first().evaluate(e=>e.open)&&await P.locator('.day').first().evaluate(e=>e.open));
ok('the map is on the spot with a marker',await P.evaluate(()=>map.getZoom()==8&&Math.abs(map.getCenter().lat-43.9106)<.01&&document.querySelectorAll('.me').length==1));
ok('no spot button until the map is dragged away',await P.locator('#spot').isHidden()&&await P.locator('#cross').isHidden());
ok('every card is up for Bath, in the usual order',await P.evaluate(a=>[...document.getElementById('cards').children].map(e=>e.id).join()==a.map(i=>i+'Box').join()&&a.every(i=>!document.getElementById(i+'Box').hidden),ALL));

// The new cards, with the words worked out from the mock numbers
{const now=await pnow(P),h0=Math.floor(now/H)*H;
const wn=await t(P,'windNow'),want=`This hour: NW 10 mph, gusts 16. Strongest gusts: 35 mph around ${hr(h0+5*H)}.`;
ok('wind: this hour and the strongest gust: '+wn,wn==want);
const wc=await texts(P,'#windHours .hour');
ok('wind: 24 hours hour by hour, arrow, speed, direction and gusts: '+wc[0]+' / '+wc[13],wc.length==24&&wc[0]=='Now 10 NW gust 16'&&wc[13]==hr(h0+13*H)+' 11 SSW'&&await P.locator('#windHours .hour').first().locator('svg').count()==1);
ok('wind: the Wind card says where the numbers are from',await t(P,'windSrc')=='Forecast for this spot from the National Weather Service.');
await P.click('#uKt');
ok('wind in knots: '+await t(P,'windNow'),await t(P,'windNow')==`This hour: NW 9 kt, gusts 14. Strongest gusts: 30 kt around ${hr(h0+5*H)}.`&&(await texts(P,'#windHours .hour'))[0]=='Now 9 NW gust 14'&&await P.locator('#uKt').getAttribute('aria-pressed')=='true');
ok('the station reading follows the pick too',await fact(P,'Wind')=='NW 9 kt');
await P.close();P=await tab(C);await loaded(P);
ok('knots are kept after the app is opened again',await P.locator('#uKt').getAttribute('aria-pressed')=='true'&&(await t(P,'windNow')).startsWith('This hour: NW 9 kt'));
await P.click('#uMph');ok('and mph comes back with one tap',(await t(P,'windNow')).startsWith('This hour: NW 10 mph'));
const w0=Math.floor(now/(6*H))*6*H,ww=await t(P,'wetWhen');
ok('snow and rain: when it is likely and the totals in inches: '+ww,ww==`Snow is likely from ${hr(h0+2*H)} until about ${hr(h0+5*H)}. Expected from ${whenH(w0,now)} through ${whenH(w0+30*H,now)}: 3.5 in of snow, 0.01 in of ice, 0.35 in of water in all (rain plus melted snow and ice).`);
const wr=await texts(P,'#wetRows .row'),wwant=[`${whenH(w0,now)} to ${hr(w0+6*H)} Snow 1.0 in`,`${whenH(w0+6*H,now)} to ${hr(w0+12*H)} Snow 2.0 in, Ice 0.01 in`,`${whenH(w0+12*H,now)} to ${hr(w0+18*H)} Snow 0.5 in`];
ok('snow and rain: six-hour rows, millimeters turned into inches: '+wr.join(' / '),wr.join('|')==wwant.join('|'));
ok('the sea card on land is for the nearest waters',await t(P,'seaName')=='Casco Bay'&&await vis(P,'seaBox'));
ok('the sea card shows the marine wording',flat(await t(P,'seaText'))=='Today: NW winds 10 to 15 kt. Seas 2 to 4 ft. Tonight: N winds 5 to 10 kt. Seas 1 to 3 ft.');
ok('a line under the sky says the strong gusts and when snow is likely: '+await t(P,'brief'),await t(P,'brief')==`Gusts to 35 mph around ${hr(h0+5*H)}. Snow is likely from ${hr(h0+2*H)} until about ${hr(h0+5*H)}.`);
ok('on land there are no hour-by-hour seas, and the tip and "Switch to other nearby waters" show',await P.locator('#seaHours').isHidden()&&await P.locator('#seaNow').isHidden()&&await t(P,'seaNext')=='Switch to other nearby waters'&&await vis(P,'seaTip'));
ok('the prints hold their words in the sky, and on land the boat print has only its name: '+await prints(P),await prints(P)=='rockland, downeast, woods'&&await P.locator('#seaArt').isHidden()&&flat(await t(P,'seaBox')).toLowerCase().startsWith('on the water casco bay'));
ok('the sea card says who wrote it and when: '+await t(P,'seaSrc'),await t(P,'seaSrc')==`National Weather Service marine forecast, issued ${clk(Math.floor((now-2*H)/6e4)*6e4)}. Not for navigation.`);
const ev=tideEv(PIN).filter(e=>e.t>now).slice(0,6),ft=v=>(Math.round(v*10)/10||0).toFixed(1)+' ft';
ok('tides: next tide in a sentence: '+await t(P,'tideNow'),await t(P,'tideNow')==`Falling. Low tide at ${clk(ev[0].t)}, 0.0 ft.`);
const tr=await texts(P,'#tideRows .row'),twant=ev.map(e=>`${e.hi?'High':'Low'} ${dk(e.t)==dk(now)?clk(e.t):dclk(e.t)} ${ft(e.v)}`);
ok('tides: six rows in Maine time: '+tr.join(' / '),tr.join('|')==twant.join('|'));
ok('tides: a level just under zero is never shown as -0.0, one below it keeps its sign',!tr.some(r=>r.includes('-0.0'))&&tr[0].endsWith(' 0.0 ft')&&tr[2].endsWith(' -0.3 ft'));
ok('tides: station name and distance',(await t(P,'tideSrc')).startsWith('NOAA predictions for Bath, ME, about 1 mile away.'));
const s=sunTimes(43.9106,-69.8206,now,-300),diff=async(k,v)=>Math.abs(sunMin(await sunRow(P,k))-sunMin(clk(v))),
  usno={'First light':'6:41 AM',Sunrise:'7:13 AM',Sunset:'4:10 PM','Last light':'4:43 PM'};// USNO, Bath, 2026-12-30, fetched 2026-12-30
let worst=0;for(const[k,v]of[['First light',s.dawn],['Sunrise',s.rise],['Sunset',s.set],['Last light',s.dusk]])worst=Math.max(worst,await diff(k,v),Math.abs(sunMin(await sunRow(P,k))-sunMin(usno[k])));
ok(`sun: today's times match the sun math and the Naval Observatory within 1 minute (worst ${worst})`,await t(P,'sunDay')=='Today'&&worst<=1);
{const m=moonPhase(now),pc=Math.round(m.lit*100);// USNO: 51% lit at noon 2026-12-30, last quarter 13:59 UT that day
ok('sun: daylight length and the moon are there: '+await sunRow(P,'Daylight')+' / '+await sunRow(P,'Moon'),/^8 hr 5[67] min$/.test(await sunRow(P,'Daylight'))&&await sunRow(P,'Moon')==`Last quarter, ${pc}% lit`&&Math.abs(pc-51)<=2)}
{const lab=await t(P,'sunLab'),head=await P.locator('#sunHead').textContent();
ok(`the moose print shows what comes next: ${flat(await t(P,'sunBig'))} ${lab}`,/^(First|Last) light( tomorrow)?$/.test(lab)&&flat(await t(P,'sunBig'))==await sunRow(P,lab.replace(' tomorrow',''))&&/^8 hr 5[67] min of daylight$/.test(await t(P,'sunLen'))&&head=='Sun and moon')}
await P.evaluate(()=>{document.getElementById('sky').textContent='Thunderstorms and Heavy Rain and Fog/Mist';document.getElementById('temp').textContent='-12°'});
ok('a long sky reading moves to its own panel instead of covering the lighthouse: '+await prints(P),(await prints(P)).startsWith('rockland split,'));await P.evaluate(()=>render());
const ln=await P.locator('#links a.link').evaluateAll(a=>a.map(x=>[x.href,x.target,x.rel]));
ok('Maine links are shown in Maine, Gray office for Bath, opened outside the app',await vis(P,'linksBox')&&ln.length==9&&ln.some(l=>l[0]=='https://www.weather.gov/gyx/winter')&&!ln.some(l=>l[0].includes('/car/'))&&ln.every(l=>l[1]=='_blank'&&/noopener/.test(l[2])));
// Barometer wording from the readings over the last three hours
for(const[d,w]of[[2,'rising'],[-2,'falling'],[-4,'falling fast'],[4,'rising fast'],[.5,'steady']]){W.net.press=d;await again(P);
  ok(`barometer moved ${d} mb in about 3 hours: ${await fact(P,'Barometer')}`,await fact(P,'Barometer')=='29.92 in, 1013 mb, '+w)}
// Tide predictions do not change, so they are not asked for again on every refresh
{const n=W.seen.filter(u=>u.includes('tidesandcurrents')).length;await again(P);ok('tides fetched a moment ago are reused on refresh',W.seen.filter(u=>u.includes('tidesandcurrents')).length==n)}
// Each part down on its own keeps the last numbers and says so
W.net.grid=W.net.sea=false;W.net.tide='error';await P.evaluate(()=>{S.wx.tideAt=Date.now()-7*36e5});await again(P);
{const late=/ Could not get the latest\. These came in \d{1,2}:\d\d [AP]M\.$/,ss=await t(P,'seaSrc');
ok('wind and snow that could not update keep the last numbers and say when they came in',late.test(await t(P,'windSrc'))&&late.test(await t(P,'wetSrc'))&&(await t(P,'windNow')).startsWith('This hour: NW 10 mph'));
ok('the marine wording that could not update is kept and says when it came in: '+ss,/Could not get the latest forecast wording\. This came in \d{1,2}:\d\d [AP]M\.$/.test(ss)&&flat(await t(P,'seaText')).startsWith('Today: NW winds'));
ok('a tide answer that is an error keeps the last tides and says how old they are: '+await t(P,'tideSrc'),W.seen.filter(u=>u.includes('tidesandcurrents')).length>1&&(await texts(P,'#tideRows .row')).join('|')==twant.join('|')&&late.test(await t(P,'tideSrc')))}
W.net.grid=W.net.sea=W.net.tide=true;await again(P);
ok('and the notes go once they update',!(await t(P,'windSrc')).includes('Could not')&&!(await t(P,'tideSrc')).includes('Could not')&&!(await t(P,'seaSrc')).includes('Could not'))}
await over(P,'with the forecast at 375');await snap(P);

// Radar loop
await radar(P);
ok('eight radar pictures about an hour back',await P.evaluate(()=>R.set.length==8&&R.set.every(f=>f.ready)&&(Date.parse(R.set[7].t)-Date.parse(R.set[0].t))/6e4>=48&&(Date.parse(R.set[7].t)-Date.parse(R.set[0].t))/6e4<=56));
const maps=W.seen.filter(u=>u.includes('GetMap')),m0=new URL(maps[maps.length-1]).searchParams,bb=m0.get('bbox').split(',').map(Number);
ok('each picture is asked for by place, size and time',m0.get('layers')=='conus_bref_qcd'&&m0.get('crs')=='EPSG:3857'&&+m0.get('width')>300&&+m0.get('width')<=1200&&+m0.get('height')>300&&bb.length==4&&bb[0]<bb[2]&&bb[1]<bb[3]&&!isNaN(Date.parse(m0.get('time'))));
ok('the picture has the same shape as the ground it covers',Math.abs((bb[2]-bb[0])/(bb[3]-bb[1])-m0.get('width')/m0.get('height'))<.01);
ok('one picture shows at a time',await P.evaluate(()=>[...document.querySelectorAll('img.radar')].filter(i=>+i.style.opacity>0).length==1&&document.querySelectorAll('img.radar').length==8));
const f1=await t(P,'frameTime');await P.waitForFunction(a=>document.getElementById('frameTime').textContent!=a,f1);
ok('the loop plays on its own',true);
await P.click('#play');const f2=await t(P,'frameTime');await P.waitForTimeout(1500);
ok('pause holds the picture',await t(P,'frameTime')==f2&&await P.locator('#play').getAttribute('aria-label')=='Play the radar loop');
await P.locator('#scrub').fill('0');
ok('the slider picks a time and shows its age',await P.evaluate(()=>R.i==0&&!R.play)&&/^(49|5\d|6[0-2]) min ago$/.test(await t(P,'frameAge'))&&/^\d{1,2}:\d\d [AP]M$/.test(await t(P,'frameTime')));
await P.locator('#scrub').fill('7');ok('the newest picture is a few minutes old',/^[1-4] min ago$/.test(await t(P,'frameAge'))&&await t(P,'radarNote')=='');
let n=W.seen.filter(u=>u.includes('GetMap')).length;await drag(P,30,20);
ok('a small drag downloads nothing new',W.seen.filter(u=>u.includes('GetMap')).length==n);
// NOAA adds a picture every couple of minutes. The older ones stay on a fixed clock, so only the new one is downloaded.
W.net.newer=1;n=W.seen.filter(u=>u.includes('GetMap')).length;const was=await P.evaluate(()=>R.times.join());
await P.evaluate(()=>radarRefresh());await P.waitForFunction(w=>R.times.join()!==w&&!R.next&&R.set.every(f=>f.done),was);
{const got=W.seen.filter(u=>u.includes('GetMap')).length-n,kept=await P.evaluate(w=>R.times.filter(t=>w.split(',').includes(t)).length,was);
ok('a newer radar picture downloads one or two pictures, not all eight: '+got+' new, '+kept+' kept',got>=1&&got<=2&&kept>=6&&await P.evaluate(()=>R.set.length==8&&R.set.every(f=>f.ready)))}
W.net.newer=0;n=W.seen.filter(u=>u.includes('GetMap')).length;
await P.click('.leaflet-control-zoom-in');await P.waitForTimeout(1200);await radar(P);
ok('zooming in gets pictures for the new view and drops the old ones',W.seen.filter(u=>u.includes('GetMap')).length==n+8&&await P.evaluate(()=>document.querySelectorAll('img.radar').length==8&&R.i==7));

// Dragging away and picking another spot
await drag(P,-150,150);await drag(P,-150,150);await radar(P);
ok('dragging away offers the weather for the middle of the map',await P.locator('#spot').isVisible()&&await P.locator('#cross').isVisible());
await snap(P);await P.click('#spot');await P.waitForFunction(()=>document.getElementById('place').textContent=='Augusta, ME');await loaded(P);
ok('picking the spot moves the forecast and the marker there',await P.locator('#spot').isHidden()&&await P.evaluate(()=>S.spot.mine===false&&S.spot.lat>44&&document.querySelectorAll('.me').length==1));
await P.click('#locate');await P.waitForFunction(()=>document.getElementById('place').textContent=='Bath, ME');await loaded(P);
await P.waitForFunction(()=>Math.abs(map.getCenter().lat-43.9106)<.01).catch(()=>{});
ok('the location button comes back to where you are',await P.evaluate(()=>S.spot.mine===true&&Math.abs(map.getCenter().lat-43.9106)<.01));

// Opened again, then with no signal
await P.close();P=await tab(C);await loaded(P);
ok('opened again it goes straight to the saved spot',await t(P,'place')=='Bath, ME'&&await P.locator('#welcome').isHidden()&&await t(P,'temp')=='28°');
await P.close();W.net.all=false;P=await tab(C);await P.waitForFunction(()=>document.getElementById('say').textContent!=''&&!busy);
ok('with no signal it shows the last forecast and says so: '+await t(P,'say'),await t(P,'place')=='Bath, ME'&&await t(P,'temp')=='28°'&&(await P.locator('#hours .hour').count())==12&&(await P.locator('#alerts .alert').count())==3&&/^Could not get the latest forecast\. Showing the one from \d{1,2}:\d\d [AP]M\. Warnings could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\. Warnings for the waters could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\.$/.test(await t(P,'say'))&&/^Updated /.test(await t(P,'updated')));
{const up=[];for(const id of ALL)if(!await vis(P,id+'Box'))up.push(id);
ok('with no signal every card still shows its last numbers'+(up.length?', missing: '+up.join(' '):''),!up.length&&(await P.locator('#tideRows .row').count())==6&&(await P.locator('#windHours .hour').count())==24&&(await t(P,'seaName'))=='Casco Bay');
const late=[];for(const id of['windSrc','wetSrc'])if(!/ Could not get the latest\. These came in \d{1,2}:\d\d [AP]M\.$/.test(await t(P,id)))late.push(id);
if(!/Not for navigation\. Could not get the latest forecast wording\. This came in \d{1,2}:\d\d [AP]M\.$/.test(await t(P,'seaSrc')))late.push('seaSrc: '+await t(P,'seaSrc'));
ok('and the forecast ones say when their numbers came in (tide predictions under 6 hours old need no note)'+(late.length?', not: '+late.join(' '):''),!late.length&&!(await t(P,'tideSrc')).includes('Could not'))}
await P.waitForFunction(()=>R.failed);
ok('and says the radar could not load',await t(P,'radarNote')=='Radar could not load. Check your signal, then tap the refresh button.'&&await t(P,'frameAge')=='no picture'&&await P.locator('#scrub').isDisabled());
await snap(P);W.net.all=true;await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').hidden);await radar(P);
ok('refresh brings it back when the signal returns',await t(P,'radarNote')==''&&await P.evaluate(()=>R.set.every(f=>f.ready))&&/min ago|just now/.test(await t(P,'frameAge')));

// Parts of the weather service down
W.net.alerts=false;await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').textContent.startsWith('Warnings'));
ok('says so when warnings could not be checked, for the spot and the waters, and keeps the ones it had: '+await t(P,'say'),/^Warnings could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\. Warnings for the waters could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\.$/.test(await t(P,'say'))&&(await P.locator('#alerts .alert').count())==3);
W.net.alerts=true;W.net.obs=false;await P.evaluate(()=>{S.wx.obs=null;S.place.sta=null});await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').hidden&&document.getElementById('nowSrc').textContent=='Forecast for this hour');
ok('with no station reading it shows this hour from the forecast and says which',await t(P,'temp')=='30°'&&flat(await t(P,'facts'))=='Wind NW 10 mph Rain or snow chance 40%');
W.net.obs=true;W.net.obsAge=3;await P.click('#refresh');await P.waitForFunction(()=>!document.getElementById('refresh').classList.contains('busy'));
ok('a reading three hours old is not shown as now',await t(P,'nowSrc')=='Forecast for this hour'&&await t(P,'temp')=='30°');
W.net.obsAge=0.5;W.net.pictures=false;await P.evaluate(()=>map.setView([43.5,-70.5],7,{animate:false}));await P.waitForFunction(()=>R.set.length&&R.set.every(f=>f.done&&!f.ready)&&!R.next);
ok('if the radar pictures fail it says so instead of showing an empty map',await t(P,'frameAge')=='no picture'&&(await t(P,'radarNote')).startsWith('Radar could not load.'));
W.net.pictures=true;await P.close();await C.close();

// Customize: cards on and off, their order, saved places, other waters
({C,W}=await fresh({geolocation:BATH,permissions:['geolocation']}));P=await tab(C);await P.click('#start');await loaded(P);
await P.click('#editBtn');
ok('Customize lists every card with a switch and up and down buttons',await vis(P,'edit')&&(await P.locator('#editCards .erow').count())==10&&(await P.locator('#editCards .sw[aria-checked=true]').count())==10);
const tides=()=>W.seen.filter(u=>u.includes('tidesandcurrents')).length,grids=()=>W.seen.filter(u=>/\/gridpoints\/GYX\/85,72$/.test(u)).length,seas=()=>W.seen.filter(u=>u.includes('/zones/forecast/')).length;
await P.click('[data-k=swtide]');{const n=tides();await again(P);
ok('a card turned off is hidden and no longer fetched',await P.locator('#tideBox').isHidden()&&await P.locator('[data-k=swtide]').getAttribute('aria-checked')=='false'&&await t(P,'tideNow')!=null&&tides()==n)}
await P.click('[data-k=swwind]');await P.click('[data-k=swwet]');await P.click('[data-k=swsea]');{const g=grids(),z=seas();await again(P);
ok('wind, snow and sea turned off: the marine forecast is not fetched; the detailed numbers still are, for the line under the sky',grids()==g+1&&seas()==z&&await vis(P,'brief')&&await P.locator('#windBox').isHidden()&&await P.locator('#wetBox').isHidden()&&await P.locator('#seaBox').isHidden())}
await P.click('[data-k=swnow]');{const g=grids(),o=W.seen.filter(u=>u.includes('/observations')).length;await again(P);
ok('with the Right now card off as well, neither the detailed numbers nor the station readings are fetched',grids()==g&&W.seen.filter(u=>u.includes('/observations')).length==o&&await P.locator('#nowBox').isHidden())}
await P.click('[data-k=swnow]');await P.waitForFunction(()=>!document.getElementById('nowBox').hidden&&!busy);
await P.click('[data-k=swtide]');await P.waitForFunction(()=>!document.getElementById('tideBox').hidden);ok('turned back on, the tides show again (from the set fetched minutes ago)',true);
{const g=grids(),n=W.seen.length;await P.click('[data-k=swwind]');await P.waitForFunction(()=>!document.getElementById('windBox').hidden);await P.waitForFunction(()=>!busy);const asked=W.seen.slice(n).map(u=>new URL(u).pathname);
ok('turning Wind back on fetches only the detailed numbers: '+asked.join(' '),grids()==g+1&&asked.every(u=>u=='/gridpoints/GYX/85,72'))}
await P.click('[data-k=swwet]');await P.click('[data-k=swsea]');await P.waitForFunction(()=>!document.getElementById('seaBox').hidden&&!busy);
await P.click('[data-k=upsun]');await P.click('[data-k=upsun]');await P.click('[data-k=dnnow]');
const order=await P.evaluate(()=>[...document.getElementById('cards').children].map(e=>e.id).join());
ok('moving cards changes the page order: '+order,order=='radarBox,nowBox,hoursBox,wetBox,windBox,daysBox,sunBox,seaBox,tideBox,linksBox');
ok('the focus stays on the button that was tapped',await P.evaluate(()=>document.activeElement&&document.activeElement.dataset.k=='dnnow'));
await P.click('#editDone');await P.close();P=await tab(C);await loaded(P);
ok('the order is kept after the app is opened again',await P.evaluate(()=>[...document.getElementById('cards').children].map(e=>e.id).join())==order);
// Other waters nearby: steps through the waters near Bath and the pick is kept
{const n=W.seen.length;await P.click('#seaNext');await P.waitForFunction(()=>document.getElementById('seaName').textContent.startsWith('Coastal Waters from Port Clyde'));await loaded(P);const asked=W.seen.slice(n).map(u=>{const x=new URL(u);return x.pathname+x.search});
ok('"Switch to other nearby waters" moves to the next waters, with their own warnings at the top',await t(P,'seaName')=='Coastal Waters from Port Clyde, ME to Cape Elizabeth, ME out 25 NM'&&flat(await t(P,'seaText'))=='Today: Plain words for ANZ152.'&&(await texts(P,'#alerts .alert summary')).some(a=>a.startsWith('Gale Warning Coastal Waters from Port Clyde'))&&!(await texts(P,'#alerts .alert summary')).some(a=>a.startsWith('Small Craft')));
ok('and asks only for those waters\' wording and warnings: '+asked.join(' '),asked.length==2&&asked.includes('/zones/forecast/ANZ152/forecast')&&asked.includes('/alerts/active?zone=ANZ152'))}
await P.close();P=await tab(C);await loaded(P);
ok('the picked waters are kept after the app is opened again',(await t(P,'seaName')).startsWith('Coastal Waters from Port Clyde'));
for(let i=0;i<4;i++){const was=await t(P,'seaName');await P.click('#seaNext');await P.waitForFunction(w=>document.getElementById('seaName').textContent!=w,was);await loaded(P)}
ok('and it goes round all the nearby waters back to the first',await t(P,'seaName')=='Casco Bay');
// Saved places
ok('a place not saved yet offers "Save this place"',await vis(P,'places')&&await t(P,'keep')=='Save this place');
await P.click('#keep');
ok('saving puts it in the row, marked as the one on screen',(await texts(P,'#places .chip2:not(.add)')).join()=='Bath, ME'&&await P.locator('#places .chip2:not(.add)').first().getAttribute('aria-pressed')=='true'&&await P.locator('#keep').count()==0);
await go(P,44.31,-69.78,'Augusta, ME');await P.click('#keep');
ok('a second place saved',(await texts(P,'#places .chip2:not(.add)')).join()=='Bath, ME,Augusta, ME');
await P.locator('#places .chip2:not(.add)').first().click();await P.waitForFunction(()=>document.getElementById('place').textContent=='Bath, ME');await loaded(P);
ok('one tap on a saved place goes there',await P.locator('#places .chip2:not(.add)').first().getAttribute('aria-pressed')=='true'&&await P.locator('#places .chip2:not(.add)').nth(1).getAttribute('aria-pressed')=='false');
await P.click('#editChip');
ok('the Customize chip in the places row opens Customize at its heading',await vis(P,'edit')&&await P.evaluate(()=>document.activeElement&&document.activeElement.id=='editHead'));
await P.locator('#editPlaces input').first().fill('Home');await P.locator('#editPlaces input').first().dispatchEvent('change');
ok('a saved place can be renamed',(await texts(P,'#places .chip2:not(.add)')).join()=='Home,Augusta, ME');
await P.click('[aria-label="Remove Augusta, ME"]');
ok('removing asks for a second tap first',(await texts(P,'#places .chip2:not(.add)')).join()=='Home,Augusta, ME'&&await P.locator('#editPlaces .sure').innerText()=='Remove?');
await P.click('[aria-label="Tap again to remove Augusta, ME"]');
ok('and the second tap removes it',(await texts(P,'#places .chip2:not(.add)')).join()=='Home'&&(await P.locator('#editPlaces .erow').count())==1);
await P.click('#editDone');await P.close();P=await tab(C);await loaded(P);
ok('saved places are kept after the app is opened again',(await texts(P,'#places .chip2:not(.add)')).join()=='Home');
await P.evaluate(()=>{S.spots=Array.from({length:7},(_,i)=>({lat:44+i/10,lon:-69.5,name:'Place '+(i+1)}));save();render()});
await P.click('#keep');
ok('up to 8 places: the eighth is saved, then no more are offered',(await P.locator('#places .chip2:not(.add)').count())==8&&await P.locator('#keep').count()==0);
await go(P,44.31,-69.78,'Augusta, ME');ok('even for a place not saved',await P.locator('#keep').count()==0&&(await P.locator('#places .chip2:not(.add)').count())==8);
await over(P,'with eight saved places');await P.close();await C.close();

// Places with less to show: inland Maine (no tides or waters), then outside Maine
({C,W}=await fresh({geolocation:{latitude:45.46,longitude:-69.59},permissions:['geolocation']}));P=await tab(C);await P.click('#start');await loaded(P);
ok('inland with no tide station within 30 miles the tide card is hidden and none is asked for',await t(P,'place')=='Greenville, ME'&&await P.locator('#tideBox').isHidden()&&!W.seen.some(u=>u.includes('tidesandcurrents')));
ok('far from the coast there is no sea card',await P.locator('#seaBox').isHidden()&&!W.seen.some(u=>u.includes('/zones/forecast/')));
ok('away from tide water the sun card is headed "In the woods"',await P.locator('#sunHead').textContent()=='In the woods'&&await prints(P)=='rockland, woods');
ok('Maine links use the Caribou office for northern Maine',await vis(P,'linksBox')&&(await P.locator('#links a.link').evaluateAll(a=>a.map(x=>x.href))).includes('https://www.weather.gov/car/winter'));
await go(P,44.48,-73.21,'Burlington, VT');
ok('outside Maine the Maine links are hidden',await P.locator('#linksBox').isHidden());
await P.click('#editBtn');
{const rows=await texts(P,'#editCards .erow .grow');
ok('Customize explains a card with nothing to show: '+rows.filter(r=>/Nothing|Maine/.test(r)).join(' / '),rows.includes('Tides Nothing for this place')&&rows.includes('On the water Nothing for this place')&&rows.includes('Before you head out Shows for places in Maine')&&rows.includes('Wind'))}
await P.close();await C.close();

// At night: the week starts with tonight and the sun card shows tomorrow
({C,W}=await fresh({geolocation:BATH,permissions:['geolocation'],off:12*H}));P=await tab(C);await P.click('#start');await loaded(P);
{const d=await texts(P,'.day summary'),now=await pnow(P),s=sunTimes(43.9106,-69.8206,now+24*H,-300);
ok('at 10 PM the week starts with tonight: '+d[0],d.length==4&&d[0]=='Tonight Heavy Snow 20°'&&d[1].startsWith('Thursday Heavy Snow 35°'));
ok('after dark the sun card shows tomorrow, matching the sun math and the Naval Observatory (7:14 AM) within 1 minute',await t(P,'sunDay')=='Tomorrow'&&Math.abs(sunMin(await sunRow(P,'Sunrise'))-sunMin(clk(s.rise)))<=1&&Math.abs(sunMin(await sunRow(P,'Sunrise'))-sunMin('7:14 AM'))<=1)}
await P.close();await C.close();

// Location refused
({C,W}=await fresh());P=await tab(C);await P.click('#start');await P.waitForFunction(()=>document.getElementById('say').textContent!='');
ok('refused location is explained with another way in',/^(Your phone is not sharing its location with this page|Could not find your location)/.test(await t(P,'say'))&&(await t(P,'say')).endsWith('drag the map to your town, zoom in, and tap "Weather for this spot".')&&await P.locator('#welcome').isVisible());
await drag(P,-40,0);ok('zoomed far out there is no spot button',await P.locator('#spot').isHidden());
await P.evaluate(()=>map.setView([45.5,-73.6],7,{animate:false}));await drag(P,12,12);await P.click('#spot');await P.waitForFunction(()=>document.getElementById('say').textContent.includes('no forecast'));
ok('a spot outside the country says there is no forecast there',await t(P,'say')=='The National Weather Service has no forecast for this spot. It covers the United States.'&&await P.locator('#nowBox').isHidden()&&await t(P,'place')=='Mainely Weather');
await P.waitForTimeout(700);await P.evaluate(()=>map.setView([44.31,-69.78],8,{animate:false}));await drag(P,12,12);await P.click('#spot');await P.waitForFunction(()=>document.getElementById('place').textContent=='Augusta, ME');await loaded(P);
ok('then a spot in Maine works and the message clears',await P.locator('#say').isHidden()&&await t(P,'temp')=='28°');
await P.close();await C.close();

// The narrowest phone: the spot button must not sit on the zoom buttons
({C,W}=await fresh({viewport:{width:320,height:640}}));P=await tab(C);await P.evaluate(()=>map.setView([44.31,-69.78],8,{animate:false}));await drag(P,12,12);
{const a=await P.locator('#spot').boundingBox(),b=await P.locator('.leaflet-control-zoom').boundingBox();
ok('on a 320 wide phone the spot button is clear of the zoom buttons',!!a&&!!b&&(a.x+a.width+8<=b.x||a.y+a.height<=b.y||b.y+b.height<=a.y)&&a.x>=16);await over(P,'at 320')}
await P.close();await C.close();

// Weather service down on the very first try
({C,W}=await fresh({geolocation:BATH,permissions:['geolocation']}));W.net.points=false;P=await tab(C);await P.click('#start');await P.waitForFunction(()=>document.getElementById('say').textContent!='');
ok('first try with the weather service down says so plainly',await t(P,'say')=='Could not reach the weather service. Check your signal, then tap the refresh button.'&&await P.locator('#nowBox').isHidden()&&await P.locator('#refresh').isVisible());
W.net.points=true;await P.click('#refresh');await loaded(P);ok('and refresh gets it',await t(P,'place')=='Bath, ME'&&await P.locator('#say').isHidden());
// A slow answer for the old spot must not land on the new one
W.net.slow=700;await P.evaluate(()=>{setSpot(44.31,-69.78,false,true);setSpot(43.9106,-69.8206,false,true)});await P.waitForTimeout(3500);W.net.slow=0;await loaded(P);
ok('answers for a spot you left do not replace the one you are on',await t(P,'place')=='Bath, ME'&&await P.evaluate(()=>S.place.key=='43.91,-69.82'&&S.wx.key=='43.91,-69.82'));
// A spot on the water: the marine forecast and its own seas hour by hour instead of the land forecast
{const before=W.seen.length;await go(P,43.7,-69.8,'Off Phippsburg, ME');const asked=W.seen.slice(before),now=await pnow(P);
ok('a spot on the water is named for the water, with the reading and warnings, and no hourly or week forecast',await P.locator('#say').isHidden()&&await P.locator('#hoursBox').isHidden()&&await P.locator('#daysBox').isHidden()&&await t(P,'temp')=='28°'&&await P.locator('#alerts .alert').count()==3&&!asked.some(u=>/forecast\/hourly|GYX\/90,60\/forecast$/.test(u)));
ok('its sea card is its own waters, with seas and wind hour by hour from its own numbers: '+await t(P,'seaNow'),await t(P,'seaName')=='Casco Bay'&&await t(P,'seaNow')=='This hour: Seas 4 ft at 7 seconds, wind SSW 15 kt, gusts 20.'&&asked.some(u=>u.endsWith('/gridpoints/GYX/90,60')));
const sc=await texts(P,'#seaHours .hour');
ok('24 hours of seas: '+sc[0]+' / '+sc[3],sc.length==24&&sc[0]=='Now 4 ft 7 sec SSW 15 kt gust 20'&&sc[3]==hr(Math.floor(now/H)*H+3*H)+' <1 ft 7 sec SSW 15 kt gust 20');
ok('the boat print shows this hour in big type: '+flat(await t(P,'seaArt')),flat(await t(P,'seaArt'))=='4 ft 7 sec period SSW 15 kt, gusts 20'&&/rockland, downeast, woods/.test(await prints(P)));
ok('"Other waters nearby" and the tip are hidden there',await P.locator('#seaNext').isHidden()&&await P.locator('#seaTip').isHidden()&&(await t(P,'seaSrc')).includes('The hour-by-hour seas and wind are for this spot.'));
ok('its tides come from the nearest station to it',(await t(P,'tideSrc')).startsWith('NOAA predictions for Fort Popham, Hunniwell Point, ME, about 4 miles away.'))}
await go(P,43.9106,-69.8206,'Bath, ME');
ok('back on land the forecast returns',await P.locator('#hours .hour').count()==12&&await P.locator('#seaHours').isHidden()&&await vis(P,'seaTip'));
// Looking at Alaska: the radar picture stops at the lower 48
await P.evaluate(()=>map.setView([61.2,-149.9],7,{animate:false}));await P.waitForFunction(()=>document.getElementById('radarNote').textContent.startsWith('This radar covers the lower 48 states only.'));
ok('outside the lower 48 it says the radar does not cover there',true);
ok('forecast wording keeps sleet, decimals and the word possible',await P.evaluate(()=>snowOf('New snow and sleet accumulation of less than a half inch possible. Then more. New ice accumulation of 0.1 to 0.3 of an inch expected.'))=='snow and sleet less than a half inch possible, ice 0.1 to 0.3 of an inch');
await P.close();await C.close();

// Damaged saved copies: plain garbage, an old shape, and the right shape with nonsense in the new parts
const bad=async(n,v,expect)=>{({C,W}=await fresh({geolocation:BATH,permissions:['geolocation'],viewport:{width:320,height:568}}));await C.addInitScript(v=>{if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('radar:v1',v)}},v);
  const e0=errs.length;P=await tab(C);if(!expect){await P.waitForTimeout(800);ok(n,await vis(P,'welcome')&&errs.length==e0);await P.click('#start')}await loaded(P);
  if(expect)ok(n,await t(P,'place')=='Bath, ME'&&await t(P,'temp')=='28°'&&errs.length==e0);return P};
P=await bad('a saved copy that is not readable at all opens to the first screen','{not json');await P.close();await C.close();
P=await bad('a damaged saved copy does not stop the app','{"v":1,"spot":{"lat":43.9106,"lon":-69.8206,"mine":true},"place":{"key":"43.91,-69.82","name":"Bath, ME"},"wx":{"key":"43.91,-69.82","at":5}}',1);await P.close();await C.close();
P=await bad('a saved copy with nonsense in the new parts still opens',JSON.stringify({v:1,spot:{lat:43.9106,lon:-69.8206,mine:true},cards:['sun','bogus','sun',7],off:'tide',spots:[{lat:'x'},{lat:44,lon:-69,name:7},null,{lat:44,lon:-69.5,name:'Kept'}],kt:'yes',sea:'<b>',
  place:{key:'43.91,-69.82',name:'Bath, ME',tz:'America/New_York',hourly:'x',forecast:'x',stations:'x',grid:'x',zone:'MEZ025',sta:null,at:5},
  wx:{key:'43.91,-69.82',hours:[],parts:[],alerts:[],hoursAt:1,partsAt:1,alertsAt:1,tryAt:1,obs:null,grid:{t0:1,wind:[1,'x'],gust:[],dir:[],wave:[],per:[],snow:[null],rain:[[1]],ice:[]},gridAt:1,tide:{name:'x',km:1,ev:[null,{t:'a'}]},tideAt:1,sea:{zone:'ANZ153',name:'x',text:[null,5],alerts:[5],textAt:1,alertsAt:1}}}),1);
ok('the good parts are kept and the rest dropped',await P.evaluate(()=>{const was=localStorage.getItem('radar:v1'),o=[];
  const w={key:'43.91,-69.82',hours:[],parts:[],alerts:[],hoursAt:1,partsAt:1,alertsAt:1,tryAt:1,grid:{t0:1,wind:[1,'x'],gust:[],dir:[],wave:[],per:[],snow:[null],rain:[[1]],ice:[]},gridAt:1,tide:{name:'x',km:1,ev:[null]},tideAt:1,sea:{zone:'ANZ153',name:'x',issued:'',text:[null],alerts:[5],textAt:1,alertsAt:1}};
  const p={key:'43.91,-69.82',name:'Bath, ME',hourly:'x',forecast:'x',stations:'x',grid:'x',zone:'MEZ025',sta:null,at:1};
  for(const x of[w,{...w,hours:[null]},{...w,alerts:[{id:5}]}]){localStorage.setItem('radar:v1',JSON.stringify({v:1,spot:{lat:43.9106,lon:-69.8206},place:p,wx:x}));o.push(load().wx)}
  localStorage.setItem('radar:v1',was);return o[0]&&o[0].grid===null&&o[0].tide===null&&o[0].sea===null&&o[1]===null&&o[2]===null})&&await P.evaluate(()=>S.cards[0]=='sun'&&S.cards.length==10&&!S.off.length&&S.spots.length==1&&S.spots[0].name=='Kept'&&S.kt===false&&S.sea==''));
{const up=[];for(const id of ALL)if(!await vis(P,id+'Box'))up.push(id);ok('and every card shows once the new forecast is in'+(up.length?', missing: '+up.join(' '):''),!up.length)}
await over(P,'at 320 with every card');
ok('on a narrow phone every print puts its words on a plain panel: '+await prints(P),await prints(P)=='woods split, rockland split, downeast split'||/^(\w+ split(, |$)){3}/.test(await prints(P)));
await P.click('#editBtn');
{const small=await P.evaluate(()=>[...document.querySelectorAll('button:not([hidden]),.leaflet-bar a,summary,a.link,input')].filter(e=>e.offsetParent&&e.type!=='range').map(e=>{const r=e.getBoundingClientRect();return r.height<48||r.width<48?(e.id||e.dataset.k||e.getAttribute('aria-label')||e.textContent.trim().slice(0,20))+' '+Math.round(r.width)+'x'+Math.round(r.height):''}).filter(Boolean));
ok('buttons, links, switches and name boxes are big enough for cold hands'+(small.length?': too small: '+small.join(', '):''),!small.length)}
await over(P,'at 320 with Customize open');
await snap(P);await P.setViewportSize({width:1280,height:800});await P.waitForTimeout(700);await over(P,'on a desktop');await snap(P);
await P.close();await C.close();

// A card whose numbers never arrived on the first try stays on the page and says why, then fills in
({C,W}=await fresh({geolocation:BATH,permissions:['geolocation']}));W.net.grid=false;W.net.tide=false;P=await tab(C);await P.click('#start');await loaded(P);
ok('with tides down from the start the tide card says so: '+await t(P,'tideNow'),await vis(P,'tideBox')&&(await t(P,'tideNow')).startsWith('Could not get the tides.')&&(await texts(P,'#tideRows .row')).length==0);
ok('with the detailed numbers down the wind and snow cards say so',await vis(P,'windBox')&&(await t(P,'windNow')).startsWith('Could not get the wind forecast.')&&await vis(P,'wetBox')&&(await t(P,'wetWhen')).startsWith('Could not get the snow and rain amounts.'));
W.net.grid=W.net.tide=true;await again(P);
ok('and they fill in on the next refresh',(await texts(P,'#tideRows .row')).length>0&&(await t(P,'windNow')).startsWith('This hour:')&&!(await t(P,'wetWhen')).includes('Could not'));
await P.close();await C.close();

ok('no page errors'+(errs.length?': '+errs.join(' | '):''),errs.length==0);
}catch(e){out.push('STOPPED '+e.stack.split('\n').slice(0,4).join(' '))}
finally{await B.close()}
console.log(out.join('\n'));console.log(out.filter(x=>x.startsWith('PASS')).length+' pass, '+out.filter(x=>!x.startsWith('PASS')).length+' not');
