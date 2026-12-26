/* A player's phone: a buzzer, a clock and a few buttons. It never decides anything itself. */
const PLAYER = (() => {
  let G = null, net, me, up = false, heard = 0, rtt = 1e9, slide = 0, asked = false, sent = null, lastCheer = 0, tries, failed = false, last$ = '';
  const send = m => net?.send({ ...m, id: me.id });
  const mine = () => GAME.P(G, me.id);
  const nm = id => GAME.P(G, id)?.name ?? '';

  function onMsg(m) {
    heard = Date.now();
    if (m.k === 's') {
      if (G && m.G.v < G.v && G.code === m.G.code && m.G.v > 1 && G.v - m.G.v < 50) return; /* late copy */
      const p = G?.step, st = G?.stage; G = m.G; failed = false; store.set('me', me);
      if (G.step === 'buzzed' && p !== 'buzzed') navigator.vibrate?.(G.ans === me.id ? [120, 60, 240] : 60);
      if (G.stage === 'play' && GAME.who(G) === me.id && last$ !== G.turn + G.step + G.round) navigator.vibrate?.(80);
      last$ = G.turn + G.step + G.round;
      if (st !== G.stage) document.querySelector('.stage')?.scrollTo(0, 0);
      draw();
    } else if (m.k === 'pong' && m.to === me.id) {
      const r = Date.now() - m.t;
      if (r <= rtt + 15) { rtt = r; UI.offset = m.h - (m.t + r / 2); } else rtt += 5;
    } else if (m.k === 'cheer' && m.from !== me.id) cheer(m.name, m.w);
    else if (m.k === 'end') { store.set('me', null); location.replace(location.href.split('#')[0]); }
  }

  const page = (bg, body, foot = '') => `<div class="phone" style="background:${bg}">${chips(G)}<main class="stage">${body}</main><div class="foot">${foot}</div></div>`;
  const topic = () => G.card ? `<div class="topic">${G.card.p ? flames(G.card.p) : ''}<h2>${themeName(G.card.t)}</h2></div>` : '';
  const INK = '#1E2A78';

  function rules() {
    const list = [0, 1, 2, 3, 4, 5], i = slide;
    return `<div class="phone" style="background:${INK}"><main class="stage">
      <div class="rule"><h2>${i && i < 5 ? t('round', i) + ': ' : ''}${t('r' + i + 't', me.name)}</h2><p>${t('r' + i)}</p></div>
      <div class="dots">${list.map(k => `<svg viewBox="0 0 34 50" aria-hidden="true">${fl(17, 0, k <= i)}</svg>`).join('')}</div>
      <div class="row">${i ? b('slide:' + (i - 1), t('back'), 'line') : ''}${b(i < 5 ? 'slide:' + (i + 1) : 'ready', t(i < 5 ? 'next' : 'gotIt'), 'main grow')}</div>${i < 5 ? `<div>${b('ready', t('gotIt'), 'line')}</div>` : ''}</main></div>`;
  }

  function view() {
    const p = mine(), out = !p || p.out, w = GAME.who(G), my = w === me.id, n = nm(w), s = G.step;
    const foot = (out || G.safe.includes(me.id) || G.stage !== 'play' ? b('cheer:amen', t('amen')) + b('cheer:bravo', t('bravo')) : '') + (G.stage !== 'play' ? b('slide:0', t('rules'), 'line') : '');
    const role = !p ? t('audience') : t('witness');
    if (G.stage === 'lobby') return page(INK, `${lampstand(G.ps)}<h2>${t(p ? 'inLobby' : 'inAud', p?.name ?? me.name)}</h2><div>${langBar()}</div>`, foot);
    if (G.stage === 'intro') { const q = G.ps[G.spot]; return page(COLS[q.col], q.id === me.id ? `<h1>${t('introMe', q.name)}</h1>` : `<p>${t('introOther', '')}</p><h1>${esc(q.name)}</h1>`, foot); }
    if (G.stage === 'brief') return page(INK, `<h2>${t('round', G.round)}</h2><h1>${t('r' + G.round + 't')}</h1><div class="rule"><p>${t('r' + G.round)}</p></div><p>${t('soon')}</p>`, foot);
    if (G.stage === 'out') return page(INK, `${lampstand(G.ps)}<h2>${G.outId === me.id ? t('outMe') : t('outOther', nm(G.outId))}</h2>`, foot);
    if (G.stage === 'champ') return page(G.champ === me.id ? COLS[p.col] : INK, `${lampstand(G.ps)}<h2>${t('champ')}</h2><h1>${esc(nm(G.champ))}</h1>${G.champ === me.id ? `<p>${t('champMe')}</p>` : ''}`, foot);

    /* playing */
    const bg = G.card ? themeCol(G.card.t) : INK, tie = G.tie ? `<p><b>${t('tie')}</b></p>` : '';
    if (s === 'pick' || s === 'pts') {
      if (G.round === 4 && !G.tie && s === 'pick') return page(INK, `<h2>${my ? t('pickMe') : t('pickOther', n)}</h2><div class="tiles">${G.finals.map(i => `<div class="tile ${[1, 2, 3].some(x => GAME.left(G, i, x) > 0) ? '' : 'gone'}" style="background:${themeCol(i)}">${themeName(i)}</div>`).join('')}</div>`, foot);
      return page(bg, `${tie}${s === 'pts' ? topic() : `<h2>${t('nextCard')}</h2>`}${w ? `<h1>${my ? t('turnMe') : t('turnOther', n)}</h1>` : ''}`, foot);
    }
    if (s === 'done') return page(G.res.ok ? '#1A7A42' : G.res.id ? '#A3132A' : bg, `<h1>${resultText(G)}</h1>${topic()}`, foot);
    if (GAME.buzzMode(G)) {
      if (s === 'buzzed') return page(COLS[GAME.P(G, G.ans).col], `<h1 style="font-size:clamp(56px,18vw,96px)">${esc(n)}</h1><h2>${my ? t('answerMe') : t('answerOther', n)}</h2>${G.gap !== null ? `<p>${t('ahead', (G.gap / 1000).toFixed(2))}</p>` : ''}`, foot);
      const can = GAME.canBuzz(G, me.id), open = s === 'open', done = sent === G.openAt && open;
      const msg = out ? t('watch') : G.safe.includes(me.id) ? t('safeYou') : G.shut.includes(me.id) ? t('shut') : t('watch');
      return page(bg, `${tie}${topic()}${open && !can ? '' : `<p>${open ? '' : t('listen')}</p>`}${can ? `<button class="buzz ${done ? 'sent' : ''}" data-buzz ${open ? `data-open="${G.openAt}"` : 'disabled'} style="background:${COLS[p.col]}">${t(done ? 'sent' : 'hold')}</button>` : `<h2>${msg}</h2>`}`, foot);
    }
    const twoB = (a, k1, s1, k2, s2, cur) => `<div class="two">${b(a + ':' + k1, t(k1) + `<small>${s1}</small>`, '', pressed(cur === k1))}${b(a + ':' + k2, t(k2) + `<small>${s2}</small>`, '', pressed(cur === k2))}</div>`;
    if (s === 'stake') return page(bg, `${topic()}${my ? `<h2>${t('stakeAsk')}</h2>${twoB('stake', 'safe', t('safeSub'), 'double', t('doubleSub', G.card.p * 2, G.card.p), G.stake)}` : `<h2>${t('stakeOther', n)}</h2>`}`, foot);
    if (s === 'hand') return page(bg, `${topic()}${my ? `<h2>${t('handAsk')}</h2>${twoB('hand', 'keep', t('keepSub'), 'give', t('giveSub', nm(GAME.other(G, me.id))), G.hand)}` : `<h2>${t('handOther', n)}</h2>`}`, foot);
    const tag = G.stake ? `<p><b>${t(G.stake)}</b></p>` : G.hand ? `<p><b>${t(G.hand)}</b></p>` : '';
    if (s === 'read') return page(bg, `${topic()}${tag}<h1>${my ? t('turnMe') : t('turnOther', n)}</h1><p>${t('listen')}</p>${my && p.coin && G.ps.some(x => x.out) ? b('coin', t('coin'), 'line') : ''}`, foot);
    if (s === 'consult') return page(INK, `<h2>${my ? t('consultMe') : p?.out ? t('consultWit', n) : t('consultOther', n)}</h2>${clock(G.timer)}${topic()}`, foot);
    if (s === 'steal') return page(COLS[GAME.P(G, w).col], `<h2>${my ? t('stealMe') : t('answerOther', n)}</h2>${clock(G.timer)}`, foot);
    return page(COLS[GAME.P(G, w).col], `<h2>${my ? t('answerMe') : t('answerOther', n)}</h2>${clock(G.timer)}${my && G.round === 3 && !G.timer.stop ? b('stop', t('stopIt'), 'main', 'style="min-height:110px;font-size:34px"') : ''}${topic()}`, foot);
  }

  function draw() {
    document.documentElement.lang = ['en', 'fr', 'sw'][UI.lang];
    if (failed) return paint(`<div class="start"><p class="err" role="alert">${t('noGame', me.code)}</p>${b('leave', t('back'), 'main')}</div>`);
    if (!G) return paint(`<div class="start">${lampstand([], false)}<h2 style="text-align:center" role="status">${t('finding')}</h2>${b('leave', t('back'), 'line')}</div>`);
    const lost = !up ? 'lost' : Date.now() - heard > 13000 ? 'hostGone' : '';
    const reading = asked && ['lobby', 'intro', 'brief', 'out', 'champ'].includes(G.stage);
    paint((reading ? rules() : view()) + (lost ? `<div class="net" role="status">${t(lost)}</div>` : ''));
  }

  function press() {
    if (!G || G.step !== 'open' || now() < G.openAt || sent === G.openAt || !GAME.canBuzz(G, me.id)) return;
    sent = G.openAt; const at = now(), m = { k: 'buzz', t: at, o: G.openAt }; send(m); setTimeout(() => { if (G.step === 'open') send(m); }, 200);
    navigator.vibrate?.(60); wake(); SFX.buzz(mine().col); draw();
  }
  function on(a, x) {
    wake();
    switch (a) {
      case 'slide': slide = +x; asked = true; return draw();
      case 'ready': asked = false; me.ready = true; store.set('me', me); return draw();
      case 'cheer': if (Date.now() - lastCheer > 1200) { lastCheer = Date.now(); send({ k: 'cheer', w: x }); cheer('', x); } return;
      case 'stake': case 'hand': return send({ k: 'do', a, v: x });
      case 'coin': return send({ k: 'do', a });
      case 'stop': return send({ k: 'do', a, v: now() });
      case 'leave': store.set('me', null); return location.replace(location.href.split('#')[0]);
    }
  }
  async function start(who) {
    me = who; asked = !me.ready; slide = 0; history.replaceState(null, '', '#' + me.code); awake(); draw();
    const hi = () => send({ k: 'hi', name: me.name }), ping = () => send({ k: 'ping', name: me.name, t: Date.now() });
    net = await NET.join(me.code, 'player', onMsg, s => { const was = up; up = s; if (s && !was) { hi(); ping(); } draw(); });
    let n = 0; const quick = setInterval(() => { G ? ping() : hi(); if (++n > 7) clearInterval(quick); }, 900);
    setInterval(() => { ping(); draw(); }, 5000);
    setTimeout(() => { if (!G) { failed = true; draw(); } }, 15000);
  }
  return { start, on, draw, press, get G() { return G; } };
})();
