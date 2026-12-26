/* The host's device: it owns the game, and tells every phone what to show. */
const HOST = (() => {
  let G, net, up = false, hist = [], seen = {}, veil = null, endArm = false, waitBuzz = null, q = 0;
  const NOHIST = ['seat', 'spot', 'extra', 'final', 'draw', 'swap', 'drop'];
  const link = () => location.href.split('#')[0].split('?')[0] + '#' + G.code;
  const nm = id => GAME.P(G, id)?.name ?? '';
  const send = m => net?.send(m);
  const share = () => { store.set('host', G); send({ k: 's', G }); };

  function act(type, arg) {
    const was = JSON.stringify(G), step = G.step, stage = G.stage;
    GAME.act(G, type, arg);
    if (!NOHIST.includes(type)) { hist.push({ g: was, at: Date.now() }); if (hist.length > 60) hist.shift(); }
    if (type === 'theme' || type === 'pts') scrollTo({ top: 0 });
    if (G.step === 'buzzed' && step !== 'buzzed') { const p = GAME.P(G, G.ans); SFX.buzz(p.col); setTimeout(() => say(p.name), 350); }
    else if (type === 'open') SFX.open();
    else if (type === 'right') G.res.ok ? SFX.right() : SFX.wrong();
    else if (type === 'wrong') SFX.wrong();
    if (G.stage !== stage) { if (G.stage === 'out') SFX.out(); if (G.stage === 'champ') { SFX.champ(); setTimeout(() => say(nm(G.champ)), 900); } }
    share(); draw();
  }
  function undo() {
    const h = hist.pop(); if (!h) return;
    const v = G.v + 1, back = JSON.parse(h.g), late = Date.now() - h.at;
    if (back.timer && !back.timer.stop) back.timer.at += late;
    G = back; G.v = v; waitBuzz = null; share(); draw();
  }

  /* the first buzz to arrive opens a short window; the earliest press inside it wins */
  function buzz(id, at) {
    if (G.step !== 'open' || !GAME.canBuzz(G, id)) return;
    at = Math.min(Math.max(at, G.openAt), Date.now());
    if (waitBuzz) { if (!waitBuzz.list.some(x => x.id === id)) waitBuzz.list.push({ id, at }); return; }
    const w = waitBuzz = { v: G.openAt, list: [{ id, at }] };
    setTimeout(() => {
      if (waitBuzz !== w) return; waitBuzz = null;
      if (G.step !== 'open' || G.openAt !== w.v) return;
      const l = w.list.sort((x, y) => x.at - y.at);
      act('buzz', { id: l[0].id, gap: l[1] ? l[1].at - l[0].at : null });
    }, 450);
  }
  function onMsg(m) {
    if (!m.id || typeof m.id !== 'string') return;
    const fresh = !seen[m.id] || Date.now() - seen[m.id] > 14000; seen[m.id] = Date.now();
    if (m.k === 'hi' || m.k === 'ping') {
      const known = GAME.P(G, m.id) || G.aud.find(a => a.id === m.id), name = String(m.name || '').trim().slice(0, 16);
      if (!known && name) { act('seat', { id: m.id, name, phone: true }); tone(700, 0, .15, 'triangle', .25); }
      else if (m.k === 'hi') share();
      if (m.k === 'ping') send({ k: 'pong', to: m.id, t: m.t, h: Date.now() });
      if (fresh) draw();
    } else if (m.k === 'buzz' && m.o === G.openAt) buzz(m.id, +m.t || Date.now());
    else if (m.k === 'do' && GAME.who(G) === m.id) {
      if (m.a === 'stake' && G.step === 'stake' && ['safe', 'double'].includes(m.v)) act('stake', { v: m.v });
      if (m.a === 'hand' && G.step === 'hand' && ['keep', 'give'].includes(m.v)) act('hand', { v: m.v });
      if (m.a === 'coin' && G.step === 'read') act('coin');
      if (m.a === 'stop' && G.step === 'answer') act('stop', { now: Math.min(+m.v || Date.now(), Date.now()) });
    } else if (m.k === 'cheer' && ['amen', 'bravo'].includes(m.w)) {
      const p = GAME.P(G, m.id) || G.aud.find(a => a.id === m.id);
      if (p) { cheer(p.name, m.w); send({ k: 'cheer', name: p.name, w: m.w, from: m.id }); }
    }
  }

  /* ---------- screens ---------- */
  const primary = (a, k, ...x) => b(a, t(k, ...x), 'main');
  const cue = html => `<p class="cue">${html}</p>`;
  const playerRow = (p, act = '') => {
    const st = !p.phone ? t('noPhone') : Date.now() - (seen[p.id] || 0) > 14000 ? t('offline') : '';
    return `<div class="pl ${p.out ? 'off' : G.safe.includes(p.id) ? 'thru' : ''} ${GAME.who(G) === p.id ? 'on' : ''}" style="background:${COLS[p.col]}">${flame1(!p.out)}<div><b>${esc(p.name)}</b>${st || p.out ? `<small>${p.out ? t('witness') : st}</small>` : ''}</div>${act || `<em>${p.out ? '' : p.score}</em>`}</div>`;
  };
  const head = () => `<header class="bar1"><strong>KINARA</strong>${b('veil:room', G.code, 'rc', `aria-label="${t('invite')} ${G.code}"`)}<span class="sp"></span>${hist.length ? b('undo', t('undo'), 'line') : ''}${b('veil:menu', t('menu'), 'line')}</header>`;
  const qr = () => { const c = qrcode(0, 'M'); c.addData(link()); c.make(); return `<div class="qr">${c.createSvgTag({ scalable: true, margin: 0 })}</div>`; };
  const themeGrid = on => `<div class="themes">${THEMES.map((T, i) => {
    const setup = G.stage === 'lobby', sel = on.includes(i), fin = G.finals.includes(i), n = [1, 2, 3].reduce((s, p) => s + Math.max(0, GAME.left(G, i, p)), 0);
    if (!setup && G.round === 4 && !G.tie && !fin) return '';
    return b((setup ? 'final:' : 'theme:') + i, themeName(i) + (setup ? '' : `<small>${n} / 5</small>`), !setup && (!n || (G.round < 4 && fin)) ? 'dim' : '', `style="background:${T[0]}" ${pressed(sel)}`);
  }).join('')}</div>`;

  function lobby() {
    const n = G.ps.length, ready = n >= 2 && G.finals.length === 6;
    return `${head()}<main class="lob"><section class="stack">${qr()}<p class="codebig">${G.code}</p><p class="link small">${esc(link().replace(/^https?:\/\//, ''))}</p>${b('copy', t(copied ? 'copied' : 'copy'), 'line')}</section>
    <section class="stack">${cue(t('lobbyCue', G.code))}
    <h2>${t('playersN', n)}</h2><div class="board">${G.ps.map(p => playerRow(p, `<span class="sp grow"></span>${p.phone ? b('swap:' + p.id, t('toAud')) : ''}${b('drop:' + p.id, t('remove'))}`)).join('')}</div>
    ${G.aud.length ? `<h3>${t('audience')}</h3><div class="board">${G.aud.map(a => `<div class="pl" style="background:#3B4168"><b>${esc(a.name)}</b><span class="grow"></span>${n < 5 ? b('swap:' + a.id, t('toPlay')) : ''}${b('drop:' + a.id, t('remove'))}</div>`).join('')}</div>` : ''}
    ${n < 5 ? `<div class="row"><input id="addName" class="grow" maxlength="16" autocomplete="off" placeholder="${t('addP')}" aria-label="${t('addP')}" style="width:auto">${b('add', t('add'))}</div>` : ''}
    <h2>${t('finalsN', G.finals.length)}</h2><p>${t('finalsHint')}</p><div>${b('random', t('random'), 'line')}</div>${themeGrid(G.finals)}
    ${n >= 2 && n < 5 ? `<p>${t('fewer', n, 6 - n)}</p>` : ''}${ready ? '' : `<p><b>${n < 2 ? t('need2') : t('need6')}</b></p>`}
    ${b('begin', t('begin'), 'main', ready ? '' : 'disabled')}</section></main>`;
  }
  const nowCard = () => G.card ? `<div class="now" style="background:${themeCol(G.card.t)}"><h2 class="grow">${themeName(G.card.t)}</h2>${G.card.p ? flames(G.card.p) : ''}${G.stake ? `<b>${t(G.stake)}</b>` : ''}${G.hand ? `<b>${t(G.hand)}</b>` : ''}</div>` : '';
  const extras = () => G.helped ? '' : `<div class="row">${b('extra:0', t('xBook'), 'tog', pressed(G.x[0]))}${b('extra:1', t('xLang'), 'tog', pressed(G.x[1]))}</div>`;
  const judge = () => `${extras()}<div class="big">${b('right', t('right'), 'good')}${b('wrong', t('wrong'), 'bad')}</div>`;
  function control() {
    const id = GAME.who(G), n = esc(nm(id)), s = G.step, bz = GAME.buzzMode(G), p = GAME.P(G, id);
    const count = G.tie ? '' : `<p>${t('cardOf', Math.min(G.cardNo + (['pick', 'pts'].includes(s) ? 1 : 0), G.round === 1 ? 40 : G.round === 4 ? 30 : GAME.EACH[G.round] * G.order.length), G.round === 1 ? 40 : G.round === 4 ? 30 : GAME.EACH[G.round] * G.order.length)}</p>`;
    const tie = G.tie ? `<p><b>${t('tieCue', G.tie.map(nm).join(', '))}</b></p>` : '';
    const skip = `<div>${b('skip', t('skip'), 'line')}</div>`;
    if (s === 'pick') {
      const toss = G.round === 4 && !G.tie && G.cardNo === 0 && !G.lead;
      return `${count}${tie}${toss ? `${cue(t('tossCue'))}<div class="big">${GAME.alive(G).map(x => b('first:' + x.id, esc(x.name), 'tog', pressed(G.picker === x.id))).join('')}</div>` : ''}${cue(bz ? t('pickCue') : G.round === 4 ? t('pickCueF', nm(id)) : t('pickCueTurn', nm(id)))}${themeGrid([])}`;
    }
    if (s === 'pts') return `${count}${nowCard()}${cue(t('ptsCue'))}<div class="pts">${[1, 2, 3].map(x => b('pts:' + x, flames(x) + t('pt', x), GAME.left(G, G.card.t, x) > 0 ? '' : 'dim', GAME.left(G, G.card.t, x) > 0 ? 'style="background:var(--deep);color:#fff"' : 'style="background:var(--deep);color:#fff;opacity:.4"')).join('')}</div><div>${b('skip', t('changeT'), 'line')}</div>`;
    const top = count + tie + nowCard();
    if (s === 'stake') return `${top}${cue(t('hStake', nm(id)))}<div class="big">${b('stake:safe', t('safe'))}${b('stake:double', t('double'))}</div>${skip}`;
    if (s === 'hand') return `${top}${cue(t('hHand', nm(id)))}<div class="big">${b('hand:keep', t('keep'))}${b('hand:give', t('give'))}</div>${skip}`;
    if (s === 'read' && bz) return `${top}${cue(t('readCue'))}${primary('open', 'openB')}${skip}`;
    if (s === 'read') return `${top}${cue(t('readCueT', nm(id)))}${primary('go', 'startClock')}<div class="row">${p?.coin && G.ps.some(x => x.out) ? b('coin', t('hCoin', nm(id)), 'line') : ''}${b('skip', t('skip'), 'line')}</div>`;
    if (s === 'open') return `${top}${cue(t('openCue'))}<div class="big">${G.ps.filter(x => GAME.canBuzz(G, x.id)).map(x => b('hbuzz:' + x.id, esc(x.name), '', `style="background:${COLS[x.col]};color:#fff"`)).join('')}</div><div>${b('nobody', t('nobody'), 'line')}</div>`;
    if (s === 'consult') return `${top}${cue(t('consultCue', nm(id)))}<div class="hclock">${clock(G.timer)}</div>${primary('go', 'startClock')}`;
    if (s === 'buzzed') return `${top}${cue(t('judgeCue', nm(id)))}${G.gap !== null ? `<p>${t('ahead', (G.gap / 1000).toFixed(2))}</p>` : ''}${judge()}`;
    if (s === 'answer') return `${top}${cue(t('judgeCue', nm(id)))}<div class="hclock">${clock(G.timer)}</div>${G.round === 3 && !G.timer.stop ? `<div>${b('stop', t('stopClock'))}</div>` : ''}${judge()}`;
    if (s === 'steal') return `${top}${cue(t('stealCue', nm(GAME.other(G, id)), nm(id)))}<div class="hclock">${clock(G.timer)}</div>${judge()}`;
    const r = G.res;
    return `${top}${cue(resultText(G))}<p>${t('doneCue')}</p>${primary('next', 'cont')}`;
  }
  function draw() {
    if (!G) return;
    document.documentElement.lang = ['en', 'fr', 'sw'][UI.lang];
    let body;
    if (G.stage === 'lobby') body = lobby();
    else {
      let main = '';
      if (G.stage === 'intro') {
        const p = G.ps[G.spot], more = G.spot < G.ps.length - 1;
        main = `${cue(t('introCue', p.name))}<div class="now" style="background:${COLS[p.col]}"><h2>${ASK[q % ASK.length][UI.lang]}</h2></div><div class="row">${b('ask', t('nextQ'), 'line')}</div>${more ? primary('spot:' + (G.spot + 1), 'nextP') + `<div>${b('brief', t('goRound', 6 - G.ps.length), 'line')}</div>` : primary('brief', 'goRound', 6 - G.ps.length)}`;
      } else if (G.stage === 'brief') main = `<h2>${t('round', G.round)}</h2>${cue(t('r' + G.round + 't'))}<p>${t('r' + G.round)}</p><p><b>${t('briefCue')}</b></p>${primary('start', 'startRound')}`;
      else if (G.stage === 'play') main = control();
      else if (G.stage === 'out') main = `${lampstand(G.ps)}${cue(t('outOther', nm(G.outId)))}<p>${t('outCue', nm(G.outId))}</p>${primary('brief', 'goRound', 6 - GAME.alive(G).length)}`;
      else main = `${lampstand(G.ps)}<h2>${t('champ')}</h2>${cue(esc(nm(G.champ)))}${primary('again', 'again')}`;
      body = `${head()}<main class="cols"><section class="stack">${main}</section><aside class="board">${G.stage === 'play' ? `<h3>${t('round', G.round)}: ${t('r' + G.round + 't')}</h3>` : ''}${G.ps.map(p => playerRow(p)).join('')}${G.aud.length ? `<p>${t('audience')}: ${G.aud.length}</p>` : ''}</aside></main>`;
    }
    if (veil) body += `<div class="veil" role="dialog" aria-modal="true"><div class="box">${veil === 'room' ? `${qr()}<p class="codebig">${G.code}</p><p class="link small">${esc(link().replace(/^https?:\/\//, ''))}</p>` :
      `${langBar()}${b('sound', t('sound'), 'tog', pressed(UI.sound))}${G.stage === 'play' ? `<h3>${t('fix')}</h3>${GAME.alive(G).map(p => `<div class="row"><b class="grow">${esc(p.name)}: ${p.score}</b>${b('score:' + p.id + ':-1', '−1', '', `aria-label="${esc(p.name)} −1"`)}${b('score:' + p.id + ':1', '+1', '', `aria-label="${esc(p.name)} +1"`)}</div>`).join('')}` : ''}${b('end', t(endArm ? 'endSure' : 'endGame'), 'bad')}`}${b('veil:', t('close'), 'main')}</div></div>`;
    if (!up) body += `<div class="net" role="status">${t('lost')}</div>`;
    const inp = document.getElementById('addName'), v = inp?.value, foc = document.activeElement === inp && inp;
    paint(body);
    const i2 = document.getElementById('addName'); if (i2 && v) { i2.value = v; } if (i2 && foc) i2.focus();
  }

  let copied = false;
  function on(a, x, y) {
    wake();
    switch (a) {
      case 'undo': return undo();
      case 'veil': veil = x || null; endArm = false; return draw();
      case 'ask': q++; return draw();
      case 'spot': q++; return act('spot', { i: +x });
      case 'copy': navigator.clipboard?.writeText(link()).then(() => { copied = true; draw(); setTimeout(() => { copied = false; draw(); }, 1800); }).catch(() => {}); return;
      case 'sound': UI.sound = !UI.sound; store.set('sound', UI.sound); return draw();
      case 'add': { const i = document.getElementById('addName'), n = i.value.trim(); if (n) { i.value = ''; act('seat', { id: 'x' + NET.uid(), name: n, phone: false }); } return; }
      case 'random': return act('draw', { list: THEMES.map((_, i) => i).sort(() => Math.random() - .5).slice(0, 6) });
      case 'hbuzz': return buzz(x, Date.now());
      case 'final': case 'theme': return act(a, { t: +x });
      case 'pts': return act('pts', { p: +x });
      case 'stake': case 'hand': return act(a, { v: x });
      case 'extra': return act('extra', { i: +x });
      case 'first': case 'swap': case 'drop': return act(a, { id: x });
      case 'score': return act('score', { id: x, d: +y });
      case 'again': {
        const g = GAME.fresh(G.code); g.v = G.v + 1; g.aud = G.aud;
        g.ps = G.ps.map(p => ({ ...p, score: 0, out: false, coin: true })); G = g; hist = []; share(); return draw();
      }
      case 'end': if (!endArm) { endArm = true; return draw(); } send({ k: 'end' }); store.set('host', null); setTimeout(() => location.replace(location.href.split('#')[0]), 300); return;
      default: return act(a);
    }
  }
  async function start(old) {
    window.IS_HOST = true; UI.offset = 0;
    G = old || GAME.fresh(window.KINARA_DEMO ? 'DEMOS' : NET.newCode());
    history.replaceState(null, '', '#host'); awake(); draw();
    net = await NET.join(G.code, 'host', onMsg, s => { const was = up; up = s; if (s && !was) share(); draw(); });
    share(); setInterval(() => { send({ k: 's', G }); draw(); }, 4000);
  }
  return { start, on, draw, get G() { return G; } };
})();
/* the result line, shared by both sides */
function resultText(G) {
  const r = G.res, n = GAME.P(G, r.id)?.name;
  if (r.kind === 'none') return t('noneGot');
  if (r.kind === 'late') return t('late');
  if (r.kind === 'gift') return `${t('gift', n)} (+${r.pts})`;
  if (!r.ok) return `${t('wrong')}${r.pts ? ` (${String(r.pts).replace('-', '−')})` : ''}`;
  return `${t('right')} ${esc(n)} +${r.pts}${r.through ? '. ' + t('through', n) : ''}`;
}
