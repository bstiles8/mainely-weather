// Walks the app at phone size and checks what a person would see. The weather service, radar and map are stood in for
// by made-up answers so the checks do not depend on today's weather. Run: node flows.mjs <url> [chromium|webkit]
import {createRequire} from 'module';import fs from 'fs';
const pw=createRequire(process.env.PW_HOME||'/home/user/')('playwright'),url=process.argv[2],kind=process.argv[3]||'chromium',dir=process.env.SHOTS;
const out=[],errs=[],ok=(n,c)=>out.push((c?'PASS ':'FAIL ')+n);let shots=0;
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
const iso=ms=>new Date(ms).toISOString(),H=36e5,q=(v,u='wmoUnit:degC')=>({unitCode:u,value:v});
// One made-up weather service. `net` switches say which parts are down; `seen` lists every address the page asked for.
function world(){
  const net={points:true,hourly:true,forecast:true,alerts:true,obs:true,radar:true,pictures:true,all:true,obsAge:0.5,slow:0,newer:0},seen=[];
  const json=(r,b,s=200)=>r.fulfill({status:s,contentType:'application/geo+json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(b)});
  const handle=async r=>{const u=new URL(r.request().url()),p=u.pathname,now=Date.now(),h0=Math.floor(now/H)*H;seen.push(u.href);
    if(!net.all)return r.abort();
    if(net.slow)await new Promise(f=>setTimeout(f,net.slow));
    if(u.host==='basemap.nationalmap.gov')return r.fulfill({status:200,contentType:'image/png',body:PNG});
    if(u.host==='opengeo.ncep.noaa.gov'){
      if(!net.radar)return r.abort();
      if(/GetCapabilities/.test(u.search)){const t=[];const top=Math.floor(now/12e4)*12e4-12e4+net.newer*12e4;for(let i=59;i>=0;i--)t.push(iso(top-i*12e4).replace(/\.\d+Z/,'.000Z'));
        return r.fulfill({status:200,contentType:'text/xml',headers:{'access-control-allow-origin':'*'},body:`<WMS_Capabilities><Layer><Dimension name="time" default="x" units="ISO8601">${t.join(',')}</Dimension></Layer></WMS_Capabilities>`})}
      return net.pictures?r.fulfill({status:200,contentType:'image/png',body:PNG}):r.abort()}
    if(u.host!=='api.weather.gov')return r.abort();
    if(p.startsWith('/points/')){if(!net.points)return json(r,{},500);
      if(p==='/points/45.5,-73.6'||p.startsWith('/points/4')&&!p.startsWith('/points/43.9')&&!p.startsWith('/points/43.7')&&!p.startsWith('/points/44'))return json(r,{title:'Data Unavailable For Requested Point'},404);
      const name=p.startsWith('/points/43.9')?'Bath':'Augusta';const g=p.startsWith('/points/43.7')?'GYX/90,60':'GYX/85,72';
      return json(r,{properties:{timeZone:'America/New_York',forecast:`https://api.weather.gov/gridpoints/${g}/forecast`,forecastHourly:`https://api.weather.gov/gridpoints/${g}/forecast/hourly`,observationStations:`https://api.weather.gov/gridpoints/${g}/stations`,relativeLocation:{properties:{city:name,state:'ME'}}}})}
    if(p.includes('GYX/90,60/forecast'))return json(r,{title:'Marine Forecast Not Supported'},404);
    if(p.endsWith('/forecast/hourly')){if(!net.hourly)return json(r,{},503);
      return json(r,{properties:{periods:Array.from({length:60},(_,i)=>({startTime:iso(h0+i*H),endTime:iso(h0+(i+1)*H),isDaytime:true,temperature:30+i,temperatureUnit:'F',probabilityOfPrecipitation:q(i===0?40:i===1?0:10,'wmoUnit:percent'),windSpeed:'10 mph',windDirection:'NW',shortForecast:i<3?'Light Snow':'Mostly Cloudy'}))}})}
    if(p.endsWith('/forecast')){if(!net.forecast)return json(r,{},503);
      // Six half-days starting this morning in Maine: Today, Tonight, then two more days.
      const d0=new Date(new Date(now).toLocaleString('en-US',{timeZone:'America/New_York'}));d0.setHours(6,0,0,0);const base=now-(new Date(new Date(now).toLocaleString('en-US',{timeZone:'America/New_York'})).getTime()-d0.getTime());
      const names=['Today','Tonight','Thursday','Thursday Night','Friday','Friday Night'];
      return json(r,{properties:{periods:names.map((n,i)=>({name:n,startTime:iso(base+i*12*H),endTime:iso(base+(i+1)*12*H),isDaytime:i%2===0,temperature:i%2?20-i:34+i,temperatureUnit:'F',probabilityOfPrecipitation:q(i<2?80:null,'wmoUnit:percent'),windSpeed:'5 to 10 mph',windDirection:'N',shortForecast:i<2?'Heavy Snow':i<4?'Mostly Sunny':'Rain Showers',
        detailedForecast:i===0?'Snow, mainly after 1pm. High near 34. New snow accumulation of 2 to 4 inches possible.':i===1?'Snow. Low around 19. New snow accumulation of 5 to 9 inches possible.':i===2?'Mostly sunny, with a high near 36. Little or no snow accumulation expected.':'Plain words for '+n+'.'}))}})}
    if(p==='/alerts/active'){if(!net.alerts)return json(r,{},500);
      return json(r,{features:[
        {properties:{id:'a-minor',event:'Special Weather Statement',severity:'Minor',headline:'Slick roads this evening',description:'Roads may be slick.',instruction:null,ends:null,expires:iso(now+3*H)}},
        {properties:{id:'a-old',event:'Wind Advisory',severity:'Moderate',headline:'Over',description:'Old.',ends:iso(now-H),expires:iso(now-H)}},
        {properties:{id:'a-storm',event:'Winter Storm Warning',severity:'Severe',headline:'Winter Storm Warning until tomorrow',description:'Heavy snow expected.\nTotal snow accumulations of 8 to 12 inches.',instruction:'Travel only in an emergency.',ends:iso(now+20*H),expires:iso(now+6*H)}}]})}
    if(p.endsWith('/stations'))return net.obs?json(r,{features:[{properties:{stationIdentifier:'KIWI',name:'Wiscasset Airport'}},{properties:{stationIdentifier:'KBXM',name:'BRUNSWICK        ME  USTG'}},{properties:{stationIdentifier:'KLEW',name:'Auburn-Lewiston'}}]}):json(r,{},500);
    if(p.includes('/observations/latest')){if(!net.obs)return json(r,{},500);
      // The nearest station has no temperature right now; the second one does.
      const first=p.includes('KIWI');
      return json(r,{properties:{timestamp:iso(now-net.obsAge*H),textDescription:'Light Snow',temperature:q(first?null:-2),windChill:q(first?null:-7),heatIndex:q(null),windSpeed:q(16.0934,'wmoUnit:km_h-1'),windGust:q(null,'wmoUnit:km_h-1'),windDirection:q(310,'wmoUnit:degree_(angle)'),relativeHumidity:q(69.4,'wmoUnit:percent')}})}
    return json(r,{},404)};
  return{net,seen,handle}}
const B=await pw[kind].launch(kind==='chromium'?{channel:'chromium',headless:true}:{headless:true});
try{
const BATH={latitude:43.9106,longitude:-69.8206};
const fresh=async(o={})=>{const W=world(),C=await B.newContext({viewport:{width:375,height:740},timezoneId:'America/New_York',locale:'en-US',serviceWorkers:'block',...o});
  await C.route(u=>!u.href.startsWith(new URL(url).origin),W.handle);return{C,W}};
const tab=async(C,to=url)=>{const p=await C.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&!/Failed to load resource|net::ERR|due to access control|Could not connect|cancelled|Load failed/i.test(m.text())&&errs.push(m.text()));await p.goto(to);return p};
const t=(p,id)=>p.locator('#'+id).innerText(),snap=async p=>{if(dir)fs.writeFileSync(`${dir}/${kind}-${String(++shots).padStart(2,'0')}.png`,await p.screenshot({fullPage:true}))};
const over=async(p,n)=>ok('no sideways scroll '+n,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const loaded=p=>p.waitForFunction(()=>!document.getElementById('now').hidden&&!document.getElementById('refresh').classList.contains('busy'));
const radar=p=>p.waitForFunction(()=>R.set.length&&R.set.every(f=>f.done)&&!R.next);
const drag=async(p,dx,dy)=>{await p.locator('#map').scrollIntoViewIfNeeded();const b=await p.locator('#map').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await p.mouse.move(x,y);await p.mouse.down();for(let i=1;i<=8;i++)await p.mouse.move(x+dx*i/8,y+dy*i/8);await p.waitForTimeout(150);await p.mouse.up();await p.waitForTimeout(900)};

// First open, location allowed
let {C,W}=await fresh({geolocation:BATH,permissions:['geolocation']}),P=await tab(C);
ok('first open asks before using the location',await P.locator('#welcome').isVisible()&&await P.locator('#start').isVisible()&&await P.locator('#now').isHidden()&&await P.locator('#refresh').isHidden());
ok('named Local Radar',await P.title()=='Local Radar'&&await t(P,'place')=='Local Radar');
ok('nothing is asked of the weather service before the tap',!W.seen.some(u=>u.includes('api.weather.gov')));
await radar(P);ok('radar draws before any location is given',await P.evaluate(()=>R.set.length==8&&R.set.every(f=>f.ready)));
await over(P,'on the first screen');await snap(P);
await P.click('#start');await loaded(P);
ok('shows the town the weather service names',await t(P,'place')=='Bath, ME'&&await P.locator('#welcome').isHidden());
ok('says when it was updated',/^Updated \d{1,2}:\d\d [AP]M$/.test(await t(P,'updated')));
ok('temperature comes from the nearest station that has one, in Fahrenheit',await t(P,'temp')=='28°'&&await t(P,'sky')=='Light Snow');
ok('says where and when it was measured',/^Measured at BRUNSWICK ME USTG, \d{1,2}:\d\d [AP]M$/.test(await t(P,'nowSrc')));
const facts=(await t(P,'facts')).replace(/\s+/g,' ');
ok('feels like, wind in mph, humidity and chance shown: '+facts,facts=='Feels like 19° Wind NW 10 mph Humidity 69% Rain or snow chance 40%');
ok('the weather service gets the spot rounded to two decimals',W.seen.some(u=>u.endsWith('/points/43.91,-69.82'))&&W.seen.some(u=>u.endsWith('point=43.91,-69.82'))&&!W.seen.some(u=>/43\.910|69\.820/.test(u)));
ok('only the weather service, NOAA and USGS are contacted',W.seen.every(u=>/^https:\/\/(api\.weather\.gov|opengeo\.ncep\.noaa\.gov|basemap\.nationalmap\.gov)\//.test(u)));
const hrs=await P.locator('.hour').allInnerTexts();
ok('12 hours, starting with Now',hrs.length==12&&hrs[0].replace(/\s+/g,' ')=='Now 30° 40%'&&/^\d{1,2} [AP]M 31°$/.test(hrs[1].replace(/\s+/g,' ').trim()));
const days=(await P.locator('.day summary').allInnerTexts()).map(s=>s.replace(/\s+/g,' ').trim());
ok('three days with highs and lows: '+days.join(' / '),days.length==3&&days[0].startsWith('Today Heavy Snow 34°19°')&&days[1]=='Thursday Mostly Sunny 36°17°'&&days[2]=='Friday Rain Showers 38°15°');
ok('snow amounts from the forecast sit on the day, the night marked',days[0].endsWith('Snow 2 to 4 in possible Night: snow 5 to 9 in possible')&&!/snow/i.test(days[1]));
await P.locator('.day summary').first().click();
ok('a day opens to the full wording',(await P.locator('.day .more').first().innerText()).includes('Tonight: Snow. Low around 19.'));
const al=(await P.locator('.alert summary').allInnerTexts()).map(s=>s.replace(/\s+/g,' ').trim());
ok('warnings shown worst first, ended ones left out: '+al.join(' / '),al.length==2&&/^Winter Storm Warning until \w{3} \d{1,2}:\d\d [AP]M$/.test(al[0])&&al[1]=='Special Weather Statement');
ok('a serious warning is marked',await P.locator('.alert').first().evaluate(e=>e.classList.contains('bad'))&&!(await P.locator('.alert').nth(1).evaluate(e=>e.classList.contains('bad'))));
await P.locator('.alert summary').first().click();
ok('a warning opens to what it says and what to do',(await P.locator('.alert .body').first().innerText()).includes('Total snow accumulations of 8 to 12 inches.')&&(await P.locator('.alert .body').first().innerText()).includes('Travel only in an emergency.'));
await P.evaluate(()=>render());
ok('open rows stay open when the page redraws',await P.locator('.alert').first().evaluate(e=>e.open)&&await P.locator('.day').first().evaluate(e=>e.open));
ok('the map is on the spot with a marker',await P.evaluate(()=>map.getZoom()==8&&Math.abs(map.getCenter().lat-43.9106)<.01&&document.querySelectorAll('.me').length==1));
ok('no spot button until the map is dragged away',await P.locator('#spot').isHidden()&&await P.locator('#cross').isHidden());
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
ok('with no signal it shows the last forecast and says so',await t(P,'place')=='Bath, ME'&&await t(P,'temp')=='28°'&&(await P.locator('.hour').count())==12&&/^Could not get the latest forecast\. Showing the one from \d{1,2}:\d\d [AP]M\. Warnings could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\.$/.test(await t(P,'say'))&&/^Updated /.test(await t(P,'updated')));
await P.waitForFunction(()=>R.failed);
ok('and says the radar could not load',await t(P,'radarNote')=='Radar could not load. Check your signal, then tap the refresh button.'&&await t(P,'frameAge')=='no picture'&&await P.locator('#scrub').isDisabled());
await snap(P);W.net.all=true;await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').hidden);await radar(P);
ok('refresh brings it back when the signal returns',await t(P,'radarNote')==''&&await P.evaluate(()=>R.set.every(f=>f.ready))&&/min ago|just now/.test(await t(P,'frameAge')));

// Parts of the weather service down
W.net.alerts=false;await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').textContent.startsWith('Warnings'));
ok('says so when warnings could not be checked, and keeps the ones it had',/^Warnings could not be checked\. They were last checked \d{1,2}:\d\d [AP]M\.$/.test(await t(P,'say'))&&(await P.locator('.alert').count())==2);
W.net.alerts=true;W.net.obs=false;await P.evaluate(()=>{S.wx.obs=null;S.place.sta=null});await P.click('#refresh');await P.waitForFunction(()=>document.getElementById('say').hidden&&document.getElementById('nowSrc').textContent=='Forecast for this hour');
ok('with no station reading it shows this hour from the forecast and says which',await t(P,'temp')=='30°'&&(await t(P,'facts')).replace(/\s+/g,' ')=='Wind NW 10 mph Rain or snow chance 40%');
W.net.obs=true;W.net.obsAge=3;await P.click('#refresh');await P.waitForFunction(()=>!document.getElementById('refresh').classList.contains('busy'));
ok('a reading three hours old is not shown as now',await t(P,'nowSrc')=='Forecast for this hour'&&await t(P,'temp')=='30°');
W.net.obsAge=0.5;W.net.pictures=false;await P.evaluate(()=>map.setView([43.5,-70.5],7,{animate:false}));await P.waitForFunction(()=>R.set.length&&R.set.every(f=>f.done&&!f.ready)&&!R.next);
ok('if the radar pictures fail it says so instead of showing an empty map',await t(P,'frameAge')=='no picture'&&(await t(P,'radarNote')).startsWith('Radar could not load.'));
W.net.pictures=true;await P.close();await C.close();

// Location refused
({C,W}=await fresh());P=await tab(C);await P.click('#start');await P.waitForFunction(()=>document.getElementById('say').textContent!='');
ok('refused location is explained with another way in',/^(Your phone is not sharing its location with this page|Could not find your location)/.test(await t(P,'say'))&&(await t(P,'say')).endsWith('drag the map to your town, zoom in, and tap "Weather for this spot".')&&await P.locator('#welcome').isVisible());
await drag(P,-40,0);ok('zoomed far out there is no spot button',await P.locator('#spot').isHidden());
await P.evaluate(()=>map.setView([45.5,-73.6],7,{animate:false}));await drag(P,12,12);await P.click('#spot');await P.waitForFunction(()=>document.getElementById('say').textContent.includes('no forecast'));
ok('a spot outside the country says there is no forecast there',await t(P,'say')=='The National Weather Service has no forecast for this spot. It covers the United States.'&&await P.locator('#now').isHidden()&&await t(P,'place')=='Local Radar');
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
ok('first try with the weather service down says so plainly',await t(P,'say')=='Could not reach the weather service. Check your signal, then tap the refresh button.'&&await P.locator('#now').isHidden()&&await P.locator('#refresh').isVisible());
W.net.points=true;await P.click('#refresh');await loaded(P);ok('and refresh gets it',await t(P,'place')=='Bath, ME'&&await P.locator('#say').isHidden());
// A slow answer for the old spot must not land on the new one
W.net.slow=700;await P.evaluate(()=>{setSpot(44.31,-69.78,false,true);setSpot(43.9106,-69.8206,false,true)});await P.waitForTimeout(3500);W.net.slow=0;await loaded(P);
ok('answers for a spot you left do not replace the one you are on',await t(P,'place')=='Bath, ME'&&await P.evaluate(()=>S.place.key=='43.91,-69.82'&&S.wx.key=='43.91,-69.82'));
// A spot on the water: the weather service has warnings and a station reading there but no forecast
await P.evaluate(()=>setSpot(43.7,-69.8,false,true));await P.waitForFunction(()=>document.getElementById('say').textContent.includes('on the water'));
ok('a spot on the water says there is no forecast there and still shows the reading and warnings',await t(P,'say')=='The weather service has no forecast for spots on the water yet. Pick a spot on land nearby for the forecast.'&&await P.locator('#hoursBox').isHidden()&&await t(P,'temp')=='28°'&&await P.locator('.alert').count()==2);
await P.evaluate(()=>setSpot(43.9106,-69.8206,false,true));await P.waitForFunction(()=>document.getElementById('say').hidden&&!document.getElementById('hoursBox').hidden);
ok('back on land the forecast returns and the message clears',await P.locator('.hour').count()==12);
// Looking at Alaska: the radar picture stops at the lower 48
await P.evaluate(()=>map.setView([61.2,-149.9],7,{animate:false}));await P.waitForFunction(()=>document.getElementById('radarNote').textContent.startsWith('This radar covers the lower 48 states only.'));
ok('outside the lower 48 it says the radar does not cover there',true);
ok('forecast wording keeps sleet, decimals and the word possible',await P.evaluate(()=>snowOf('New snow and sleet accumulation of less than a half inch possible. Then more. New ice accumulation of 0.1 to 0.3 of an inch expected.'))=='snow and sleet less than a half inch possible, ice 0.1 to 0.3 of an inch');
await P.close();await C.close();

// A damaged saved copy, small and large screens
({C,W}=await fresh({geolocation:BATH,permissions:['geolocation'],viewport:{width:320,height:568}}));await C.addInitScript(()=>{if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('radar:v1','{"v":1,"spot":{"lat":43.9106,"lon":-69.8206,"mine":true},"place":{"key":"43.91,-69.82","name":"Bath, ME"},"wx":{"key":"43.91,-69.82","at":5}}')}});
P=await tab(C);await loaded(P);
ok('a damaged saved copy does not stop the app',await t(P,'place')=='Bath, ME'&&await t(P,'temp')=='28°');
await over(P,'at 320');
ok('buttons are big enough for cold hands',await P.evaluate(()=>[...document.querySelectorAll('button:not([hidden]),.leaflet-bar a,summary')].filter(e=>e.offsetParent).every(e=>{const r=e.getBoundingClientRect();return r.height>=48&&r.width>=48})));
await snap(P);await P.setViewportSize({width:1280,height:800});await P.waitForTimeout(700);await over(P,'on a desktop');await snap(P);
await P.close();await C.close();

ok('no page errors'+(errs.length?': '+errs.join(' | '):''),errs.length==0);
}catch(e){out.push('STOPPED '+e.stack.split('\n').slice(0,4).join(' '))}
finally{await B.close()}
console.log(out.join('\n'));console.log(out.filter(x=>x.startsWith('PASS')).length+' pass, '+out.filter(x=>!x.startsWith('PASS')).length+' not');
