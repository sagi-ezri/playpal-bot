const cfg = window.APP_CONFIG || {};

const cityLabel = document.getElementById('cityLabel');
const ideasEl = document.getElementById('ideas');
const refreshBtn = document.getElementById('refreshBtn');
const shareBtn = document.getElementById('shareBtn');
const preferenceSel = document.getElementById('preference');

cityLabel.textContent = cfg.homeCity ? `Location: ${cfg.homeCity} (${cfg.homeLat}, ${cfg.homeLon})` : '';

refreshBtn.addEventListener('click', () => run());
shareBtn.addEventListener('click', copyShareLink);
preferenceSel.addEventListener('change', () => run());

async function run(){
  setLoading(true);
  try{
    const [weather, places] = await Promise.all([
      fetchWeather(),
      fetchPlaces()
    ]);
    const recs = recommend(weather, places, preferenceSel.value);
    render(recs, weather);
  }catch(e){
    ideasEl.innerHTML = `<div class="card"><h3>Error</h3><p>${escapeHtml(e?.message||String(e))}</p></div>`;
  }finally{
    setLoading(false);
  }
}

function setLoading(is){
  refreshBtn.disabled = !!is;
  refreshBtn.textContent = is ? 'Loading…' : 'Refresh Ideas';
}

async function fetchWeather(){
  if(!cfg.openWeatherApiKey) throw new Error('Missing OpenWeather API key in config.js');
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${cfg.homeLat}&lon=${cfg.homeLon}&appid=${cfg.openWeatherApiKey}&units=metric`;
  const res = await fetch(url);
  if(!res.ok) throw new Error('Weather fetch failed');
  const data = await res.json();
  const byDay = new Map();
  for(const item of data.list||[]){
    const dt = item.dt_txt;
    const day = dt.slice(0,10);
    const hour = Number(dt.slice(11,13));
    const cur = byDay.get(day) || { tempsDay:[], tempsEve:[], desc:item.weather?.[0]?.description||'', icon:item.weather?.[0]?.icon||'', rain:0 };
    const temp = item.main?.temp||0;
    if(hour>=10 && hour<=16) cur.tempsDay.push(temp);
    if(hour>=17 && hour<=21) cur.tempsEve.push(temp);
    cur.rain += item.rain?.['3h']||0;
    cur.desc = item.weather?.[0]?.description || cur.desc;
    cur.icon = item.weather?.[0]?.icon || cur.icon;
    byDay.set(day, cur);
  }
  const resDays = [...byDay.entries()].map(([date,agg])=>({
    date,
    tempDayC: avg(agg.tempsDay),
    tempEveC: avg(agg.tempsEve),
    description: agg.desc,
    icon: agg.icon,
    rainMm: Number(agg.rain.toFixed(1))
  })).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4);
  return resDays;
}

async function fetchPlaces(){
  if(!cfg.googleMapsApiKey) return defaultIdeas();
  const radius=15000; const types=['park','tourist_attraction','museum','aquarium','zoo'];
  const results=[];
  for(const type of types){
    const url=`https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${cfg.homeLat},${cfg.homeLon}&radius=${radius}&type=${type}&key=${cfg.googleMapsApiKey}`;
    try{
      const res=await fetch(url);
      if(!res.ok) continue;
      const data=await res.json();
      for(const p of data.results||[]){
        results.push({ name:p.name, address:p.vicinity, when:'Hours vary', url:p.website, source:'google' });
      }
      if(results.length>=10) break;
    }catch{}
  }
  return results.length?results.slice(0,10):defaultIdeas();
}

function defaultIdeas(){
  return [
    { name:'Nearby national park picnic', when:'Weekend', source:'default' },
    { name:'Beach sand games', when:'Warm afternoon', source:'default' },
    { name:'Children museum', when:'Hot/Rainy day', source:'default' },
    { name:'Short bike trail', when:'Mild day', source:'default' },
  ];
}

function recommend(weather, events, preference){
  const weekend = weather.filter(w=>{ const d=new Date(w.date).getDay(); return d===5||d===6; });
  const good = weekend.filter(w => (isFinite(w.tempDayC)? w.tempDayC<33 : true) && (w.rainMm||0)<2);
  const hot = weekend.filter(w => isFinite(w.tempDayC) && w.tempDayC>=33);
  const rainy = weekend.filter(w => (w.rainMm||0)>=2);
  let recs=[];
  if(good.length){
    recs.push(...events.slice(0,3).map(e=>({title:e.name, reason:'Nice weather — enjoy outside'})));
  }
  if(hot.length){
    recs.push({title:'Pool/Beach early', reason:'Hot — water or shade'});
    recs.push({title:'Air-conditioned museum', reason:'Escape the heat'});
  }
  if(rainy.length){
    recs.push({title:'Home activities: board games/baking', reason:'Rainy — stay comfy at home'});
    recs.push({title:'Indoor trampoline/gymboree', reason:'Burn energy indoors'});
  }
  if(!recs.length){
    recs.push(...events.slice(0,3).map(e=>({title:e.name, reason:'Good for any weather'})));
  }
  if(preference==='indoor'){
    recs = recs.filter(o=>/museum|indoor|home|cinema|library/i.test(o.title+o.reason))||recs;
  }else if(preference==='outdoor'){
    recs = recs.filter(o=>/park|beach|trail|bike|outdoor|picnic/i.test(o.title+o.reason))||recs;
  }
  return recs.slice(0,6);
}

function render(recs, weather){
  const weatherBadges = weather.map(w=>{
    const d=new Date(w.date);
    const label=d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
    const temp=isFinite(w.tempDayC)? `${w.tempDayC}°C` : '?';
    return `<span class="badge">${label}: ${temp}${w.rainMm?`, ${w.rainMm}mm`:''}</span>`;
  }).join(' ');
  const cards = recs.map(r=>`
    <div class="card">
      <h3>${escapeHtml(r.title)}</h3>
      <div class="meta">${weatherBadges}</div>
      <p>${escapeHtml(r.reason)}</p>
    </div>
  `).join('');
  ideasEl.innerHTML = cards || '<div class="card"><h3>No ideas</h3><p>Try changing preference or refresh.</p></div>';
}

function copyShareLink(){
  const url = new URL(window.location.href);
  url.searchParams.set('pref', preferenceSel.value||'');
  navigator.clipboard.writeText(url.toString()).then(()=>{
    shareBtn.textContent='Link copied!'; setTimeout(()=>shareBtn.textContent='Copy Shareable Link',1500);
  });
}

function avg(arr){ if(!arr.length) return NaN; return Math.round((arr.reduce((a,b)=>a+b,0)/arr.length)*10)/10; }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c])); }

// Init preference from URL
const initPref = new URLSearchParams(window.location.search).get('pref')||'';
if(initPref) preferenceSel.value = initPref;
run();


