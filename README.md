# Kinara live

The companion app for the Kinara Bible quiz cards. The host opens the site and taps "I am the host"; players scan the QR code or type the 5-letter room code and their name. There are no accounts and no database.

- A static site with no build step: host this folder anywhere with HTTPS.
- The host's device runs the game. Phones talk to it through the public MQTT relays in `config.js`; messages are encrypted with a key made from the room code.
- The public relays are free and come with no guarantee. For a commercial launch, put your own MQTT server in `config.js`.
- Words (English, French, Swahili): `text.js`. Rules engine: `game.js`.
