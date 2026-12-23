'use strict';
// Vlastní aplikace launcheru. Každá se vykreslí do #appBody a může vrátit funkci pro úklid.

const appView = $('#appView'), appBody = $('#appBody');
let cleanup = null, openId = null;

/* ---------- úložiště fotek a nahrávek (IndexedDB) ---------- */
const dbReady = () => new Promise((res, rej) => {
  const r = indexedDB.open('launcher', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('media', { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function media(mode, fn) {
  const db = await dbReady();
  return new Promise((res, rej) => {
    const t = db.transaction('media', mode), req = fn(t.objectStore('media'));
    t.oncomplete = () => { db.close(); res(req.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); };
  });
}
const addMedia = (type, blob) => media('readwrite', s => s.put({ id: uid(), type, blob, at: Date.now() }))
  .catch(() => alert('Nepodařilo se uložit, úložiště je možná plné.'));
const listMedia = async type => (await media('readonly', s => s.getAll())).filter(m => m.type === type).sort((a, b) => b.at - a.at);
const delMedia = id => media('readwrite', s => s.delete(id));
const download = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
const stopStream = s => s?.getTracks().forEach(t => t.stop());
const el = html => { appBody.innerHTML = html; return q => appBody.querySelector(q); };
const empty = text => `<p class="muted center">${text}</p>`;

/* ---------- Telefon a Zprávy ---------- */
function phone() {
  const $a = el(`<input id="num" type="tel" class="display" placeholder="Číslo" autocomplete="off">
    <div class="keys">${[...'123456789*0#'].map(k => `<button class="key round-key">${k}</button>`).join('')}</div>
    <div class="row"><button class="btn wide" id="saveC">Uložit kontakt</button><button class="btn wide primary" id="call">Zavolat</button><button class="btn" id="back1">⌫</button></div>
    <div class="section">Kontakty</div><div id="contacts" class="list"></div>`);
  const num = $a('#num');
  appBody.querySelectorAll('.key').forEach(b => b.onclick = () => num.value += b.textContent);
  $a('#back1').onclick = () => num.value = num.value.slice(0, -1);
  const call = n => n && (location.href = 'tel:' + n.replace(/[^\d+*#]/g, '').replace(/#/g, '%23'));
  $a('#call').onclick = () => call(num.value);
  const render = () => {
    const list = store.get('contacts', []).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    $a('#contacts').replaceChildren(...list.map(c => item(`<b>${esc(c.name)}</b><div class="muted small">${esc(c.number)}</div>`, () => edit(c))));
    if (!list.length) $a('#contacts').innerHTML = empty('Zatím žádné kontakty.');
  };
  const edit = c => dialog(c.id ? 'Kontakt' : 'Nový kontakt', [
    { name: 'name', label: 'Jméno', value: c.name, required: true },
    { name: 'number', label: 'Číslo', type: 'tel', value: c.number, required: true }
  ], {
    onSave: v => { store.set('contacts', [...store.get('contacts', []).filter(x => x.id !== c.id), { id: c.id || uid(), ...v }]); render(); },
    onDelete: c.id && (() => { store.set('contacts', store.get('contacts', []).filter(x => x.id !== c.id)); render(); }),
    extra: c.id ? '<button type="button" class="btn primary" id="dlgCall">Zavolat</button>' : ''
  });
  $a('#saveC').onclick = () => edit({ number: num.value });
  $('#dlgForm').onclick = e => { if (e.target.id === 'dlgCall') call($('#dlgForm [name=number]').value); };
  render();
  return () => $('#dlgForm').onclick = null;
}

function messages() {
  const contacts = store.get('contacts', []);
  const $a = el(`<label class="field">Komu (číslo)<input id="to" type="tel" list="cl"></label>
    <datalist id="cl">${contacts.map(c => `<option value="${esc(c.number)}">${esc(c.name)}</option>`).join('')}</datalist>
    <label class="field">Zpráva<textarea id="msg" rows="8"></textarea></label>
    <button class="btn wide primary" id="send">Otevřít v SMS</button>
    <p class="muted small center">Samotné odeslání proběhne v systémové aplikaci telefonu.</p>`);
  $a('#send').onclick = () => {
    const sep = /iP(hone|ad)/.test(navigator.userAgent) ? '&' : '?';
    location.href = `sms:${$a('#to').value.replace(/[^\d+]/g, '')}${sep}body=${encodeURIComponent($a('#msg').value)}`;
  };
}

/* ---------- Kalkulačka ---------- */
function calculate(src) {
  const t = src.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d*\.?\d+\.?|[-+*/%]/g) || [];
  let i = 0;
  const factor = () => {
    if (t[i] === '-') { i++; return -factor(); }
    let v = parseFloat(t[i++]);
    while (t[i] === '%') { i++; v /= 100; }
    return v;
  };
  const term = () => { let v = factor(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * factor() : v / factor(); return v; };
  let v = term();
  while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + term() : v - term();
  return Number.isFinite(v) ? String(+v.toPrecision(12)).replace('.', ',') : 'Chyba';
}
function calculator() {
  const keys = ['C','⌫','%','÷','7','8','9','×','4','5','6','−','1','2','3','+','±','0',',','='];
  const $a = el(`<div class="display" id="out">0</div><div class="keys four">${keys.map(k => `<button class="key${'÷×−+='.includes(k) ? ' primary' : ''}">${k}</button>`).join('')}</div>`);
  let expr = '', done = false;
  appBody.querySelectorAll('.key').forEach(b => b.onclick = () => {
    const k = b.textContent;
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.slice(0, -1);
    else if (k === '=') expr = expr ? calculate(expr) : '';
    else if (k === '±') expr = expr.startsWith('-') ? expr.slice(1) : '-' + expr;
    else {
      if (expr === 'Chyba' || (done && /[\d,]/.test(k))) expr = '';
      expr += k;
    }
    done = k === '=';
    $a('#out').textContent = expr.replace(/-/g, '−') || '0';
    expr = expr.replace(/−/g, '-');
  });
}

/* ---------- Hodiny: stopky a časovač ---------- */
const clockFmt = ms => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600);
  return (h ? h + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
const watch = { start: 0, total: 0, laps: [] };
function timerCheck() {
  const end = store.get('timerEnd', 0);
  if (end && Date.now() >= end) { store.set('timerEnd', 0); navigator.vibrate?.([400, 200, 400]); notify('⏰ Časovač', 'Čas vypršel'); }
}
setInterval(timerCheck, 500);
function clocks() {
  const $a = el(`<div class="section">Stopky</div><div class="display center" id="sw"></div>
    <div class="row"><button class="btn wide" id="lap">Kolo / Nulovat</button><button class="btn wide primary" id="run"></button></div><div id="laps" class="muted center"></div>
    <div class="section">Časovač</div><div class="display center" id="tm"></div>
    <label class="field">Minuty<input id="min" type="number" min="1" value="5"></label>
    <div class="row"><button class="btn wide" id="stop">Zrušit</button><button class="btn wide primary" id="go">Spustit</button></div>`);
  const elapsed = () => watch.total + (watch.start ? Date.now() - watch.start : 0);
  const paint = () => {
    const ms = elapsed();
    $a('#sw').textContent = clockFmt(ms) + ',' + Math.floor(ms % 1000 / 100);
    $a('#run').textContent = watch.start ? 'Stop' : 'Start';
    $a('#laps').innerHTML = watch.laps.map((l, i) => `<div>${watch.laps.length - i}. ${clockFmt(l)}</div>`).join('');
    $a('#tm').textContent = clockFmt(Math.max(0, store.get('timerEnd', 0) - Date.now() + 999));
    if (!store.get('timerEnd', 0)) $a('#tm').textContent = '00:00';
  };
  $a('#run').onclick = () => { if (watch.start) { watch.total = elapsed(); watch.start = 0; } else watch.start = Date.now(); paint(); };
  $a('#lap').onclick = () => { if (watch.start) watch.laps.unshift(elapsed()); else { watch.total = 0; watch.laps = []; } paint(); };
  $a('#go').onclick = () => { const m = +$a('#min').value; if (m > 0) store.set('timerEnd', Date.now() + m * 60000); paint(); };
  $a('#stop').onclick = () => { store.set('timerEnd', 0); paint(); };
  paint();
  const t = setInterval(paint, 100);
  return () => clearInterval(t);
}

/* ---------- Kamera a Svítilna ---------- */
function camera() {
  const $a = el(`<video id="vid" autoplay playsinline muted></video><p class="muted center small" id="msg"></p>
    <div class="row"><button class="btn wide" id="flip">Otočit</button><button class="btn wide primary" id="shot">Vyfotit</button><button class="btn wide" id="gal">Galerie</button></div>`);
  let stream, dead = false, facing = 'environment', turn = 0;
  const start = async () => {
    const mine = ++turn;
    stopStream(stream);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 } } });
      if (dead || mine !== turn) return stopStream(s);
      stream = s; $a('#vid').srcObject = s;
    } catch { $a('#msg').textContent = 'Kamera není dostupná. Povol ji v nastavení prohlížeče.'; }
  };
  $a('#flip').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; start(); };
  $a('#shot').onclick = () => {
    const v = $a('#vid'); if (!v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(async b => { await addMedia('photo', b); if (!dead) $a('#msg').textContent = 'Uloženo do galerie ✓'; }, 'image/jpeg', .9);
  };
  $a('#gal').onclick = () => openApp('gallery');
  start();
  return () => { dead = true; stopStream(stream); };
}
function torch() {
  const $a = el(`<button class="torch" id="t">Zapnout</button><p class="muted center small" id="msg"></p>`);
  let stream, on = false, dead = false, busy = false;
  const off = () => { stopStream(stream); stream = null; on = false; appBody.classList.remove('white'); };
  $a('#t').onclick = async () => {
    if (busy) return;
    if (on) { off(); $a('#t').textContent = 'Zapnout'; $a('#msg').textContent = ''; return; }
    busy = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (dead) return stopStream(s);
      stream = s;
      const track = s.getVideoTracks()[0];
      if (!track.getCapabilities?.().torch) throw 0;
      await track.applyConstraints({ advanced: [{ torch: true }] });
    } catch {
      stopStream(stream);
      if (dead) return;
      appBody.classList.add('white'); $a('#msg').textContent = 'Blesk nejde ovládat, svítí displej.';
    } finally { busy = false; }
    on = true; $a('#t').textContent = 'Vypnout';
  };
  return () => { dead = true; off(); };
}

/* ---------- Galerie ---------- */
function gallery() {
  el(`<div id="grid" class="photos"></div>`);
  let urls = [], dead = false;
  const free = () => urls.splice(0).forEach(URL.revokeObjectURL);
  const render = async () => {
    const list = await listMedia('photo');
    if (dead) return;
    free();
    const grid = appBody.querySelector('#grid');
    grid.replaceChildren(...list.map(m => {
      const b = document.createElement('button'), img = new Image();
      img.src = URL.createObjectURL(m.blob); urls.push(img.src); b.append(img);
      b.onclick = () => view(m, img.src);
      return b;
    }));
    if (!list.length) grid.outerHTML = empty('Žádné fotky. Vyfoť něco kamerou.');
  };
  const view = (m, src) => {
    dialog('Fotka', [], {
      onDelete: async () => { await delMedia(m.id); render(); },
      extra: `<img class="full" src="${src}" alt=""><button type="button" class="btn" id="dl">Stáhnout do telefonu</button>`
    });
    $('#dl').onclick = () => download(m.blob, `foto-${m.at}.jpg`);
  };
  render();
  return () => { dead = true; free(); };
}

/* ---------- Diktafon ---------- */
function recorder() {
  const $a = el(`<div class="display center" id="time">00:00</div><button class="btn wide primary" id="rec">Nahrávat</button><div id="list" class="list"></div>`);
  let rec, stream, timer, urls = [], dead = false, busy = false;
  const render = async () => {
    const list = await listMedia('audio');
    if (dead) return;
    urls.splice(0).forEach(URL.revokeObjectURL);
    $a('#list').replaceChildren(...list.map(m => {
      const d = document.createElement('div');
      d.className = 'glass card';
      urls.push(URL.createObjectURL(m.blob));
      d.innerHTML = `<div class="row between"><span class="small">${new Date(m.at).toLocaleString('cs-CZ')}</span><button class="btn ghost down">Smazat</button></div><audio controls src="${urls.at(-1)}"></audio>`;
      d.querySelector('button').onclick = async () => { if (confirm('Smazat nahrávku?')) { await delMedia(m.id); render(); } };
      return d;
    }));
    if (!list.length) $a('#list').innerHTML = empty('Žádné nahrávky.');
  };
  $a('#rec').onclick = async () => {
    if (rec?.state === 'recording') return rec.stop();
    if (busy) return;
    busy = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (dead) return stopStream(stream);
      const chunks = [], t0 = Date.now();
      rec = new MediaRecorder(stream);
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = async () => {
        clearInterval(timer); stopStream(stream);
        await addMedia('audio', new Blob(chunks, { type: rec.mimeType }));
        if (!dead) { $a('#rec').textContent = 'Nahrávat'; render(); }
      };
      rec.start();
      $a('#rec').textContent = 'Zastavit';
      timer = setInterval(() => $a('#time').textContent = clockFmt(Date.now() - t0), 250);
    } catch { alert('Mikrofon není dostupný.'); }
    finally { busy = false; }
  };
  render();
  return () => { dead = true; if (rec?.state === 'recording') rec.stop(); else stopStream(stream); clearInterval(timer); urls.forEach(URL.revokeObjectURL); };
}

/* ---------- Úkoly ---------- */
function todo() {
  const $a = el(`<form class="row" id="f"><input id="in" class="input" placeholder="Nový úkol" required><button class="btn primary">+</button></form><div id="list" class="list"></div>`);
  let list = store.get('todo', []);
  const render = () => {
    store.set('todo', list);
    $a('#list').replaceChildren(...list.map(t => {
      const d = document.createElement('div');
      d.className = 'glass card row between';
      d.innerHTML = `<label class="row"><input type="checkbox" ${t.done ? 'checked' : ''}><span class="${t.done ? 'done' : ''}">${esc(t.text)}</span></label><button class="btn ghost">✕</button>`;
      d.querySelector('input').onchange = e => { t.done = e.target.checked; render(); };
      d.querySelector('button').onclick = () => { list = list.filter(x => x !== t); render(); };
      return d;
    }));
    if (!list.length) $a('#list').innerHTML = empty('Nic na práci.');
  };
  $a('#f').onsubmit = e => { e.preventDefault(); const text = $a('#in').value.trim(); if (text) list.unshift({ text, done: false }); $a('#in').value = ''; render(); };
  render();
}

/* ---------- Kreslení ---------- */
function draw() {
  const $a = el(`<canvas id="c"></canvas>
    <div class="row"><input type="color" id="col" value="#ffffff" aria-label="Barva"><input type="range" id="w" min="1" max="30" value="4" aria-label="Tloušťka"></div>
    <div class="row"><button class="btn wide" id="clr">Smazat</button><button class="btn wide primary" id="sv">Do galerie</button></div>`);
  const c = $a('#c'), x = c.getContext('2d');
  c.width = c.clientWidth * 2; c.height = c.clientHeight * 2;
  const clear = () => { x.fillStyle = '#151618'; x.fillRect(0, 0, c.width, c.height); };
  clear();
  let last = null;
  const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  const line = (a, b) => { x.strokeStyle = $a('#col').value; x.lineWidth = $a('#w').value * 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); last = pos(e); line(last, last); };
  c.onpointermove = e => { if (!last) return; const p = pos(e); line(last, p); last = p; };
  c.onpointerup = c.onpointercancel = () => last = null;
  $a('#clr').onclick = clear;
  $a('#sv').onclick = () => c.toBlob(async b => { await addMedia('photo', b); $a('#sv').textContent = 'Uloženo ✓'; }, 'image/jpeg', .92);
}

/* ---------- Počasí (Open-Meteo) ---------- */
const sky = c => c === 0 ? 'Jasno' : c <= 3 ? 'Polojasno' : c <= 48 ? 'Mlha' : c <= 67 ? 'Déšť' : c <= 77 ? 'Sníh' : c <= 82 ? 'Přeháňky' : c <= 86 ? 'Sněhové přeháňky' : 'Bouřky';
function weather() {
  const $a = el(`<form class="row" id="f"><input id="city" class="input" placeholder="Město" required><button class="btn primary">Hledat</button></form><div id="out" class="list"></div>`);
  let turn = 0;
  const show = async place => {
    const mine = ++turn;
    $a('#out').innerHTML = empty('Načítám…');
    try {
      const d = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto`)).json();
      if (mine !== turn) return;
      $a('#out').innerHTML = `<div class="glass card center"><b>${esc(place.name)}</b><div class="display center">${Math.round(d.current.temperature_2m)}°</div>${sky(d.current.weather_code)}</div>` +
        d.daily.time.map((day, i) => `<div class="glass card row between"><span>${new Date(day + 'T12:00').toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' })}</span><span class="muted">${sky(d.daily.weather_code[i])}</span><span>${Math.round(d.daily.temperature_2m_max[i])}° / ${Math.round(d.daily.temperature_2m_min[i])}°</span></div>`).join('');
    } catch { if (mine === turn) $a('#out').innerHTML = empty('Počasí se nepodařilo načíst.'); }
  };
  $a('#f').onsubmit = async e => {
    e.preventDefault();
    try {
      const d = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=cs&name=${encodeURIComponent($a('#city').value.trim())}`)).json();
      const p = d.results?.[0];
      if (!p) return void ($a('#out').innerHTML = empty('Město nenalezeno.'));
      const place = { name: p.name, latitude: p.latitude, longitude: p.longitude };
      store.set('place', place); show(place);
    } catch { $a('#out').innerHTML = empty('Jsi offline?'); }
  };
  show(store.get('place', { name: 'Praha', latitude: 50.08, longitude: 14.44 }));
}

/* ---------- Převodník ---------- */
function converter() {
  const U = {
    'Délka': { mm: .001, cm: .01, m: 1, km: 1000, palec: .0254, stopa: .3048, míle: 1609.344 },
    'Hmotnost': { g: .001, dkg: .01, kg: 1, t: 1000, libra: .45359237 },
    'Rychlost': { 'km/h': 1, 'm/s': 3.6, mph: 1.609344, uzel: 1.852 },
    'Objem': { ml: .001, dl: .1, l: 1, 'm³': 1000, galon: 3.785411784 }
  };
  const $a = el(`<label class="field">Veličina<select id="kind">${Object.keys(U).map(k => `<option>${k}</option>`).join('')}</select></label>
    <label class="field">Hodnota<input id="v" type="number" step="any" value="1"></label>
    <div class="row"><select id="from" class="input"></select><span>→</span><select id="to" class="input"></select></div><div class="display center" id="res"></div>`);
  const run = () => {
    const u = U[$a('#kind').value];
    $a('#res').textContent = (+$a('#v').value * u[$a('#from').value] / u[$a('#to').value]).toLocaleString('cs-CZ', { maximumFractionDigits: 6 });
  };
  const fill = () => {
    const names = Object.keys(U[$a('#kind').value]);
    for (const s of ['#from', '#to']) $a(s).innerHTML = names.map(n => `<option>${n}</option>`).join('');
    $a('#to').selectedIndex = 1; run();
  };
  $a('#kind').onchange = fill;
  for (const s of ['#v', '#from', '#to']) $a(s).oninput = run;
  fill();
}

/* ---------- seznam a otevírání ---------- */
const APPS = [
  ['phone', 'Telefon', phone, 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2'],
  ['messages', 'Zprávy', messages, 'M4 5h16v11H9l-5 4V5M8 9h8M8 12h5'],
  ['camera', 'Kamera', camera, 'M3 8h4l2-3h6l2 3h4v11H3zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7'],
  ['gallery', 'Galerie', gallery, 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M9 9h.01'],
  ['calc', 'Kalkulačka', calculator, 'M5 3h14v18H5zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01'],
  ['clock', 'Hodiny', clocks, 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2'],
  ['weather', 'Počasí', weather, 'M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18'],
  ['torch', 'Svítilna', torch, 'M7 3h10v4l-3 4v10h-4V11L7 7zM7 7h10M12 13v2'],
  ['todo', 'Úkoly', todo, 'M4 6l2 2 3-3M4 17l2 2 3-3M12 7h8M12 18h8'],
  ['recorder', 'Diktafon', recorder, 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3M5 12a7 7 0 0 0 14 0M12 19v3'],
  ['draw', 'Kreslení', draw, 'M4 20l1-4L16 5l3 3L8 19l-4 1M14 7l3 3'],
  ['convert', 'Převodník', converter, 'M4 8h14l-3-3M20 16H6l3 3'],
  // zkratky na stránky launcheru
  ['calendar', 'Kalendář', 2, 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5'],
  ['notes', 'Poznámky', 3, 'M6 3h9l4 4v14H6zM9 11h7M9 15h7'],
  ['crypto', 'Crypto', 5, 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9 8h4a2 2 0 0 1 0 4H9h5a2 2 0 0 1 0 4H9V8M11 6v2M11 16v2']
];
function stopApp() {
  cleanup?.(); cleanup = null; openId = null;
  appBody.className = ''; appBody.innerHTML = '';
  appView.hidden = true;
  if ($('#dlg').open) $('#dlg').close();
}
function openApp(id) {
  const [, name, run] = APPS.find(a => a[0] === id);
  if (typeof run === 'number') return goTo(run);
  const wasOpen = openId;
  stopApp();
  openId = id; appView.hidden = false;
  $('#appTitle').textContent = name;
  // tlačítko Zpět v Androidu aplikaci zavře
  if (!wasOpen) history.pushState({ app: true }, '');
  cleanup = run() || null;
}
const closeApp = () => { if (openId) history.back(); };
addEventListener('popstate', stopApp);
$('#appBack').onclick = closeApp;
// po odchodu z launcheru vypnout kameru a mikrofon
document.addEventListener('visibilitychange', () => { if (document.hidden && ['camera', 'torch', 'recorder'].includes(openId)) closeApp(); });

function appButton([id, name, , icon]) {
  const b = document.createElement('button');
  b.className = 'app';
  b.innerHTML = `<i>${svg(icon)}</i><span>${name}</span>`;
  b.onclick = () => openApp(id);
  return b;
}
$('#apps').replaceChildren(...APPS.map(appButton));
$('#dock').replaceChildren(...APPS.slice(0, 4).map(appButton));
$('#search input').oninput = e => {
  const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const q = norm(e.target.value.trim());
  $('#found').replaceChildren(...(q ? APPS.filter(a => norm(a[1]).includes(q)).map(appButton) : []));
};
$('#search').onsubmit = e => { e.preventDefault(); $('#found button')?.click(); };
