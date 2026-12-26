/* Shared pieces: words, drawings, sound, clock */
const COLS = ['#1D56DB', '#BF4208', '#6B2FA0', '#1A7A42', '#D02670'];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('kinara:' + k)); } catch (e) { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem('kinara:' + k) : localStorage.setItem('kinara:' + k, JSON.stringify(v)); } catch (e) {} }
};
const UI = {
  lang: store.get('lang') ?? Math.max(0, ['en', 'fr', 'sw'].indexOf((navigator.language || 'en').slice(0, 2))),
  sound: store.get('sound') ?? true, offset: 0
};
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/* words, with the values escaped */
const t = (k, ...a) => TEXT[k][UI.lang].replace(/\{(\d)\}/g, (_, i) => esc(a[i])).replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const themeName = i => esc(THEMES[i][UI.lang + 1]);
const themeCol = i => THEMES[i][0];
const now = () => Date.now() + UI.offset;
const b = (act, label, cls = '', extra = '') => `<button data-a="${act}" class="${cls}" ${extra}>${label}</button>`;
const pressed = v => `aria-pressed="${!!v}"`;

const fl = (x, y, lit, cls = '') => lit
  ? `<g transform="translate(${x} ${y})"><g class="${cls}" style="animation-delay:-${x % 7 / 5}s"><path d="M4 0C2 13 17 20 15 35A15 14 0 0 1 -15 35C-16 22 -1 17 4 0Z" fill="#FFC83D"/><path d="M1 24C1 30 8 33 7 40A7 6.5 0 0 1 -7 40C-7 33 0 31 1 24Z" fill="#E4571B"/></g></g>`
  : `<path transform="translate(${x} ${y})" d="M4 0C2 13 17 20 15 35A15 14 0 0 1 -15 35C-16 22 -1 17 4 0Z" fill="#fff" fill-opacity=".24"/>`;
const flames = (n, of = 3) => `<svg viewBox="0 0 ${of * 36} 50" role="img" aria-label="${n}/${of}">${[...Array(of)].map((_, i) => fl(18 + 36 * i, 0, i < n)).join('')}</svg>`;
const flame1 = lit => `<svg viewBox="0 0 34 50" aria-hidden="true">${fl(17, 0, lit)}</svg>`;
/* the lampstand: one flame per player */
function lampstand(ps, names = true) {
  const xs = [40, 80, 120, 160, 200], seats = [...Array(5)].map((_, i) => ps[i]);
  const cut = s => s.length > 7 ? s.slice(0, 6) + '…' : s;
  return `<svg class="lampart" viewBox="0 0 240 ${names ? 232 : 222}" role="img" aria-label="Kinara">
  <g fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"><path d="M40 84A80 80 0 0 0 200 84M80 84A40 40 0 0 0 160 84M120 84V206M76 212H164M29 77H51M69 77H91M109 77H131M149 77H171M189 77H211"/></g>
  ${xs.map((x, i) => fl(x, 16, seats[i] && !seats[i].out, 'flick') + (names && seats[i] ? `<text x="${x}" y="11">${esc(cut(seats[i].name))}</text>` : '')).join('')}</svg>`;
}
const chips = (G, me) => {
  const w = GAME.who(G);
  return `<div class="chips">${G.ps.map(p => `<div class="chip ${p.out ? 'off' : G.safe.includes(p.id) ? 'thru' : ''} ${p.id === w ? 'on' : ''}" style="background:${COLS[p.col]}"><span>${esc(p.name)}</span><b>${p.out ? '·' : p.score}</b></div>`).join('')}</div>`;
};
const clock = tm => tm ? `<div class="clock" data-at="${tm.at}" data-ms="${tm.ms}" data-stop="${tm.stop || 0}">${Math.ceil(tm.ms / 1000)}</div><div class="bar"><i data-bar></i></div>` : '';

/* sound and voice */
let ac = null;
const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {} };
function tone(f, at, len, type = 'square', vol = .2) {
  if (!ac || !UI.sound) return;
  const o = ac.createOscillator(), v = ac.createGain(), s = ac.currentTime + at;
  o.type = type; o.frequency.value = f; v.gain.setValueAtTime(vol, s); v.gain.exponentialRampToValueAtTime(.001, s + len);
  o.connect(v).connect(ac.destination); o.start(s); o.stop(s + len);
}
const NOTE = [392, 523, 659, 784, 988];
const SFX = {
  buzz: c => { tone(NOTE[c] || 440, 0, .16); tone((NOTE[c] || 440) * 1.5, .12, .45); },
  right: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, k * .09, .35, 'triangle', .35)),
  wrong: () => tone(150, 0, .55, 'sawtooth', .2),
  open: () => tone(880, 0, .12, 'triangle', .3),
  end: () => { tone(330, 0, .2); tone(247, .22, .5); },
  out: () => [440, 349, 262].forEach((f, k) => tone(f, k * .25, .5, 'triangle', .3)),
  champ: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, k) => tone(f, k * .14, .5, 'triangle', .35)),
  tick: () => tone(1000, 0, .04, 'sine', .12)
};
function say(text) {
  if (!UI.sound || !window.speechSynthesis) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text + '!'); u.lang = UI.lang === 1 ? 'fr-FR' : 'en-US'; u.pitch = 1.1; speechSynthesis.speak(u); } catch (e) {}
}
function cheer(name, k) {
  const box = document.querySelector('.cheers'), e = document.createElement('b');
  e.textContent = (name ? name + ': ' : '') + TEXT[k][UI.lang]; e.style.left = 8 + Math.random() * 50 + '%';
  box.append(e); setTimeout(() => e.remove(), 2600);
}

/* keep the screen on while playing */
async function awake() { try { await navigator.wakeLock?.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });

/* one loop moves every clock and arms the buzzer at the same instant on all phones */
let rang = null;
(function loop() {
  document.querySelectorAll('.clock').forEach(c => {
    const at = +c.dataset.at, ms = +c.dataset.ms, stop = +c.dataset.stop, gone = (stop || now()) - at, leftMs = Math.max(0, ms - gone);
    const txt = stop ? (leftMs / 1000).toFixed(1) : String(Math.min(ms / 1000, Math.ceil(leftMs / 1000)));
    if (c.textContent !== txt) { c.textContent = txt; if (!stop && leftMs > 0 && leftMs <= 5000 && window.IS_HOST) SFX.tick(); }
    c.classList.toggle('end', leftMs <= 5000);
    const bar = c.parentElement.querySelector('[data-bar]'); if (bar) bar.style.transform = `scaleX(${Math.min(1, leftMs / ms)})`;
    if (!leftMs && !stop && rang !== at) { rang = at; if (now() - at < ms + 1500) { if (window.IS_HOST) SFX.end(); navigator.vibrate?.(150); } }
  });
  const z = document.querySelector('.buzz[data-open]');
  if (z) { const on = now() >= +z.dataset.open; if (on !== z.classList.contains('armed') && !z.classList.contains('sent')) { z.classList.toggle('armed', on); z.textContent = t(on ? 'buzz' : 'hold'); if (on) navigator.vibrate?.(40); } }
  requestAnimationFrame(loop);
})();

/* draw only when something changed, and keep the focus */
let last = '';
function paint(html) {
  if (html === last) return; last = html;
  const f = document.activeElement?.dataset?.a, s = document.querySelector('.stage')?.scrollTop;
  app.innerHTML = html;
  if (f) [...app.querySelectorAll('[data-a]')].find(e => e.dataset.a === f)?.focus({ preventScroll: true });
}
const langBar = () => `<div class="langs" role="group" aria-label="${t('lang')}">${['English', 'Français', 'Kiswahili'].map((n, i) => b('lang:' + i, n, '', pressed(UI.lang === i))).join('')}</div>`;
