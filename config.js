/* Free public relays that carry the encrypted messages. No account is needed.
   To use your own MQTT server later, replace these addresses. */
const CONFIG = {
  relays: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']
};
if (window.KINARA_RELAYS) CONFIG.relays = window.KINARA_RELAYS;
window.KINARA_DEMO = new URLSearchParams(location.search).get('demo');
