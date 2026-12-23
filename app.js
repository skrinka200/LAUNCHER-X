'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ln_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ln_' + k, JSON.stringify(v)); return true; } catch { alert('Úložiště je plné.'); return false; } }
};
const state = {
  apps: store.get('apps', [
    ['📞','Telefon','tel:'],['✉️','SMS','sms:'],['📧','E-mail','mailto:'],['🗺️','Mapy','https://maps.google.com'],
    ['▶️','YouTube','https://youtube.com'],['💬','WhatsApp','https://wa.me/'],['🎵','Spotify','https://open.spotify.com'],['🔎','Google','https://google.com']
  ].map(([icon, name, url]) => ({ id: uid(), icon, name, url }))),
  events: store.get('events', []),
  notes: store.get('notes', []),
  notifs: store.get('notifs', []),
  coins: store.get('coins', ['bitcoin','ethereum','solana','ripple','cardano','dogecoin']),
  alerts: store.get('alerts', {}),
  cur: store.get('cur', 'CZK'),
  market: store.get('market', null),
  settings: store.get('settings', { name: '', lock: true })
};
const save = k => store.set(k, state[k]);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

const svg = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
// Výchozí emoji se kreslí jako čárové ikony, vlastní emoji se zobrazí černobíle.
const ICONS = {
  '📞': 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2',
  '✉️': 'M4 5h16v11H9l-5 4V5M8 9h8M8 12h5',
  '📧': 'M3 6h18v12H3zM3 7l9 7 9-7',
  '🗺️': 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  '▶️': 'M3 5h18v14H3zM10 9l5 3-5 3z',
  '💬': 'M21 12a9 9 0 0 1-13 8l-5 1 1.5-4.5A9 9 0 1 1 21 12',
  '🎵': 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  '🔎': 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16 16l5 5'
};
const PENCIL = 'M4 20l1-4L16 5l3 3L8 19l-4 1M14 7l3 3';
const PICTURE = 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M9 9h.01';
const COINS = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9 8h4a2 2 0 0 1 0 4H9h5a2 2 0 0 1 0 4H9V8M11 6v2M11 16v2';

/* ---------- dialog ---------- */
function dialog(title, fields, { onSave, onDelete, extra = '' } = {}) {
  const f = $('#dlgForm');
  f.innerHTML = `<h2>${esc(title)}</h2>` + fields.map(x => `<label>${esc(x.label)}${
    x.type === 'textarea' ? `<textarea name="${x.name}">${esc(x.value)}</textarea>`
    : `<input name="${x.name}" type="${x.type || 'text'}" value="${esc(x.value)}" ${x.required ? 'required' : ''} ${x.type === 'number' ? 'step="any" min="0"' : ''}>`
  }</label>`).join('') + extra + `<div class="row between">
    ${onDelete ? '<button type="button" class="btn ghost down" data-del>Smazat</button>' : '<span></span>'}
    <div class="row"><button type="button" class="btn ghost" data-close>Zavřít</button>${onSave ? '<button class="btn">Uložit</button>' : ''}</div></div>`;
  f.onsubmit = () => onSave?.(Object.fromEntries(new FormData(f)));
  f.querySelector('[data-close]').onclick = () => $('#dlg').close();
  const del = f.querySelector('[data-del]');
  if (del) del.onclick = () => { if (confirm('Opravdu smazat?')) { onDelete(); $('#dlg').close(); } };
  $('#dlg').showModal();
}

/* ---------- hodiny + odemykání ---------- */
function tick() {
  const n = new Date();
  $$('.time').forEach(e => e.textContent = n.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }));
  $$('.date').forEach(e => e.textContent = n.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' }));
  const h = n.getHours();
  $('#greet').textContent = (h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý den' : 'Dobrý večer') + (state.settings.name ? ', ' + state.settings.name : '');
  checkReminders(n);
}
const lock = $('#lock');
let startY = null, dy = 0, hiddenAt = 0;
function setLocked(on) {
  lock.classList.add('anim');
  lock.classList.toggle('gone', on === false);
  lock.style.transform = '';
  if (on) $('#knob').style.transform = '';
  $('#pages').inert = on; $('#gear').inert = on; $('#dots').inert = on;
}
// Odemyká se posuvníkem doprava nebo přejetím nahoru.
const knob = $('#knob'), slider = $('#slider');
const maxSlide = () => slider.clientWidth - knob.offsetWidth - 10;
let startX = 0, dx = 0, onKnob = false;
lock.addEventListener('pointerdown', e => {
  startX = e.clientX; startY = e.clientY; dx = dy = 0; onKnob = knob.contains(e.target);
  lock.classList.remove('anim'); knob.style.transition = ''; lock.setPointerCapture(e.pointerId);
});
lock.addEventListener('pointermove', e => {
  if (startY === null) return;
  if (onKnob) { dx = Math.max(0, Math.min(maxSlide(), e.clientX - startX)); knob.style.transform = `translateX(${dx}px)`; }
  dy = Math.min(0, e.clientY - startY);
  if (dx > -dy) return void (lock.style.transform = '');
  lock.style.transform = `translateY(${dy}px)`;
});
const endSwipe = e => {
  if (startY === null) return;
  startY = null;
  const open = e.type === 'pointerup' && ((onKnob && dx > maxSlide() * .7) || (-dy > dx && -dy > innerHeight * .2));
  setLocked(!open);
  if (!open) { knob.style.transition = 'transform .25s'; knob.style.transform = ''; }
  dx = dy = 0;
};
lock.addEventListener('pointerup', endSwipe);
lock.addEventListener('pointercancel', endSwipe);
knob.addEventListener('keydown', e => { if (e.key === 'Enter') setLocked(false); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else { if (state.settings.lock && hiddenAt && Date.now() - hiddenAt > 30000) setLocked(true); tick(); loadMarket(); }
});

/* ---------- stránky ---------- */
const pages = $('#pages');
const goTo = i => pages.scrollTo({ left: i * pages.clientWidth, behavior: 'smooth' });
$$('.page').forEach((p, i) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', p.dataset.name);
  b.onclick = () => goTo(i);
  $('#dots').append(b);
});
const markDot = () => {
  const i = Math.round(pages.scrollLeft / pages.clientWidth);
  $$('#dots button').forEach((b, j) => b.classList.toggle('on', i === j));
};
pages.addEventListener('scroll', markDot, { passive: true });

/* ---------- aplikace ---------- */
const safeUrl = u => /^\s*(javascript|data|vbscript):/i.test(u) ? '' : /^[a-z][a-z0-9+.-]*:|^\.{0,2}\//i.test(u) ? u.trim() : 'https://' + u.trim();
function editApp(a) {
  dialog(a ? 'Upravit aplikaci' : 'Nová aplikace', [
    { name: 'name', label: 'Název', value: a?.name, required: true },
    { name: 'url', label: 'Adresa (web nebo odkaz jako tel:, mailto:)', value: a?.url, required: true },
    { name: 'icon', label: 'Ikona (emoji)', value: a?.icon || '⭐' }
  ], {
    onSave: v => {
      v.url = safeUrl(v.url);
      if (!v.url) return alert('Tento typ adresy nejde použít.');
      a ? Object.assign(a, v) : state.apps.push({ id: uid(), ...v });
      save('apps'); renderApps();
    },
    onDelete: a && (() => { state.apps = state.apps.filter(x => x !== a); save('apps'); renderApps(); })
  });
}
function appButton(a) {
  const b = document.createElement('button');
  b.className = 'app';
  b.innerHTML = `<i>${ICONS[a.icon] ? svg(ICONS[a.icon]) : `<b>${esc(a.icon)}</b>`}</i><span>${esc(a.name)}</span>`;
  let timer, long = false, x = 0, y = 0;
  const cancel = () => clearTimeout(timer);
  b.onpointerdown = e => { long = false; x = e.clientX; y = e.clientY; timer = setTimeout(() => { long = true; editApp(a); }, 550); };
  b.onpointermove = e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel(); };
  b.onpointerup = b.onpointercancel = cancel;
  b.oncontextmenu = e => { e.preventDefault(); cancel(); if (!long) { long = true; editApp(a); } };
  b.onclick = () => {
    if (long) return;
    const url = safeUrl(a.url);
    /^https?:/i.test(url) ? window.open(url, '_blank', 'noopener') : location.href = url;
  };
  return b;
}
function renderApps() {
  $('#apps').replaceChildren(...state.apps.map(appButton));
  $('#dock').replaceChildren(...state.apps.slice(0, 4).map(appButton));
}
$('#addApp').onclick = () => editApp();
$('#search').onsubmit = e => {
  e.preventDefault();
  const q = e.target.querySelector('input').value.trim();
  if (q) window.open('https://www.google.com/search?q=' + encodeURIComponent(q), '_blank', 'noopener');
};

/* ---------- kalendář ---------- */
let month = new Date(); month.setDate(1);
let selected = ymd(new Date());
const eventTime = e => new Date(`${e.date}T${e.time || '23:59'}`).getTime();
function editEvent(ev) {
  dialog(ev ? 'Upravit událost' : 'Nová událost', [
    { name: 'title', label: 'Název', value: ev?.title, required: true },
    { name: 'date', label: 'Datum', type: 'date', value: ev?.date || selected, required: true },
    { name: 'time', label: 'Čas (s časem přijde připomínka)', type: 'time', value: ev?.time }
  ], {
    onSave: v => {
      if (ev) Object.assign(ev, v, { done: false }); else state.events.push({ id: uid(), ...v });
      selected = v.date; month = new Date(v.date + 'T12:00'); month.setDate(1);
      save('events'); renderCalendar();
    },
    onDelete: ev && (() => { state.events = state.events.filter(x => x !== ev); save('events'); renderCalendar(); })
  });
}
function renderCalendar() {
  $('#monthName').textContent = month.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' });
  const cal = $('#cal'), y = month.getFullYear(), m = month.getMonth();
  cal.innerHTML = ['Po','Út','St','Čt','Pá','So','Ne'].map(d => `<small>${d}</small>`).join('') + '<span></span>'.repeat((month.getDay() + 6) % 7);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
    const key = ymd(new Date(y, m, d)), b = document.createElement('button');
    b.textContent = d;
    b.className = [key === ymd(new Date()) && 'today', key === selected && 'sel', state.events.some(e => e.date === key) && 'has'].filter(Boolean).join(' ');
    b.onclick = () => { selected = key; renderCalendar(); };
    cal.append(b);
  }
  const list = state.events.filter(e => e.date === selected).sort((a, b) => eventTime(a) - eventTime(b));
  $('#events').replaceChildren(...list.map(e => item(`<b>${esc(e.title)}</b><div class="muted small">${esc(e.time || 'celý den')}</div>`, () => editEvent(e))));
  if (!list.length) $('#events').innerHTML = '<p class="muted center">Na tento den nic není.</p>';
  const next = state.events.filter(e => eventTime(e) >= Date.now()).sort((a, b) => eventTime(a) - eventTime(b))[0];
  const text = next ? `<div class="muted small">Další událost</div><b>${esc(next.title)}</b> · ${new Date(eventTime(next)).toLocaleDateString('cs-CZ')} ${esc(next.time)}` : '';
  $('#nextEvent').innerHTML = text;
  $('#lockInfo').innerHTML = text;
}
function item(html, onclick) {
  const b = document.createElement('button');
  b.className = 'glass card item'; b.innerHTML = html; b.onclick = onclick;
  return b;
}
$('#prevM').onclick = () => { month.setMonth(month.getMonth() - 1); renderCalendar(); };
$('#nextM').onclick = () => { month.setMonth(month.getMonth() + 1); renderCalendar(); };
$('#addEvent').onclick = () => editEvent();
$('#nextEvent').onclick = () => goTo(2);

/* ---------- poznámky ---------- */
function editNote(n) {
  dialog(n ? 'Poznámka' : 'Nová poznámka', [
    { name: 'title', label: 'Nadpis', value: n?.title },
    { name: 'text', label: 'Text', type: 'textarea', value: n?.text }
  ], {
    onSave: v => {
      if (!v.title.trim() && !v.text.trim()) return;
      if (n) Object.assign(n, v, { at: Date.now() }); else state.notes.push({ id: uid(), at: Date.now(), ...v });
      save('notes'); renderNotes();
    },
    onDelete: n && (() => { state.notes = state.notes.filter(x => x !== n); save('notes'); renderNotes(); })
  });
}
function renderNotes() {
  const list = [...state.notes].sort((a, b) => b.at - a.at);
  $('#notes').replaceChildren(...list.map(n => item(`<b>${esc(n.title || 'Bez nadpisu')}</b><p class="muted">${esc(n.text)}</p>`, () => editNote(n))));
  if (!list.length) $('#notes').innerHTML = '<p class="muted center">Zatím žádné poznámky.</p>';
}
$('#addNote').onclick = () => editNote();

/* ---------- oznámení ---------- */
function notify(title, body) {
  state.notifs.unshift({ title, body, at: Date.now() });
  state.notifs = state.notifs.slice(0, 50);
  save('notifs'); renderNotifs();
  if ('Notification' in window && Notification.permission === 'granted')
    navigator.serviceWorker?.ready.then(r => r.showNotification(title, { body, icon: 'icons/icon-192.png' }));
}
function renderNotifs() {
  $('#notifs').innerHTML = state.notifs.map(n => `<div class="glass card"><b>${esc(n.title)}</b><div>${esc(n.body)}</div><div class="muted small">${new Date(n.at).toLocaleString('cs-CZ')}</div></div>`).join('')
    || '<p class="muted center">Žádná oznámení.<br><small>Objeví se tu připomínky z kalendáře a cenová upozornění.</small></p>';
  $('#allowNotif').hidden = !('Notification' in window) || Notification.permission !== 'default';
}
$('#allowNotif').onclick = async () => { await Notification.requestPermission(); renderNotifs(); };
$('#clearNotif').onclick = () => { state.notifs = []; save('notifs'); renderNotifs(); };
function checkReminders(now) {
  let changed = false;
  state.events.forEach(e => {
    if (e.time && !e.done && eventTime(e) <= now) {
      e.done = changed = true;
      notify('📅 ' + e.title, `${new Date(eventTime(e)).toLocaleDateString('cs-CZ')} v ${e.time}`);
    }
  });
  if (changed) save('events');
}

/* ---------- crypto ---------- */
const money = v => v == null ? '–' : new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: state.cur, maximumFractionDigits: v < 10 ? 4 : v < 1000 ? 2 : 0 }).format(v);
function spark(a) {
  if (!a?.length) return '<span></span>';
  const min = Math.min(...a), range = Math.max(...a) - min || 1;
  const pts = a.map((v, i) => `${(i / (a.length - 1) * 70).toFixed(1)},${(28 - (v - min) / range * 26).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 70 30"><polyline points="${pts}" fill="none" stroke="var(--${a.at(-1) >= a[0] ? 'up' : 'down'})" stroke-width="1.5"/></svg>`;
}
let loading = false, again = false;
async function loadMarket(force) {
  if (loading) { again ||= force; return; }
  const m = state.market;
  if (!force && m && m.cur === state.cur && Date.now() - m.at < 60000) return;
  if (!state.coins.length) return renderCoins();
  loading = true; $('#status').textContent = 'Načítám…';
  const cur = state.cur;
  try {
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=${cur.toLowerCase()}&ids=${state.coins.map(encodeURIComponent).join(',')}&sparkline=true&price_change_percentage=24h`);
    if (!r.ok) throw new Error(r.status);
    state.market = { cur, at: Date.now(), list: await r.json() };
    save('market'); renderCoins(); checkAlerts();
  } catch {
    renderCoins();
    $('#status').textContent = 'Ceny se nepodařilo načíst (offline nebo limit CoinGecko). ' + $('#status').textContent;
  }
  loading = false;
  if (again) { again = false; loadMarket(true); }
}
function checkAlerts() {
  state.market.list.forEach(c => {
    const a = state.alerts[c.id];
    if (!a || a.cur !== state.market.cur) return;
    if (a.above && c.current_price >= a.above) { notify(`🚀 ${c.name} nad ${money(a.above)}`, 'Aktuálně ' + money(c.current_price)); delete a.above; }
    if (a.below && c.current_price <= a.below) { notify(`🔻 ${c.name} pod ${money(a.below)}`, 'Aktuálně ' + money(c.current_price)); delete a.below; }
  });
  save('alerts');
}
function coinDialog(c) {
  const a = state.alerts[c.id]?.cur === state.cur ? state.alerts[c.id] : {};
  dialog(`${c.name}: upozornění (${state.cur})`, [
    { name: 'above', label: 'Upozornit, když cena stoupne nad', type: 'number', value: a.above },
    { name: 'below', label: 'Upozornit, když cena klesne pod', type: 'number', value: a.below }
  ], {
    onSave: v => { state.alerts[c.id] = { cur: state.cur, above: +v.above || undefined, below: +v.below || undefined }; save('alerts'); checkAlerts(); },
    onDelete: () => { state.coins = state.coins.filter(x => x !== c.id); delete state.alerts[c.id]; save('coins'); save('alerts'); renderCoins(); },
    extra: '<p class="muted small">„Smazat“ odebere minci ze seznamu.</p>'
  });
}
function renderCoins() {
  const m = state.market?.cur === state.cur ? state.market : null;
  const list = (m?.list || []).filter(c => state.coins.includes(c.id));
  $('#coins').replaceChildren(...list.map(c => {
    const p = c.price_change_percentage_24h;
    const b = item(`<div class="coin"><img src="${esc(c.image)}" alt=""><div><b>${esc(c.symbol.toUpperCase())}</b><div class="muted small">${esc(c.name)}</div></div>${spark(c.sparkline_in_7d?.price)}<div class="price">${money(c.current_price)}<div class="small ${p >= 0 ? 'up' : 'down'}">${p == null ? '–' : (p >= 0 ? '+' : '') + p.toFixed(2) + ' %'}</div></div></div>`, () => coinDialog(c));
    return b;
  }));
  $('#status').textContent = m ? 'Aktualizováno ' + new Date(m.at).toLocaleTimeString('cs-CZ') + ' · graf 7 dní' : '';
  $('#miniCrypto').innerHTML = list.slice(0, 3).map(c => `<div class="row between"><b>${esc(c.symbol.toUpperCase())}</b><span>${money(c.current_price)}</span></div>`).join('');
}
$('#cur').value = state.cur;
$('#cur').onchange = e => { state.cur = e.target.value; save('cur'); renderCoins(); loadMarket(true); };
$('#refresh').onclick = () => loadMarket(true);
$('#miniCrypto').onclick = () => goTo(5);
$('#addCoin').onclick = () => dialog('Přidat minci', [{ name: 'id', label: 'ID z CoinGecko (např. litecoin, polkadot, chainlink)', required: true }], {
  onSave: v => { const id = v.id.trim().toLowerCase(); if (id && !state.coins.includes(id)) { state.coins.push(id); save('coins'); loadMarket(true); } }
});

/* ---------- tapeta ---------- */
function applyTheme() {
  const wp = store.get('wallpaper', null);
  $('#wall').style.backgroundImage = wp ? `linear-gradient(#000a,#000c),url("${wp}")` : '';
}
async function setWallpaper(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = img.width * scale; c.height = img.height * scale;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  store.set('wallpaper', c.toDataURL('image/jpeg', .8));
  applyTheme();
}

/* ---------- nastavení ---------- */
const KEYS = ['apps','events','notes','notifs','coins','alerts','cur','settings','wallpaper'];
$('#gear').onclick = () => {
  dialog('Nastavení', [{ name: 'name', label: 'Tvoje jméno (pro pozdrav)', value: state.settings.name }], {
    onSave: v => { state.settings.name = v.name.trim(); state.settings.lock = !!v.lock; save('settings'); tick(); },
    extra: `<label class="row"><span><input type="checkbox" name="lock" ${state.settings.lock ? 'checked' : ''}> Zamykat při návratu (po 30 s)</span></label>
    <div class="section">Přizpůsobení</div>
    <div class="tiles">
      <button type="button" class="glass tile" id="toApps"><span class="round">${svg(PENCIL)}</span>Upravit aplikace</button>
      <button type="button" class="glass tile" id="toCrypto"><span class="round">${svg(COINS)}</span>Crypto mince</button>
      <button type="button" class="glass tile" id="wpReset"><span class="round">${svg(PICTURE)}</span>Výchozí pozadí</button>
    </div>
    <div class="section">Tapeta</div>
    <label class="drop">${svg(PICTURE)}<span id="wpText">Vyber tapetu z telefonu</span><input type="file" accept="image/*" id="wpFile"></label>
    <div class="section">Záloha</div>
    <button type="button" class="btn" id="export">Zálohovat data</button>
    <label>Obnovit ze zálohy<input type="file" accept="application/json,.json" id="importFile"></label>`
  });
  $('#toApps').onclick = () => { $('#dlg').close(); goTo(1); };
  $('#toCrypto').onclick = () => { $('#dlg').close(); goTo(5); };
  $('#wpFile').onchange = e => e.target.files[0] && setWallpaper(e.target.files[0]).then(() => $('#wpText').textContent = 'Tapeta nastavena ✓').catch(() => alert('Obrázek nejde načíst.'));
  $('#wpReset').onclick = () => { localStorage.removeItem('ln_wallpaper'); applyTheme(); };
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(KEYS.map(k => [k, store.get(k, null)])))], { type: 'application/json' }));
    a.download = 'launcher-zaloha.json'; a.click();
  };
  $('#importFile').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(d.apps)) throw 0;
      if (!confirm('Přepsat současná data zálohou?')) return;
      KEYS.forEach(k => d[k] != null && store.set(k, d[k]));
      location.reload();
    } catch { alert('Tohle není platná záloha.'); }
  };
};

/* ---------- start ---------- */
applyTheme(); renderApps(); renderCalendar(); renderNotes(); renderNotifs(); renderCoins(); markDot();
setLocked(true); tick(); loadMarket();
setInterval(tick, 5000);
setInterval(() => !document.hidden && loadMarket(), 90000);
addEventListener('resize', markDot);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js');
