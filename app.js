import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import './style.css';
import {icon} from './icons.js';
import {acceptsBackend, deploymentUrl} from './contracts.ts';
import {BASE, CONTEXTS, HORIZONS, METRICS, ORIGIN_TIME, PRESENT, PRESETS, TARGETS, conditions, drivers, history, noise, predict, reading, timestamp} from './sim.mjs';
import {contextAt, localFeatures, makeCampus, metricRange} from './campus-map.js';
import {scatterChart,timeChart} from './chart.js';
import campusFile from './assets/campus.geojson?url';
import seeds from './assets/sensors.json';
import model from './assets/model.json';
import report from './assets/metrics.json';

const app=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
const toast=document.querySelector('#toast');
const campus=await fetch(campusFile).then(response=>{
  if(!response.ok)throw Error('Campus data could not be loaded');
  return response.json();
}).catch(error=>{
  app.innerHTML='<main class="boot-message"><h1>Campus data is unavailable</h1><p>Reload the page when your connection is available.</p></main>';
  throw error;
});
const geographic=localFeatures(campus);
const defaultSensors=seeds.map(seed=>{
  const [x,z]=seed.site==='university'?[-37,15]:geographic.find(item=>item.site===seed.site).anchor;
  return {...seed,x:x+9,z:z+8,enabled:true};
});
const NAV={overview:['Overview','layout-dashboard'],campus:['Campus','map'],forecast:['Forecast','activity'],scenarios:['Scenarios','sliders-horizontal'],lab:['AI Lab','flask-conical'],settings:['Settings','settings']};
const fmt=new Intl.NumberFormat('en',{maximumFractionDigits:1});
const dateFmt=new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
const shortTime=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
const toDate=t=>new Date(ORIGIN_TIME+t*3600000);
const e=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const storageKey='spore-network-v1';
function load(key,fallback) {try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{notify('Browser storage is unavailable. Changes last for this session.');}}
const stored=load(storageKey,null);
const validSensor=item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&Number.isFinite(item.x)&&Number.isFinite(item.z)&&Object.hasOwn(CONTEXTS,item.context);
let sensors=Array.isArray(stored)&&stored.length<=32&&stored.every(validSensor)?stored:structuredClone(defaultSensors);
let selected=sensors[0]?.id, selectedBuilding=null, comparison='', metric='pm25', horizon=24, timeOffset=0, scenario={...BASE};
let preset='Normal School Day', route='', scene, splash, displayMode='iso', playing=false, speed=1, timer, installing, activeWorker;
let layers=load('spore-layers',{heat:true,markers:true,labels:false,wind:false,opacity:.8,quality:true});
let theme=load('spore-theme','light'), placement=null, backend=null, backendMode='Browser model', latestForecast=null, forecastNonce=0;
let messageTimer, keyboardPlacement=null;
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const api = location.hostname==='localhost'||location.hostname==='127.0.0.1' ? 'http://localhost:8000' : null;
let apiUrl=api;

function notify(message) {
  clearTimeout(messageTimer);
  toast.textContent=message;
  toast.classList.add('visible');
  messageTimer=setTimeout(()=>toast.classList.remove('visible'),3600);
}
function getSensor(){return sensors.find(item=>item.id===selected);}
function scenarioStart(){return route==='scenarios'?PRESENT-PRESENT%24+scenario.time:PRESENT;}
function simulationHour(){return scenarioStart()+timeOffset;}
function dateLabel(t){return dateFmt.format(toDate(t));}
function unit(key){return METRICS[key][1];}
function valueLabel(value,key=metric){return fmt.format(key==='aqi'?Math.round(value):value);}
function speciesOptions(current=metric,keys=Object.keys(METRICS)){return Object.entries(METRICS).filter(([key])=>keys.includes(key)).map(([v,[label]])=>`<option value="${v}" ${v===current?'selected':''}>${label}</option>`).join('');}
function sensorOptions(chosen,blank=false){return `${blank?'<option value="">None</option>':''}${sensors.map(sensor=>`<option value="${e(sensor.id)}" ${sensor.id===chosen?'selected':''}>${e(sensor.name)}${sensor.enabled?'':' (paused)'}</option>`).join('')}`;}
function button(action,label,glyph,style='ghost',extra=''){return `<button type="button" class="button ${style}" data-action="${action}" ${extra}>${glyph?icon(glyph):''}${label}</button>`;}
function iconButton(action,label,glyph,extra=''){return `<button type="button" class="icon-button" data-action="${action}" title="${e(label)}" aria-label="${e(label)}" ${extra}>${icon(glyph,17)}</button>`;}
function inspectCard(sensor) {
  if(selectedBuilding) return `<div class="detail-block"><div class="detail-eyebrow"><span class="dot muted"></span> CAMPUS LANDMARK</div><h2>${e(selectedBuilding.name)}</h2><p>${selectedBuilding.source==='OpenStreetMap'?'OpenStreetMap footprint':'Approximate footprint from the official campus plan'}</p><div class="detail-level"><strong>${selectedBuilding.height??'—'}</strong><span>Approximate height in metres</span></div>${button('clear-building','Back to sensors','arrow-right','secondary')}</div>`;
  if(!sensor)return `<div class="detail-block"><div class="detail-eyebrow">VIRTUAL SENSORS</div><h2>Select a sensor</h2><p>Choose a marker on the campus or select a sensor from the list.</p>${button('add','Add sensor','plus','secondary')}</div>`;
  const values=atTime(sensor);
  const quantity=values[metric];
  const latest=forecastSet(sensor).find(item=>item.horizon===24);
  const diff=latest.values[metric]-reading(scenarioStart(),sensor,scenario)[metric];
  const summary=metric==='pm25'?'Fine particles':metric==='aqi'?'Air quality index':METRICS[metric][0];
  const style=sensor.enabled?'enabled':'paused';
  return `<div class="detail-block sensor-card">
    <div class="detail-eyebrow"><span class="dot ${style}"></span>${e(sensor.id)} <span class="detail-tag">${sensor.context==='indoor'?'INDOOR':'OUTDOOR'}</span>${iconButton('configure','Configure sensor','settings')}</div>
    <h2>${e(sensor.name)}</h2><p>${e(CONTEXTS[sensor.context][0])} · ${sensor.enabled?'Online':'Paused'}</p>
    <div class="reading-box"><div class="reading-caption">${icon(metric==='temp'?'thermometer':metric==='humidity'?'droplets':'wind',15)} ${e(summary)}</div><div class="reading-line"><strong>${valueLabel(quantity)}</strong><span>${e(unit(metric))}</span></div><div class="reading-change">${!sensor.enabled?'Sensor paused':Math.abs(diff)<.05?'Steady over the next 24h':`${diff>0?'↑':'↓'} ${fmt.format(Math.abs(diff))} ${e(unit(metric))} over next 24h`}</div></div>
    <div class="detail-health"><span title="Simulated battery">${icon('battery-medium',15)} ${sensor.battery}%</span><span title="Simulated signal">${icon('signal',15)} ${sensor.signal}%</span><span title="Simulation hour">${icon('clock-3',15)} ${shortTime.format(toDate(simulationHour()))}</span></div>
    <div class="chart-heading"><div><h3>Sensor trend</h3><span>Last 12 hours and next 24 hours</span></div>${iconButton('open-forecast','Open detailed forecast','arrow-up-right')}</div>
    <div id="sensor-chart" class="chart small-chart"></div>
    <div class="chart-key"><span><i></i>History</span><span><i class="dashed"></i>Forecast</span></div>
    <div class="detail-actions">${button('move','Move','move','secondary')}${button('configure','Configure','sliders-horizontal','secondary')}</div>
    <details class="readings"><summary>All readings ${icon('chevron-down',13)}</summary><dl>${Object.entries(METRICS).map(([key,[label,quantityUnit]])=>`<div><dt>${e(label)}</dt><dd>${valueLabel(values[key],key)} ${e(quantityUnit)}</dd></div>`).join('')}</dl></details>
  </div>`;
}
function slug(){const value=location.hash.slice(1);return value==='home'||!Object.hasOwn(NAV,value)?'home':value;}
function brand(){return `<a href="#home" class="brand" aria-label="SPORE home"><img class="brand-mark" src="${import.meta.env.BASE_URL}icons/spore.svg" alt="" width="37" height="37"><span>SPORE<span class="brand-sub">PREDICTIVE AI</span></span></a>`;}
function header() {
  const home=route==='home';
  return `<header class="topbar"><div class="topbar-inner">${brand()}
    ${home?'':`<nav class="tabs" aria-label="Main navigation">${Object.entries(NAV).map(([key,[label,glyph]])=>`<a class="${route===key?'current':''}" ${route===key?'aria-current="page"':''} href="#${key}">${icon(glyph,15)}${label}</a>`).join('')}</nav>`}
    <div class="top-actions"><span class="data-badge"><span class="dot enabled"></span> Demo data</span>
    ${iconButton('theme',theme==='dark'?'Switch to light mode':'Switch to dark mode',theme==='dark'?'sun':'moon')}
    ${home?'<a class="button secondary github-link" href="https://github.com/alvisevivian/SPORE" target="_blank" rel="noopener" aria-label="GitHub"><span>GitHub</span>'+icon('arrow-up-right',14)+'</a>':iconButton('info','How to use SPORE','circle-help')}</div></div></header>`;
}
function landing() {
  return `<main class="landing main-width"><section class="landing-layout">
    <div class="landing-copy"><div class="eyebrow"><span class="dot enabled"></span> ENVIRONMENTAL INTELLIGENCE PLATFORM</div>
      <h1>See how campus air <em>could change.</em></h1>
      <p>Explore a 3D reconstruction of H-FARM Campus, place virtual sensors, and see how weather and traffic could change the air around them.</p>
      <div class="landing-actions"><a class="button primary launch" href="#overview">Launch demo ${icon('arrow-right',18)}</a>${button('info','Learn more','circle-help','secondary')}</div>
      <div class="install-row">${button('install','Install app','download','plain')} <span>H-FARM Campus · Roncade, Italy</span></div>
    </div>
    <div class="landing-preview">
      <div class="landing-map" id="landing-map"></div>
      <div class="preview-top"><span class="glass-pill">${icon('map-pin',15)} H-FARM CAMPUS</span><span class="glass-pill preview-mode">${icon('layers',15)} DIGITAL TWIN</span></div>
      <div class="preview-data"><span class="preview-glyph">${icon('activity',20)}</span><div><strong>Virtual sensor network</strong><span>8 proposed sensor locations</span></div></div>
      <div class="preview-coordinates">45.56° N &nbsp; 12.43° E</div>
    </div>
  </section>
  <section class="landing-features" aria-label="Demo features">
    <div>${icon('map',22)}<h2>Explore the campus</h2><p>Navigate the digital twin and place your own virtual sensors.</p></div>
    <div>${icon('sliders-horizontal',22)}<h2>Run a scenario</h2><p>Change wind, traffic or rain and see the effect on the map.</p></div>
    <div>${icon('activity',22)}<h2>Compare forecasts</h2><p>Follow machine learning forecasts up to 72 hours ahead.</p></div>
  </section><footer>Independent educational demo · All environmental readings are simulated</footer></main>`;
}
function basicTitle(kicker,title,text){return `<div class="section-title"><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${text}</p></div>`;}
function overview() {
  const isCampus=route==='campus', isScenario=route==='scenarios';
  const [eyebrow,title,copy]=isScenario?['SCENARIO STUDIO','Change the conditions','Adjust the campus environment and compare it with a normal day.']:
    isCampus?['CAMPUS EXPLORER','Explore the campus','Inspect landmarks and manage your virtual sensor network.']:
    ['CAMPUS MONITOR','Campus overview','Explore simulated air quality across H-FARM Campus, Roncade.'];
  return `<main class="main-width dashboard">
    <div class="dashboard-title">${basicTitle(eyebrow,title,copy)}<div class="summary-pills" id="summary-pills"></div></div>
    <div class="dashboard-grid ${isScenario?'scenario-layout':''}">
      <section class="card map-card" aria-label="Campus map">
        <div class="map-header"><div class="map-heading"><span class="map-heading-icon">${icon('map',19)}</span><div><h2>H-FARM Campus</h2><span>Via Adriano Olivetti 1, Roncade</span></div></div>
          <div class="map-top-actions"><label class="select icon-select">${icon('layers',15)}<span class="sr-only">Environmental parameter</span><select id="map-metric">${speciesOptions()}</select>${icon('chevron-down',13)}</label>${button('add','Add sensor','plus','primary')}</div>
        </div>
        <div class="map-stage" id="map-stage">
          <div class="map-canvas" id="map-canvas"></div>
          <div class="map-mode glass-pill" id="map-mode">${icon('layers',13)} 3D CAMPUS</div>
          <span class="north-arrow glass-pill" title="Use top view to align geographic north">${icon('compass',14)} N</span>
          <div class="placement-banner" id="placement-banner" hidden></div>
          <div class="wind-badge glass-pill" id="wind-badge" hidden></div>
          <div class="map-tools" aria-label="Map controls">
            ${iconButton('zoom-in','Zoom in','plus')}${iconButton('zoom-out','Zoom out','minus')}${iconButton('top-view','Switch between top and isometric view','layers')}${iconButton('reset-camera','Reset camera','rotate-ccw')}${iconButton('fullscreen','Toggle fullscreen','maximize')}
          </div>
          <div class="map-bottom"><div class="legend" id="heat-legend"></div><details class="layers-menu"><summary class="glass-pill">${icon('layers',15)} Layers ${icon('chevron-down',12)}</summary><div class="layer-popover"><label><input id="toggle-heat" type="checkbox" ${layers.heat?'checked':''}> Heatmap</label><label><input id="toggle-markers" type="checkbox" ${layers.markers?'checked':''}> Sensor markers</label><label><input id="toggle-labels" type="checkbox" ${layers.labels?'checked':''}> Building labels</label><label><input id="toggle-wind" type="checkbox" ${layers.wind?'checked':''}> Wind direction</label><label>Opacity <input id="heat-opacity" aria-label="Heatmap opacity" type="range" min="0" max="1" step=".05" value="${layers.opacity}"></label></div></details></div>
          <a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
        </div>
        <div class="timeline"><div class="time-controls"><div class="time-name"><span class="time-icon">${icon('clock-3',15)}</span><div><strong>Simulation timeline</strong><span id="time-stamp"></span></div></div>
          <div class="time-actions">${button('current','Current','','plain')}${iconButton('jump-time','Jump to date and time','clock-3')}${iconButton('play','Play timeline',playing?'pause':'play')}<select id="speed" class="speed" aria-label="Playback speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></div></div>
          <div class="timeline-track"><input type="range" aria-label="Simulation timeline" id="timeline" min="-168" max="72" step="1" value="${timeOffset}"><div class="track-labels"><span>−7d</span><span>History</span><span>Now</span><span>Forecast</span><span>+72h</span></div></div>
        </div>
      </section>
      <aside class="card details" id="inspector" aria-label="${isScenario?'Scenario controls':'Sensor details'}">
        ${isScenario?scenarioPanel():`<div class="inspector-head"><span>${icon('radio',16)} Sensor details</span><span id="network-count"></span></div><div class="sensor-select"><label for="active-sensor" class="sr-only">Select virtual sensor</label><select id="active-sensor">${sensorOptions(selected,true).replace('>None<','>Select a sensor<')}</select>${icon('chevron-down',13)}</div><div id="sensor-detail"></div>`}
      </aside>
    </div>
    <div class="lower-grid">${isScenario?'<section class="card lower-card"><h2>Scenario vs. baseline</h2><p>Campus average for the selected parameter at the same simulation hour.</p><div id="scenario-results"></div></section>':`<section class="card lower-card"><div class="lower-heading"><div><h2>Virtual sensor network</h2><p>Manage the devices placed on your campus.</p></div>${button('add','Add sensor','plus','secondary')}</div><div class="network-grid" id="network-grid"></div></section>`}
    <section class="card lower-card campus-notes"><h2>Conditions & alerts</h2><div id="alerts"></div><a href="#forecast">Explore the forecast ${icon('arrow-up-right',14)}</a></section></div>
    <footer><span>Independent educational demo · Simulated weather and air quality</span><a href="https://github.com/alvisevivian/SPORE">Source & documentation ${icon('arrow-up-right',13)}</a></footer>
  </main>`;
}
const SLIDERS=[
  ['traffic','Vehicle traffic',0,3,.05,'×'],['wind','Wind speed',0,3,.05,'×'],['direction','Wind direction',0,360,1,'°'],
  ['rain','Added rainfall',0,10,.1,' mm/h'],['temperature','Temperature change',-12,12,.5,' °C'],
  ['humidity','Humidity change',-25,25,1,' %'],['background','Background pollution',.25,3,.05,'×'],
  ['occupancy','Campus occupancy',0,2,.05,'×'],['time','Time of day',0,23,1,'h'],
];
function scenarioPanel(){
  return `<div class="inspector-head"><span>${icon('sliders-horizontal',17)} Scenario settings</span>${iconButton('reset-scenario','Reset scenario','rotate-ccw')}</div>
    <div class="scenario-fields"><label class="input-label" for="scenario-preset">Preset</label><select id="scenario-preset">${Object.keys(PRESETS).map(name=>`<option ${name===preset?'selected':''}>${name}</option>`).join('')}</select>
    ${SLIDERS.map(([key,label,min,max,step,suffix])=>`<label class="slide-row" for="scenario-${key}"><span>${label}</span><output id="out-${key}">${fmt.format(scenario[key])}${suffix}</output><input id="scenario-${key}" data-scenario="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${scenario[key]}"></label>`).join('')}
    <div class="scenario-baseline" id="scenario-baseline"></div>
  </div>`;
}
function forecastView() {
  return `<main class="main-width page"><div class="dashboard-title">${basicTitle('PREDICTIVE ANALYSIS','Environmental forecast','See how synthetic environmental conditions may change over the next 72 hours.')}<div id="summary-pills" class="summary-pills"></div></div>
    <section class="card page-card"><div class="filter-row">
      <label>Sensor <select id="forecast-sensor">${sensorOptions(selected,true)}</select></label>
      <label>Compare with <select id="compare-sensor">${sensorOptions(comparison,true)}</select></label>
      <label>Parameter <select id="forecast-metric">${speciesOptions()}</select></label>
      <label>Horizon <select id="forecast-horizon">${HORIZONS.map(hours=>`<option value="${hours}" ${hours===horizon?'selected':''}>${hours} hour${hours===1?'':'s'}</option>`).join('')}</select></label>
      ${button('download-forecast','Export CSV','download','secondary')}
    </div><div class="forecast-intro" id="forecast-intro"></div><div id="forecast-chart" class="chart big-chart"></div>
    <div class="chart-key forecast-key"><span><i></i>Simulated history</span><span><i class="dashed"></i>Model forecast</span><span><i class="band"></i>Validation interval</span><span id="compare-key" hidden><i class="compare"></i>Comparison sensor</span></div></section>
    <section class="card page-card forecast-summary"><h2>Forecast at a glance</h2><div id="forecast-points" class="forecast-points"></div></section>
    <footer>All historical measurements and weather inputs are synthetic.</footer>
  </main>`;
}
function labView(){
  return `<main class="main-width page"><div class="dashboard-title">${basicTitle('MODEL EVALUATION','AI Lab','Review how the models were trained and how they performed on unseen synthetic data.')}</div>
    <div class="lab-stats"><div class="card stat"><span>Hourly sensor rows</span><strong>${report.rows.toLocaleString('en')}</strong><small>8 virtual profiles · 440 days each</small></div><div class="card stat"><span>Evaluation</span><strong>6 horizons</strong><small>1 to 72 hours ahead</small></div><div class="card stat"><span>Models</span><strong>Linear + ridge</strong><small>Best model selected on validation MAE</small></div></div>
    <section class="card page-card"><div class="lower-heading"><div><h2>Holdout evaluation</h2><p>Chronological train, validation and test splits. Metrics shown below are test results.</p></div>${button('download-metrics','Evaluation JSON','download','secondary')}</div>
      <div class="filter-row lab-filters"><label>Parameter <select id="lab-metric">${speciesOptions(TARGETS.includes(metric)?metric:'pm25',TARGETS)}</select></label>
      <label>Horizon <select id="lab-horizon">${HORIZONS.map(hours=>`<option value="${hours}" ${hours===horizon?'selected':''}>${hours}h</option>`).join('')}</select></label></div>
      <div id="lab-metrics"></div>
    </section>
    <div class="lower-grid"><section class="card lower-card"><h2>Actual vs. predicted PM2.5</h2><p>24h test samples · x = synthetic target, y = model prediction</p><div id="scatter" class="chart"></div></section><section class="card lower-card"><h2>Feature importance</h2><p>Absolute standardized coefficients for the selected parameter at 24h.</p><div id="feature-list"></div></section></div>
    <section class="card page-card"><h2>Methods & downloads</h2><p>Direct models use observation lags at 0, 1 and 24 hours plus known synthetic weather and scenario inputs. Future target measurements are withheld. The 90% interval is calibrated from validation residuals. Results describe the simulator and do not establish performance on actual campus measurements.</p>
      <div class="wrap-buttons">${button('download-training','Training CSV','download','primary')}${button('download-history','Sensor history CSV','download','secondary')}${button('download-forecast','Predictions CSV','download','secondary')}</div>
    </section>
  </main>`;
}
function settingsView(){
  return `<main class="main-width page"><div class="dashboard-title">${basicTitle('PREFERENCES','Settings','Manage appearance, installation and the virtual sensor network.')}</div><section class="card page-card settings-card">
    <div><div><h2>Appearance</h2><p>Switch between the light and dark dashboard.</p></div>${button('theme',theme==='dark'?'Light mode':'Dark mode',theme==='dark'?'sun':'moon','secondary')}</div>
    <div><div><h2>Map quality</h2><p>Shadows and high resolution rendering.</p></div><label class="setting-toggle"><input id="toggle-quality" type="checkbox" ${layers.quality?'checked':''}> High quality</label></div>
    <div><div><h2>Application installation</h2><p>Open in its own window and use the offline demo after the assets have cached.</p></div>${button('install','Install app','download','secondary')}</div>
    <div><div><h2>Data and privacy</h2><p>Sensor placements are saved in this browser. The demo sends synthetic inputs to the backend only when it is available.</p></div>${button('reset-sensors','Reset sensor network','rotate-ccw','secondary')}</div>
    <div><div><h2>Simulation engine</h2><p id="engine-description">${e(backendMode)}</p></div>${apiUrl?`<a class="button secondary" href="${e(apiUrl)}/docs" target="_blank" rel="noopener">API reference ${icon('arrow-up-right',14)}</a>`:''}</div>
  </section></main>`;
}

function readModel(sensor,hours,t=scenarioStart()) {
  return {horizon:hours,t:t+hours,...predict(model,t,hours,sensor,scenario)};
}
function forecastSet(sensor) {
  if(latestForecast?.signature===forecastSignature(sensor))return latestForecast.data;
  return HORIZONS.map(hours=>readModel(sensor,hours));
}
function atTime(sensor,t=simulationHour(),conditionsUsed=scenario) {
  const now=scenarioStart();
  if(t<=now)return reading(t,sensor,conditionsUsed);
  const elapsed=t-now;
  const [next]=HORIZONS.filter(value=>value>=elapsed);
  const previous=[0,...HORIZONS].filter(value=>value<elapsed).at(-1);
  const estimates=conditionsUsed===scenario?forecastSet(sensor):HORIZONS.map(hours=>({horizon:hours,...predict(model,now,hours,sensor,conditionsUsed)}));
  const later=estimates.find(item=>item.horizon===(next??72)).values;
  if(elapsed>=72||elapsed===next)return later;
  const earlier=previous===0?reading(now,sensor,conditionsUsed):estimates.find(item=>item.horizon===previous).values;
  const share=(elapsed-previous)/(next-previous);
  return Object.fromEntries(Object.keys(later).map(key=>[key,earlier[key]+(later[key]-earlier[key])*share]));
}
function forecastSignature(sensor) {
  return sensor?JSON.stringify([sensor.id,sensor.context,sensor.x,sensor.z,scenarioStart(),scenario]):'';
}
function cleanSensor({id,x,z,context,enabled}){return {id,name:id,x,z,context,enabled};}
let pendingForecast;
function requestForecast(){
  clearTimeout(pendingForecast);
  if(!backend||!getSensor()?.enabled)return;
  const sensor=getSensor(), signature=forecastSignature(sensor);
  if(latestForecast?.signature===signature)return;
  const run=++forecastNonce;
  pendingForecast=setTimeout(async()=>{
    try {
      const result=await fetch(backend+'/api/forecast',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sensor:cleanSensor(sensor),t:scenarioStart(),scenario,horizons:HORIZONS}),
        signal:AbortSignal.timeout(6000)});
      if(!result.ok)throw Error('Forecast request failed');
      const data=await result.json();
      if(run!==forecastNonce||signature!==forecastSignature(getSensor()))return;
      latestForecast={signature,data};
      if(route==='forecast')fillForecast();
      if(route==='overview'||route==='campus'||route==='scenarios')refresh(false);
    }catch{
      if(run===forecastNonce){backend=null;backendMode='Browser model';setConnection();}
    }
  },180);
}
async function connect() {
  if(!apiUrl||!navigator.onLine){backend=null;backendMode=navigator.onLine?'Browser model':'Offline browser model';setConnection();return;}
  try {
    const response=await fetch(apiUrl+'/api/health',{signal:AbortSignal.timeout(7000),cache:'no-store'});
    const status=response.ok&&await response.json();
    if(!acceptsBackend(status,model.id))throw Error('Incompatible API');
    backend=apiUrl;backendMode='Online backend';requestForecast();
  } catch {
    backend=null;backendMode='Browser model';
  }
  setConnection();
}
function setConnection() {
  const desc=document.querySelector('#engine-description');
  if(desc)desc.textContent=backendMode;
  fillSummary();
}
function setTheme() {
  document.documentElement.dataset.theme=theme;
  document.querySelector('meta[name=theme-color]').content=theme==='dark'?'#161c19':'#f6f7f1';
  const action=document.querySelector('.top-actions [data-action=theme]');
  if(action) {
    const label=theme==='dark'?'Switch to light mode':'Switch to dark mode';
    action.title=label;action.setAttribute('aria-label',label);
    action.innerHTML=icon(theme==='dark'?'sun':'moon');
  }
}
function drawSensor(container,sensor,compact=false,hours=horizon) {
  if(!container)return;
  if(!sensor||!sensor.enabled){container.textContent='Select an active sensor to view its chart.';return;}
  const t=scenarioStart(), forecast=forecastSet(sensor).filter(item=>item.horizon<=hours);
  const past=history(t,sensor,compact?12:24,scenario);
  const datasets=[{points:past.map(item=>[item.t,item.values[metric]])},
    {points:[[t,past.at(-1).values[metric]],...forecast.map(item=>[item.t,item.values[metric]])],className:'chart-forecast',dots:!compact}];
  const start=past.at(-1).values[metric];
  const interval=[[t,start,start],...forecast.map(item=>[item.t,...item.intervals[metric]])];
  const compared=sensors.find(item=>item.id===comparison&&item.enabled&&item.id!==sensor.id);
  if(compared&&!compact) {
    const other=history(t,compared,24,scenario);
    datasets.push({points:[...other.map(item=>[item.t,item.values[metric]]),...forecastSet(compared).filter(item=>item.horizon<=hours).map(item=>[item.t,item.values[metric]])],className:'chart-compare'});
  }
  timeChart(container,datasets,{
    now:t,compact,height:compact?135:256,ticks:compact?4:6,interval,cursor:compact?simulationHour():null,
    unit:unit(metric),label:`${METRICS[metric][0]} at ${sensor.name}. Simulated history and model forecasts.`,
    labels:compact?[[t-12,'−12h'],[t,'Now'],[t+12,'+12h'],[t+24,'+24h']]:[[t-24,'−24h'],[t-12,'−12h'],[t,'Now'],[t+Math.ceil(hours/2),`+${Math.ceil(hours/2)}h`],[t+hours,`+${hours}h`]].filter((entry,i,arr)=>i===0||entry[0]!==arr[i-1][0]),
    formatX:value=>dateLabel(Math.round(value)),
  });
}
function fillForecast() {
  const intro=document.querySelector('#forecast-intro');
  if(!intro)return;
  const sensor=getSensor();
  const active=sensor?.enabled;
  if(active) {
    const set=forecastSet(sensor);
    const last=set.find(item=>item.horizon===horizon);
    const before=reading(scenarioStart(),sensor,scenario)[metric];
    const delta=last.values[metric]-before;
    intro.innerHTML=`<div><h2>${e(METRICS[metric][0])} at ${e(sensor.name)}</h2><p>The model estimates ${valueLabel(last.values[metric])} ${e(unit(metric))} in ${horizon}h, ${Math.abs(delta)<.05?'roughly the same as now':`${fmt.format(Math.abs(delta))} ${e(unit(metric))} ${delta>0?'above':'below'} now`}.</p></div><span class="detail-tag">${e(latestForecast?.signature===forecastSignature(sensor)&&backend?'ONLINE INFERENCE':'BROWSER INFERENCE')}</span>`;
    document.querySelector('#forecast-points').innerHTML=set.map(item=>`<button data-action="horizon" data-value="${item.horizon}" class="forecast-point ${item.horizon===horizon?'chosen':''}"><span>+${item.horizon}h</span><strong>${valueLabel(item.values[metric])} <small>${e(unit(metric))}</small></strong></button>`).join('');
  } else {
    intro.innerHTML='<div><h2>No active sensor selected</h2><p>Choose an online virtual sensor to see its forecast.</p></div>';
    document.querySelector('#forecast-points').textContent='No forecast available.';
  }
  document.querySelector('#compare-key').hidden=!sensors.some(item=>item.id===comparison&&item.enabled&&item.id!==selected);
  drawSensor(document.querySelector('#forecast-chart'),sensor);
  fillSummary();
}
function fillLab(){
  const target=document.querySelector('#lab-metric')?.value??'pm25';
  const table=document.querySelector('#lab-metrics');
  if(!table)return;
  const hours=Number(document.querySelector('#lab-horizon').value);
  const record=report.metrics[hours][target];
  table.innerHTML=`<div class="table-wrap"><table><thead><tr><th>Model</th><th>MAE</th><th>RMSE</th><th>R²</th></tr></thead><tbody>${Object.entries(record.models).map(([name,value])=>`<tr><th scope="row">${name} ${name===record.selected?'<span class="model-choice">Selected</span>':''}</th><td>${value.mae.toFixed(3)}</td><td>${value.rmse.toFixed(3)}</td><td>${value.r2.toFixed(3)}</td></tr>`).join('')}</tbody></table></div><p class="lab-foot">${record.testSamples.toLocaleString('en')} holdout forecasts · Observed interval coverage ${fmt.format(record.intervalCoverage*100)}% · MAE / RMSE in ${e(unit(target))}</p>`;
  const features=report.importance[target],largest=features[0][1];
  document.querySelector('#feature-list').innerHTML=features.map(([name,value])=>`<div class="importance"><span>${e(name)}</span><meter min="0" max="${largest}" value="${value}">${value}</meter><small>${value.toFixed(2)}</small></div>`).join('');
}
function fillSummary(){
  const holder=document.querySelector('#summary-pills');
  if(!holder)return;
  const active=sensors.filter(sensor=>sensor.enabled);
  const index=active.length?active.reduce((sum,sensor)=>sum+atTime(sensor).aqi,0)/active.length:0;
  const state=active.length?index<50?'Low':index<75?'Moderate':'Elevated':'No active sensors';
  holder.innerHTML=`<div class="summary-pill"><span class="summary-icon sage">${icon('wind',17)}</span><div><span>Campus air quality</span><strong>${state}${active.length?` <small>· ${Math.round(index)} AQI</small>`:''}</strong></div></div>
    <div class="summary-pill"><span class="summary-icon mint">${icon('radio',17)}</span><div><span>Virtual sensors</span><strong>${active.length} <small>of ${sensors.length} active</small></strong></div></div>
    <div class="summary-pill model-pill" title="Forecast engine"><span class="dot ${backend?'enabled':'muted'}"></span>${e(backendMode)}</div>`;
}
function refreshInspector(){
  const panel=document.querySelector('#sensor-detail');
  if(!panel)return;
  const readingsOpen=panel.querySelector('.readings')?.open;
  const select=document.querySelector('#active-sensor');
  select.innerHTML=sensorOptions(selected,true).replace('>None<','>Select a sensor<');
  document.querySelector('#network-count').textContent=`${sensors.filter(item=>item.enabled).length} active`;
  panel.innerHTML=inspectCard(getSensor());
  if(readingsOpen&&panel.querySelector('.readings'))panel.querySelector('.readings').open=true;
  drawSensor(document.querySelector('#sensor-chart'),getSensor(),true,24);
}
function marker(sensor) {
  const button=document.createElement('button');
  button.type='button';
  button.className=`sensor-marker ${sensor.id===selected&&!selectedBuilding?'selected':''} ${sensor.enabled?'':'disabled'}`;
  button.title=sensor.name;
  button.setAttribute('aria-label',`Select sensor ${sensor.name}`);
  button.dataset.action='select-sensor';
  button.dataset.id=sensor.id;
  const values=atTime(sensor);
  const selectedMarker=sensor.id===selected&&!selectedBuilding;
  button.innerHTML=`<span class="marker-stem"></span><span class="marker-halo">${icon('radio',16)}</span>${selectedMarker?`<span class="marker-value">${valueLabel(values[metric])} <small>${e(unit(metric))}</small></span>`:''}`;
  if(placement)button.tabIndex=-1;
  return button;
}
function renderMapData(){
  if(!scene)return;
  const active=sensors.filter(sensor=>sensor.enabled&&(metric==='co2'||sensor.context!=='indoor'));
  const overlaySensors=metric==='co2'?active.filter(sensor=>sensor.context!=='indoor'):active;
  scene.entries(layers.markers?sensors:[],layers.labels);
  scene.heat(layers.heat?overlaySensors.map(sensor=>({x:sensor.x,z:sensor.z,value:atTime(sensor)[metric]})):[],metric,layers.opacity);
  const legend=document.querySelector('#heat-legend');
  const [lo,hi]=metricRange(metric);
  legend.hidden=!layers.heat;
  legend.innerHTML=`<div class="legend-heading"><strong>${e(METRICS[metric][0])}</strong> <span>${e(unit(metric))}</span></div><div class="legend-scale"></div><div class="legend-labels"><span>${lo}</span><span>${Math.round((hi+lo)/2)}</span><span>${hi}+</span></div>`;
  const wind=document.querySelector('#wind-badge'), weather=conditions(simulationHour(),scenario);
  wind.hidden=!(layers.wind||route==='scenarios');
  const direction=((Math.round(weather.turn)%360)+360)%360;
  wind.innerHTML=`<span class="wind-arrow" style="transform:rotate(${(direction+180)%360}deg)">↑</span>${fmt.format(weather.wind)} m/s · from ${direction}°`;
}
function renderTime(){
  const target=document.querySelector('#time-stamp');
  if(!target)return;
  const period=timeOffset===0?'Simulation now':timeOffset<0?'Simulated history':'Model forecast';
  target.textContent=`${dateLabel(simulationHour())} UTC · ${period}`;
  const range=document.querySelector('#timeline');
  range.value=timeOffset;
  range.setAttribute('aria-valuetext',`${dateLabel(simulationHour())} UTC, ${period}`);
  range.style.setProperty('--progress',`${(timeOffset+168)/240*100}%`);
  const control=document.querySelector('[data-action=play]');
  control.innerHTML=icon(playing?'pause':'play',16);
  control.title=playing?'Pause timeline':'Play timeline';
  control.setAttribute('aria-label',control.title);
  document.querySelector('#speed').value=speed;
}
function renderNetwork(){
  const holder=document.querySelector('#network-grid');
  if(!holder)return;
  holder.innerHTML=sensors.length?sensors.map(sensor=>`<button type="button" class="network-sensor ${sensor.id===selected?'chosen':''}" data-action="select-sensor" data-id="${e(sensor.id)}"><span class="dot ${sensor.enabled?'enabled':'paused'}"></span><span><strong>${e(sensor.name)}</strong><small>${e(sensor.id)} · ${e(CONTEXTS[sensor.context][0])}</small></span>${icon('arrow-up-right',14)}</button>`).join(''):'<p>No virtual sensors added.</p>';
}
function renderAlerts(){
  const target=document.querySelector('#alerts');
  if(!target)return;
  const active=sensors.filter(item=>item.enabled);
  const worst=active.map(sensor=>({sensor,values:atTime(sensor)})).sort((a,b)=>b.values.aqi-a.values.aqi)[0];
  const weather=conditions(simulationHour(),scenario);
  const message=!worst?'Enable a virtual sensor to see air quality alerts.':worst.values.aqi>=50?`Elevated demo AQI near ${worst.sensor.name}.`:'No elevated demo AQI at active sensors.';
  target.innerHTML=`<div class="alert-line"><span class="summary-icon ${worst?.values.aqi>=50?'warn':'sage'}">${icon(worst?.values.aqi>=50?'triangle-alert':'check',17)}</span><div><strong>${e(message)}</strong><span>Simulation clock · ${dateLabel(simulationHour())} UTC</span></div></div>
  <div class="alert-line"><span class="summary-icon mint">${icon(weather.rain>0.2?'cloud-rain':'wind',17)}</span><div><strong>${fmt.format(weather.temperature)} °C · ${fmt.format(weather.humidity)}% humidity</strong><span>${fmt.format(weather.wind)} m/s wind · ${fmt.format(weather.rain)} mm/h rain</span></div></div>`;
}
function renderScenario(){
  const holder=document.querySelector('#scenario-results');
  if(!holder)return;
  const active=sensors.filter(sensor=>sensor.enabled);
  if(!active.length){holder.textContent='Add or enable a sensor to compare a scenario.';return;}
  const avg=condition=>active.reduce((sum,sensor)=>sum+atTime(sensor,simulationHour(),condition)[metric],0)/active.length;
  const base=avg(BASE), next=avg(scenario), delta=next-base;
  holder.innerHTML=`<div class="compare-values"><div><span>Baseline</span><strong>${valueLabel(base)} <small>${e(unit(metric))}</small></strong></div><div><span>Scenario</span><strong>${valueLabel(next)} <small>${e(unit(metric))}</small></strong></div><div><span>Difference</span><strong>${delta>0?'+':''}${valueLabel(delta)} <small>${e(unit(metric))}</small></strong></div></div><div id="scenario-chart" class="chart"></div><div class="chart-key"><span><i class="compare"></i>Baseline</span><span><i class="dashed"></i>Scenario forecast</span></div>`;
  const summary=document.querySelector('#scenario-baseline');
  summary.innerHTML=`<span>${METRICS[metric][0]} vs. normal</span><strong>${delta>0?'+':''}${valueLabel(delta)} ${e(unit(metric))}</strong>`;
  const sensor=getSensor()?.enabled?getSensor():active[0];
  const t=scenarioStart();
  const make=inputs=>[[t,reading(t,sensor,inputs)[metric]],...HORIZONS.filter(h=>h<=24).map(h=>[t+h,predict(model,t,h,sensor,inputs).values[metric]])];
  timeChart(document.querySelector('#scenario-chart'),[{points:make(BASE),className:'chart-compare'},{points:make(scenario),className:'chart-forecast'}],
    {height:133, unit:unit(metric),label:`Baseline and scenario comparison for ${sensor.name}. Baseline shown blue.`,formatX:x=>`+${Math.round(x-t)}h`});
}
function refresh(sync=true){
  fillSummary();
  renderTime();
  renderNetwork();
  refreshInspector();
  renderMapData();
  renderAlerts();
  renderScenario();
  if(sync)requestForecast();
}
function paintPlacement(){
  const stage=document.querySelector('#map-stage'), banner=document.querySelector('#placement-banner');
  if(!banner)return;
  stage.classList.toggle('placing',!!placement);
  banner.hidden=!placement;
  if(placement) banner.innerHTML=`<span>${icon('locate-fixed',16)} Select a location for ${placement.type==='move'?'this sensor':'the new sensor'}</span>${button('keyboard-place','Enter coordinates','keyboard','plain')}${iconButton('cancel-place','Cancel placement','x')}`;
}
function mount() {
  const next=slug();
  const changed=next!==route;
  if(changed){
    const wasScenario=route==='scenarios';
    route=next;
    if(wasScenario&&route!=='scenarios')scenario={...BASE};
    if(route==='scenarios'&&!wasScenario)scenario={...BASE,...PRESETS[preset]};
    stopPlayback();
    placement=null;
    selectedBuilding=null;
  }
  scene?.destroy();
  splash?.destroy();
  scene=null;splash=null;
  app.innerHTML=header()+(route==='home'?landing():route==='forecast'?forecastView():route==='lab'?labView():route==='settings'?settingsView():overview());
  setTheme();
  if(route==='home') {
    splash=makeCampus(document.querySelector('#landing-map'),campus,{interactive:false});
    if(!reducedMotion)splash.zoom(1.05);
    return;
  }
  if(route==='forecast'){fillForecast();requestForecast();return;}
  if(route==='lab'){fillLab();scatterChart(document.querySelector('#scatter'),report.samples);return;}
  if(route==='settings')return;
  scene=makeCampus(document.querySelector('#map-canvas'),campus,{interactive:true,marker,isPlacing:()=>!!placement,onPlace,onBuilding});
  document.querySelector('#map-mode').innerHTML=`${icon('layers',13)} ${scene.mode} CAMPUS`;
  scene.quality(layers.quality);
  if(displayMode==='top')scene.reset('top',true);
  refresh();
}
function onBuilding(feature) {
  if(placement)return;
  selectedBuilding=feature;
  scene.focus(...feature.anchor,feature.height??0);
  refreshInspector();
  if(route==='scenarios')notify(feature.name);
  renderMapData();
}
function selectSensor(id,focus=true){
  if(placement||!sensors.some(sensor=>sensor.id===id))return;
  selected=id;
  selectedBuilding=null;
  const sensor=getSensor();
  if(scene&&focus)scene.focus(sensor.x,sensor.z);
  if(route==='forecast'){fillForecast();requestForecast();}
  else refresh();
}
function startPlace(type) {
  if(type==='add'&&sensors.length>=32){notify('The network supports up to 32 virtual sensors.');return;}
  if(type==='move'&&!getSensor())return;
  placement={type,id:selected};
  paintPlacement();
  renderMapData();
}
function onPlace(x,z) {
  if(!placement)return;
  const context=contextAt(x,z,geographic);
  const fixed=value=>Math.round(value*100)/100;
  const point={x:fixed(x),z:fixed(z)};
  if(placement.type==='add') {
    const numbers=sensors.map(sensor=>Number(sensor.id.split('-').at(-1))).filter(Number.isFinite);
    const id=`SPORE-${String(Math.max(8,...numbers)+1).padStart(2,'0')}`;
    const sensor={id,name:`Virtual sensor ${id.slice(6)}`,...point,context,battery:100,signal:88,enabled:true};
    sensors=[...sensors,sensor];
    selected=id;
    selectedBuilding=null;
    scene.focus(x,z);
    showSensorForm();
    notify('Virtual sensor added');
  } else {
    sensors=sensors.map(sensor=>sensor.id===placement.id?{...sensor,...point,context:sensor.context==='indoor'?'indoor':context}:sensor);
    scene.focus(x,z);
    notify('Sensor moved and its local profile updated');
  }
  placement=null;
  save(storageKey,sensors);
  paintPlacement();refresh();
}
function showDialog(title,body,wide=false){
  dialog.classList.toggle('wide',wide);
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${title}</h2>${iconButton('close-dialog','Close','x')}</div>${body}`;
  if(!dialog.open)dialog.showModal();
}
function showSensorForm(){
  const sensor=getSensor();
  if(!sensor)return;
  const {origin,scale}=campus.spore;
  const lon=origin[0]+sensor.x/scale[0],lat=origin[1]-sensor.z/scale[1];
  showDialog('Configure virtual sensor',`<form id="sensor-form" class="dialog-fields"><label>Name<input name="name" required maxlength="54" value="${e(sensor.name)}"></label>
    <label>Environment<select name="context">${Object.entries(CONTEXTS).map(([key,[label]])=>`<option value="${key}" ${key===sensor.context?'selected':''}>${e(label)}</option>`).join('')}</select></label>
    <label class="checkbox"><input type="checkbox" name="enabled" ${sensor.enabled?'checked':''}> Sensor online</label>
    <p class="coordinates">${lat.toFixed(6)}° N, ${lon.toFixed(6)}° E</p><div class="dialog-actions">${button('remove-sensor','Remove sensor','trash-2','danger')}<button class="button primary" type="submit">${icon('check',16)} Save sensor</button></div>
  </form>`);
}
function showKeyboardPlacement(){
  const {origin,scale,extent}=campus.spore;
  const [x0,z0,x1,z1]=extent;
  const current=getSensor();
  const x=current?.x??0,z=current?.z??0;
  const label=placement.type==='add'?'Add sensor by coordinates':'Move sensor by coordinates';
  keyboardPlacement={origin,scale,extent};
  showDialog(label,`<form id="placement-form" class="dialog-fields"><p>Enter a WGS84 position inside the map extent.</p>
    <label>Latitude<input required name="lat" type="number" step="any" min="${origin[1]-z1/scale[1]}" max="${origin[1]-z0/scale[1]}" value="${(origin[1]-z/scale[1]).toFixed(6)}"></label>
    <label>Longitude<input required name="lon" type="number" step="any" min="${origin[0]+x0/scale[0]}" max="${origin[0]+x1/scale[0]}" value="${(origin[0]+x/scale[0]).toFixed(6)}"></label>
    <div class="dialog-actions"><button type="submit" class="button primary">${icon('check',16)} Set location</button></div></form>`);
}
function stopPlayback(){playing=false;clearInterval(timer);}
function play() {
  if(playing){stopPlayback();renderTime();return;}
  if(timeOffset>=72)timeOffset=-24;
  playing=true;
  timer=setInterval(()=>{
    if(timeOffset>=72){stopPlayback();renderTime();return;}
    timeOffset=Math.min(72,timeOffset+1);
    refresh(false);
  },900/speed);
  renderTime();
}
function applyPreset(name){
  preset=name;
  scenario={...BASE,...PRESETS[name]};
  timeOffset=0;
  document.querySelector('#inspector').innerHTML=scenarioPanel();
  refresh();
}
function csv(name,rows){
  const cell=value=>`"${String(value).replace(/"/g,'""')}"`;
  download(name,rows.map(row=>row.map(cell).join(',')).join('\n')+'\n','text/csv');
}
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=Object.assign(document.createElement('a'),{href:url,download:name});
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function trainingDownload() {
  const worker=new Worker(new URL('./training-worker.js', import.meta.url),{type:'module'});
  notify('Preparing 84,480 synthetic rows…');
  worker.onmessage=({data})=>{
    download('spore-synthetic-training.csv',data,'text/csv');
    worker.terminate();
    notify('Synthetic training data exported');
  };
  worker.onerror=()=>{worker.terminate();notify('Training export could not be generated. Try again.');};
}
async function install() {
  if(installing){
    await installing.prompt();
    await installing.userChoice;
    installing=null;return;
  }
  showDialog('Install SPORE',`<div class="dialog-fields"><p>Open the browser menu and look for Install app or Add to Dock. On iPhone or iPad, open the Share menu in Safari and select Add to Home Screen.</p><p>Open the demo online once so the app and campus assets can be cached for offline use.</p></div>`);
}
function info(){
  showDialog('Explore SPORE',`<div class="dialog-fields onboarding"><div>${icon('map',22)}<p><strong>Explore</strong><br>Drag to rotate, scroll to zoom, or use the map controls. The Campus view shows the landmark and virtual sensor controls.</p></div><div>${icon('radio',22)}<p><strong>Place sensors</strong><br>Select a marker to see readings. Use Add sensor or Move to change the network.</p></div><div>${icon('sliders-horizontal',22)}<p><strong>Compare conditions</strong><br>Change weather or traffic in Scenarios and review forecasts in AI Lab.</p></div><p>Independent educational demonstration. All readings and weather are simulated. No physical devices or institutional endorsement are implied.</p>${route==='home'?'<a class="button primary" href="#overview" data-action="close-dialog">Launch demo '+icon('arrow-right',16)+'</a>':''}</div>`);
}
function clearBuilding(){selectedBuilding=null;scene?.clearFocus();refresh();}
function setLayers(){
  save('spore-layers',layers);
  renderMapData();
}
function openTimeJump(){
  const t=simulationHour();
  showDialog('Jump to a simulation time',`<form id="time-form" class="dialog-fields"><label>Simulation time (UTC)<input name="time" type="datetime-local" step="3600" required min="${timestamp(scenarioStart()-168).slice(0,16)}" max="${timestamp(scenarioStart()+72).slice(0,16)}" value="${timestamp(t).slice(0,16)}"></label><div class="dialog-actions"><button class="button primary" type="submit">Set time</button></div></form>`);
}
const actions={
  theme(){theme=theme==='dark'?'light':'dark';save('spore-theme',theme);setTheme();if(route==='settings')mount();},
  info, install,
  'close-dialog'(){dialog.close();},
  'select-sensor'(element){selectSensor(element.dataset.id);},
  'clear-building':clearBuilding,
  'open-forecast'(){location.hash='forecast';},
  add(){startPlace('add');}, move(){startPlace('move');}, configure:showSensorForm,
  'keyboard-place':showKeyboardPlacement,
  'cancel-place'(){placement=null;paintPlacement();renderMapData();},
  'remove-sensor'(){
    const sensor=getSensor();
    if(!sensor)return;
    showDialog('Remove this virtual sensor?',`<div class="dialog-fields"><p>${e(sensor.name)} will be removed from this browser’s network.</p><div class="dialog-actions">${button('configure','Back','','secondary')}${button('confirm-remove','Remove sensor','trash-2','danger')}</div></div>`);
  },
  'confirm-remove'(){
    sensors=sensors.filter(sensor=>sensor.id!==selected);
    selected=sensors[0]?.id;
    dialog.close();save(storageKey,sensors);refresh();notify('Sensor removed');
  },
  'reset-sensors'(){showDialog('Reset the sensor network?',`<div class="dialog-fields"><p>Restore the eight default virtual sensors and discard sensor changes made in this browser.</p><div class="dialog-actions">${button('close-dialog','Cancel','','secondary')}${button('confirm-reset','Reset network','rotate-ccw','danger')}</div></div>`);},
  'confirm-reset'(){
    sensors=structuredClone(defaultSensors);selected=sensors[0].id;save(storageKey,sensors);
    dialog.close();notify('Default sensor network restored');
  },
  'reset-scenario'(){applyPreset('Normal School Day');},
  'zoom-in'(){scene?.zoom(1.23);}, 'zoom-out'(){scene?.zoom(.813);},
  'top-view'(){displayMode=displayMode==='iso'?'top':'iso';scene?.reset(displayMode);},
  'reset-camera'(){displayMode='iso';scene?.reset();scene?.clearFocus();},
  async fullscreen(){
    try {if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('#map-stage').requestFullscreen();}
    catch{notify('Fullscreen is unavailable in this browser.');}
  },
  current(){timeOffset=0;stopPlayback();refresh();},
  'jump-time':openTimeJump, play,
  horizon(element){
    horizon=Number(element.dataset.value);document.querySelector('#forecast-horizon').value=horizon;fillForecast();
  },
  'download-metrics'(){download('spore-model-evaluation.json',JSON.stringify(report,null,2),'application/json');},
  'download-history'(){
    const sensor=getSensor();
    if(!sensor){notify('Select a sensor to export its history.');return;}
    csv('spore-sensor-history.csv', [['timestamp_utc','sensor_id',...Object.keys(METRICS)],...history(scenarioStart(),sensor,168,scenario).map(item=>[timestamp(item.t),sensor.id,...Object.keys(METRICS).map(key=>item.values[key].toFixed(4))])]);
  },
  'download-forecast'(){
    const sensor=getSensor();
    if(!sensor){notify('Select a sensor to export its forecast.');return;}
    const keys=Object.keys(METRICS);
    csv('spore-model-forecast.csv', [['timestamp_utc','sensor_id','horizon_hours',...keys.flatMap(key=>[key,key+'_lower',key+'_upper'])],...forecastSet(sensor).map(item=>[timestamp(item.t),sensor.id,item.horizon,...keys.flatMap(key=>[item.values[key],...item.intervals[key]].map(value=>value.toFixed(4)))])]);
  },
  'download-training':trainingDownload,
  'apply-update'(){activeWorker?.postMessage({type:'SKIP_WAITING'});},
};
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');
  if(button)actions[button.dataset.action]?.(button);
});
document.addEventListener('change',event=>{
  const target=event.target;
  const {id,value,checked}=target;
  if(id==='active-sensor'||id==='forecast-sensor'){
    if(value)selectSensor(value);
    else {selected=undefined;if(route==='forecast')fillForecast();else refresh();}
  }
  if(id==='map-metric'||id==='forecast-metric'){metric=value;if(route==='forecast')fillForecast();else refresh(false);}
  if(id==='compare-sensor'){comparison=value;fillForecast();}
  if(id==='forecast-horizon'){horizon=Number(value);fillForecast();}
  if(id==='lab-metric'||id==='lab-horizon'){metric=document.querySelector('#lab-metric').value;horizon=Number(document.querySelector('#lab-horizon').value);fillLab();}
  if(id==='scenario-preset')applyPreset(value);
  if(id==='speed'){speed=Number(value);if(playing){stopPlayback();play();}}
  const layer={'toggle-heat':'heat','toggle-labels':'labels','toggle-wind':'wind','toggle-markers':'markers','toggle-quality':'quality'}[id];
  if(layer){layers[layer]=checked;setLayers();scene?.quality(layers.quality);}
});
document.addEventListener('input',event=>{
  const control=event.target;
  if(control.id==='timeline'){timeOffset=Number(control.value);refresh(false);}
  if(control.id==='heat-opacity'){layers.opacity=Number(control.value);setLayers();}
  if(control.dataset.scenario){
    const key=control.dataset.scenario;
    scenario={...scenario,[key]:Number(control.value)};
    preset='Custom Scenario';
    document.querySelector('#scenario-preset').value=preset;
    document.querySelector('#out-'+key).textContent=fmt.format(scenario[key])+SLIDERS.find(item=>item[0]===key)[5];
    refresh();
  }
});
document.addEventListener('submit',event=>{
  const form=event.target;
  const fields=new FormData(form);
  if(form.id==='sensor-form'){
    event.preventDefault();
    const name=String(fields.get('name')).trim();
    if(!name){notify('Enter a sensor name.');return;}
    sensors=sensors.map(sensor=>sensor.id===selected?{...sensor,name,context:fields.get('context'),enabled:fields.has('enabled')}:sensor);
    save(storageKey,sensors);dialog.close();refresh();notify('Sensor settings saved');
  }
  if(form.id==='placement-form'&&keyboardPlacement){
    event.preventDefault();
    const {origin,scale}=keyboardPlacement;
    const x=(Number(fields.get('lon'))-origin[0])*scale[0],z=(origin[1]-Number(fields.get('lat')))*scale[1];
    dialog.close();onPlace(x,z);
  }
  if(form.id==='time-form'){
    event.preventDefault();
    timeOffset=Math.round((Date.parse(fields.get('time')+'Z')-ORIGIN_TIME)/3600000)-scenarioStart();
    timeOffset=Math.max(-168,Math.min(72,timeOffset));
    stopPlayback();dialog.close();refresh();
  }
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&placement&&!dialog.open)actions['cancel-place']();
});
window.addEventListener('hashchange',()=>{mount();window.scrollTo(0,0);});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installing=event;});
window.addEventListener('appinstalled',()=>{installing=null;notify('SPORE has been installed');});
window.addEventListener('online',connect);
window.addEventListener('offline',()=>{backend=null;latestForecast=null;backendMode='Offline browser model';setConnection();});
if(import.meta.env.PROD&&'serviceWorker' in navigator) {
  const firstLoad=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js').then(registration=>{
    function update(worker){
      activeWorker=worker;
      showDialog('SPORE update available',`<div class="dialog-fields"><p>A new version is ready. Your saved sensor network will be kept.</p><div class="dialog-actions">${button('close-dialog','Later','','secondary')}${button('apply-update','Update now','rotate-ccw','primary')}</div></div>`);
    }
    if(registration.waiting)update(registration.waiting);
    registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',event=>{
      if(event.target.state==='installed'&&navigator.serviceWorker.controller)update(event.target);
    }));
  }).catch(()=>notify('Offline access could not be enabled in this browser.'));
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(firstLoad)location.reload();});
}
mount();
fetch('./api-config.json',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(config=>{
  apiUrl=deploymentUrl(config)??apiUrl;
  connect();
}).catch(connect);
setInterval(()=>{if(!backend)connect();},90000);
