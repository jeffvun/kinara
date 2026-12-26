/* Kinara rules engine. No screen or network code here: it only changes the game state G.
   The host's device runs it; phones receive a copy of G after every change. */
const GAME = (() => {
  const GOAL = { 1: 7, 4: 12 }, MAX1 = 40, EACH = { 2: 3, 3: 5 };
  const SEC = { 2: 15, 3: 15, 4: 10, steal: 5, consult: 15 };

  const fresh = code => ({
    v: 1, code, stage: 'lobby', round: 0, ps: [], aud: [], finals: [], used: {},
    cardNo: 0, card: null, step: 'pick', order: [], turn: 0, stake: null, hand: null, picker: null,
    ans: null, gap: null, shut: [], safe: [], tie: null, openAt: 0, timer: null, helped: false, x: [0, 0],
    res: null, spot: 0, outId: null, champ: null, lead: null
  });
  const P = (G, id) => G.ps.find(p => p.id === id);
  const alive = G => G.ps.filter(p => !p.out);
  const other = (G, id) => alive(G).find(p => p.id !== id)?.id ?? null;
  const buzzMode = G => G.round === 1 || !!G.tie;
  /* who may press the buzzer on this card */
  const canBuzz = (G, id) => {
    const p = P(G, id);
    return !!p && !p.out && buzzMode(G) && !G.shut.includes(id) && !G.safe.includes(id) && (!G.tie || G.tie.includes(id));
  };
  /* whose turn it is to act right now */
  const who = G => {
    if (G.stage !== 'play') return null;
    if (buzzMode(G)) return G.step === 'buzzed' ? G.ans : null;
    if (G.round < 4) return G.order[G.turn % G.order.length];
    if (['pick', 'pts', 'hand'].includes(G.step)) return G.picker;
    const first = G.hand === 'give' ? other(G, G.picker) : G.picker;
    return G.step === 'steal' ? other(G, first) : first;
  };
  const clearCard = G => Object.assign(G, { card: null, step: 'pick', stake: null, hand: null, ans: null, gap: null, shut: [], timer: null, helped: false, x: [0, 0], res: null });
  const useKey = (t, p) => t + '-' + p;
  const left = (G, t, p) => ({ 1: 2, 2: 2, 3: 1 })[p] - (G.used[useKey(t, p)] || 0);
  const bonus = ms => ms <= 5000 ? 3 : ms <= 10000 ? 2 : ms <= 15000 ? 1 : 0;

  function lose(G, id) {
    const a = alive(G);
    if (G.round === 3) G.lead = a.filter(p => p.id !== id).sort((x, y) => y.score - x.score)[0]?.id ?? null;
    P(G, id).out = true; G.outId = id; clearCard(G); G.tie = null; G.safe = [];
    const rest = alive(G);
    if (rest.length === 1) { G.champ = rest[0].id; G.stage = 'champ'; } else G.stage = 'out';
  }
  function lowest(G, list) {
    const low = Math.min(...list.map(p => p.score)), last = list.filter(p => p.score === low);
    if (last.length === 1) return lose(G, last[0].id);
    clearCard(G); G.tie = last.map(p => p.id);
  }
  /* after a card is settled: does the round end, or is there another card? */
  function advance(G) {
    const a = alive(G);
    if (G.tie) return G.tie.length === 1 ? lose(G, G.tie[0]) : clearCard(G);
    if (G.round === 1) {
      const open = a.filter(p => !G.safe.includes(p.id));
      if (open.length === 1) return lose(G, open[0].id);
      if (G.cardNo >= MAX1) return lowest(G, open);
    } else if (G.round < 4) {
      G.turn++;
      if (G.cardNo >= EACH[G.round] * G.order.length) return lowest(G, a);
    } else {
      const top = a.find(p => p.score >= GOAL[4]);
      if (top) return lose(G, other(G, top.id));
      if (G.cardNo >= 30) return lowest(G, a);
      G.picker = other(G, G.picker);
    }
    clearCard(G);
  }
  function settle(G, id, pts, ok, kind) {
    if (id) P(G, id).score += pts;
    G.res = { id, pts, ok, kind }; G.step = 'done'; if (G.timer && !G.timer.stop) G.timer = null;
  }

  const A = {
    seat(G, { id, name, phone }) {
      const known = P(G, id) || G.aud.find(a => a.id === id);
      if (known) { if (phone) known.phone = true; return; }
      const names = [...G.ps, ...G.aud].map(p => p.name); let n = name, k = 2;
      while (names.includes(n)) n = name + ' ' + k++;
      if (G.stage === 'lobby' && G.ps.length < 5) {
        const col = [0, 1, 2, 3, 4].find(c => !G.ps.some(p => p.col === c));
        G.ps.push({ id, name: n, col, score: 0, out: false, coin: true, phone: !!phone });
      } else if (G.aud.length < 60) G.aud.push({ id, name: n });
    },
    drop(G, { id }) { if (G.stage !== 'lobby') return; G.ps = G.ps.filter(p => p.id !== id); G.aud = G.aud.filter(p => p.id !== id); },
    swap(G, { id }) { /* audience <-> player, in the lobby */
      const a = G.aud.find(x => x.id === id), p = P(G, id);
      if (G.stage !== 'lobby') return;
      if (a && G.ps.length < 5) { G.aud = G.aud.filter(x => x !== a); A.seat(G, { id, name: a.name, phone: true }); }
      else if (p) { G.ps = G.ps.filter(x => x !== p); G.aud.push({ id, name: p.name }); }
    },
    final(G, { t }) { G.finals = G.finals.includes(t) ? G.finals.filter(x => x !== t) : G.finals.length < 6 ? [...G.finals, t] : G.finals; },
    draw(G, { list }) { G.finals = list; },
    begin(G) { if (G.ps.length >= 2 && G.finals.length === 6) { G.stage = 'intro'; G.spot = 0; } },
    spot(G, { i }) { G.spot = i; },
    brief(G) { G.round = 6 - alive(G).length; G.stage = 'brief'; G.outId = null; },
    start(G) {
      const a = alive(G); a.forEach(p => p.score = 0);
      Object.assign(G, { stage: 'play', cardNo: 0, safe: [], tie: null, turn: 0, order: a.map(p => p.id) }); clearCard(G);
      if (G.round === 4) G.picker = a.some(p => p.id === G.lead) ? G.lead : a[0].id;
    },
    first(G, { id }) { if (G.round === 4 && G.cardNo === 0 && G.step === 'pick') G.picker = id; },
    theme(G, { t }) { if (['pick', 'pts'].includes(G.step)) { G.card = { t, p: null }; G.step = 'pts'; } },
    pts(G, { p }) {
      if (G.step !== 'pts') return;
      G.card.p = p; const k = useKey(G.card.t, p); G.used[k] = (G.used[k] || 0) + 1; if (!G.tie) G.cardNo++;
      G.step = buzzMode(G) ? 'read' : G.round === 2 ? 'stake' : G.round === 4 ? 'hand' : 'read';
    },
    skip(G) { if (G.card?.p && !G.tie) G.cardNo--; clearCard(G); },
    stake(G, { v }) { if (G.round === 2 && ['stake', 'read'].includes(G.step)) { G.stake = v; G.step = 'read'; } },
    hand(G, { v }) { if (G.round === 4 && ['hand', 'read'].includes(G.step) && !G.helped) { G.hand = v; G.step = 'read'; } },
    open(G, { now }) { if (buzzMode(G) && G.step === 'read') { G.step = 'open'; G.openAt = now + 500; } },
    buzz(G, { id, gap }) { if (G.step === 'open' && canBuzz(G, id)) { G.step = 'buzzed'; G.ans = id; G.gap = gap ?? null; } },
    coin(G, { now }) {
      const p = P(G, who(G));
      if (G.step === 'read' && !buzzMode(G) && p?.coin && !G.helped && G.ps.some(q => q.out)) {
        p.coin = false; G.helped = true; G.x = [0, 0]; G.step = 'consult'; G.timer = { at: now, ms: SEC.consult * 1000, stop: 0 };
      }
    },
    go(G, { now }) { if (['read', 'consult'].includes(G.step) && !buzzMode(G)) { G.step = 'answer'; G.timer = { at: now, ms: SEC[G.round] * 1000, stop: 0 }; } },
    stop(G, { now }) { if (G.step === 'answer' && G.round === 3 && !G.timer.stop) G.timer.stop = Math.min(Math.max(now, G.timer.at + 1), Date.now() + 5000); },
    extra(G, { i }) { if (!G.helped) G.x[i] = 1 - G.x[i]; },
    right(G, { now }) {
      const id = who(G), p = G.card?.p, x = G.helped ? 0 : G.x[0] + G.x[1];
      if (!id || !['buzzed', 'answer', 'steal'].includes(G.step)) return;
      if (buzzMode(G)) {
        settle(G, id, p + x, true);
        if (G.tie) { G.tie = G.tie.filter(i => i !== id); G.safe.push(id); }
        else if (P(G, id).score >= GOAL[1]) { G.safe.push(id); G.res.through = true; }
      } else if (G.round === 2) settle(G, id, p * (G.stake === 'double' ? 2 : 1) + x, true);
      else if (G.round === 3) {
        if (!G.timer.stop) G.timer.stop = now;
        const b = bonus(G.timer.stop - G.timer.at);
        b ? settle(G, id, p + b + x, true) : settle(G, id, 0, false, 'late');
      } else settle(G, id, p + x, true, G.step === 'steal' ? 'steal' : null);
    },
    wrong(G, { now }) {
      const id = who(G), p = G.card?.p;
      if (!id || !['buzzed', 'answer', 'steal'].includes(G.step)) return;
      if (buzzMode(G)) {
        G.shut.push(id); G.ans = null; G.gap = null; G.x = [0, 0];
        if (G.ps.some(q => canBuzz(G, q.id))) { G.step = 'open'; G.openAt = now + 500; } else settle(G, null, 0, false, 'none');
      } else if (G.round === 2) settle(G, id, G.stake === 'double' ? -p : 0, false);
      else if (G.round === 3) settle(G, id, 0, false);
      else if (G.step === 'steal') settle(G, null, 0, false, 'none');
      else if (G.hand === 'give') settle(G, G.picker, p, true, 'gift');
      else { G.step = 'steal'; G.x = [0, 0]; G.timer = { at: now, ms: SEC.steal * 1000, stop: 0 }; }
    },
    nobody(G) { if (G.step === 'open') settle(G, null, 0, false, 'none'); },
    next(G) { if (G.step === 'done') advance(G); },
    score(G, { id, d }) { const p = P(G, id); if (p) p.score += d; }
  };
  const act = (G, type, arg = {}) => { A[type](G, { now: Date.now(), ...arg }); G.v++; return G; };
  return { fresh, act, P, alive, other, buzzMode, canBuzz, who, left, bonus, GOAL, MAX1, EACH, SEC };
})();
if (typeof module !== 'undefined') module.exports = GAME;
