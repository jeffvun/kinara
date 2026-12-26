/* Live connection. The host and the phones meet on public MQTT relays (config.js).
   Every message is encrypted with a key made from the room code, and sent through
   all relays at once, so one relay failing does not stop the game. */
const NET = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const LETTERS = 'BCDFGHJKLMNPRSTVWXZ';
  const newCode = () => [...crypto.getRandomValues(new Uint32Array(5))].map(n => LETTERS[n % LETTERS.length]).join('');
  const uid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

  async function keys(code) {
    const raw = await crypto.subtle.importKey('raw', enc.encode('kinara:' + code), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const base = { name: 'PBKDF2', hash: 'SHA-256', iterations: 150000 };
    const key = await crypto.subtle.deriveKey({ ...base, salt: enc.encode('kinara-key') }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const bits = await crypto.subtle.deriveBits({ ...base, salt: enc.encode('kinara-room') }, raw, 96);
    return { key, room: [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('') };
  }

  /* role: 'host' or 'player'. onMsg(object). onStatus(true|false) */
  async function join(code, role, onMsg, onStatus) {
    if (window.KINARA_DEMO) {
      addEventListener('message', e => { if (e.source === parent && e.data?.kinara && e.data.from !== role) onMsg(e.data.kinara); });
      onStatus(true);
      return { send: m => parent.postMessage({ kinara: m, from: role }, '*'), close() {} };
    }
    const { key, room } = await keys(code);
    const out = `kinara/v1/${room}/${role === 'host' ? 'h' : 'p'}`, inn = `kinara/v1/${room}/${role === 'host' ? 'p' : 'h'}`;
    const seen = new Set(), links = CONFIG.relays.map(url => mqtt.connect(url, {
      clientId: 'kinara_' + uid(), clean: true, keepalive: 25, reconnectPeriod: 1500, connectTimeout: 8000
    }));
    const status = () => onStatus(links.some(l => l.connected));
    for (const l of links) {
      l.on('connect', () => l.subscribe(inn, { qos: 0 }, status));
      l.on('close', status); l.on('error', () => {});
      l.on('message', async (_, buf) => {
        try {
          const b = new Uint8Array(buf);
          const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))));
          if (seen.has(m._)) return;
          seen.add(m._); if (seen.size > 400) seen.delete(seen.values().next().value);
          onMsg(m);
        } catch (e) { /* not ours */ }
      });
    }
    return {
      async send(m) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...m, _: uid() }))));
        const buf = new Uint8Array(12 + c.length); buf.set(iv); buf.set(c, 12);
        for (const l of links) if (l.connected) l.publish(out, buf, { qos: 0 });
      },
      close() { links.forEach(l => l.end(true)); }
    };
  }
  return { join, newCode, uid, LETTERS };
})();
