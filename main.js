/* Start screen, and one place that receives every tap */
let mode = null, err = '';
const START = {
  form: { code: '', name: store.get('me')?.name || '' },
  draw() {
    document.documentElement.lang = ['en', 'fr', 'sw'][UI.lang];
    const old = store.get('host'), f = START.form;
    paint(`<main class="start">${lampstand([{}, {}, {}, {}, {}], false)}<div><h1>KINARA</h1><p style="text-align:center">${t('tag')}</p></div>
    <form class="stack" id="joinForm"><div><label for="code">${t('code')}</label><input id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(f.code)}"></div>
    <div><label for="name">${t('name')}</label><input id="name" maxlength="16" autocomplete="given-name" value="${esc(f.name)}"></div>
    ${err ? `<p class="err" role="alert">${t(err)}</p>` : ''}<button class="main" type="submit">${t('join')}</button></form>
    ${old ? b('resume', t('resume', old.code), 'line') : ''}${b('host', t('hostIt'), 'line')}${langBar()}</main>`);
  },
  on(a) { wake(); if (a === 'host') go(HOST); if (a === 'resume') go(HOST, store.get('host')); }
};
function go(m, arg) { mode = m; if (m === HOST) document.body.classList.add('ishost'); m.start(arg); }
document.addEventListener('submit', e => {
  e.preventDefault(); wake();
  const code = document.getElementById('code').value.toUpperCase().replace(/[^A-Z]/g, ''), name = document.getElementById('name').value.trim();
  START.form = { code, name }; err = code.length !== 5 ? 'badCode' : !name ? 'badName' : '';
  if (err) { START.draw(); return document.getElementById(code.length !== 5 ? 'code' : 'name').focus(); }
  const was = store.get('me');
  go(PLAYER, was && was.code === code ? { ...was, name } : { id: NET.uid(), code, name, ready: false });
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const [a, x, y] = el.dataset.a.split(':');
  if (a === 'lang') { UI.lang = +x; store.set('lang', UI.lang); if (mode === null) { const c = document.getElementById('code'), n = document.getElementById('name'); START.form = { code: c.value, name: n.value }; } return (mode || START).draw(); }
  (mode || START).on(a, x, y);
});
/* the buzzer reacts to the finger touching, not to its release */
document.addEventListener('pointerdown', e => { if (e.target.closest('[data-buzz]')) { e.preventDefault(); PLAYER.press(); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'addName') HOST.on('add');
  if ((e.key === ' ' || e.key === 'Enter') && mode === PLAYER && !e.repeat && (e.target === document.body || e.target.closest?.('[data-buzz]'))) { e.preventDefault(); PLAYER.press(); }
});
(function boot() {
  const demo = window.KINARA_DEMO, h = location.hash.slice(1).toUpperCase();
  if (demo) return demo === 'host' ? go(HOST) : go(PLAYER, { id: 'demo-' + demo, code: 'DEMOS', name: demo, ready: true });
  const me = store.get('me'), old = store.get('host');
  if (h === 'HOST' && old) return go(HOST, old);
  if (/^[A-Z]{5}$/.test(h)) { if (me?.code === h) return go(PLAYER, me); START.form.code = h; }
  START.draw(); if (START.form.code) document.getElementById('name').focus();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
