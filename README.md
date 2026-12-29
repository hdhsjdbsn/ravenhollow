# Ravenhollow — Beneath the Ashen Chapel

A gothic action RPG in the browser, packaged for SteamOS (Legion Go S, Steam Deck).

## Install on SteamOS (once)
1. Switch to Desktop Mode, open **Konsole** and run:

       curl -fsSL https://raw.githubusercontent.com/hdhsjdbsn/ravenhollow/main/get.sh | bash

2. Return to Gaming Mode. Ravenhollow is in your library under **Non-Steam**.

## Play together (co-op, 2 to 4 players)
One player picks **Play together > Host a game** in the title or pause menu and passes on the five-letter room code; the
others pick **Join with a code**. Everyone needs the same version of the game. The browsers talk to each other directly
(WebRTC), so players can see each other's IP address; the public PeerJS server only introduces them. To use your own
meeting server, set `localStorage.rh_coop_server` to `{"host":"…","port":443,"secure":true,"path":"/"}`.

The game updates itself every time it starts (only changed files are downloaded) and plays offline.
Third-party licences: `game/assets/licenses/`.
