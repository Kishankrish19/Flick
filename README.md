# Flick

## CrazyGames iframe submission

For Basic Launch, submit your Render HTTPS address with `?isCrazyGames=true` appended, such as `https://your-service.onrender.com/?isCrazyGames=true`.

This activates guest play with a separate browser session and hides standalone registration and sign-in. CrazyGames embedding origins are also detected automatically when available. The server permits iframe embedding from CrazyGames web and app origins. Guest play still works when browser storage is unavailable, but that browser cannot retain the guest token across reloads.

CrazyGames mode loads the official SDK v3 script at runtime, initializes it, follows initial and changed chat/audio settings, and reports gameplay start/stop. Chat stays disabled until SDK settings are available and remains disabled if initialization fails. The server filters English text profanity before sharing messages and rejects matching display names. Text moderation is limited and can miss abuse. Live voice is disabled in CrazyGames mode because the filter cannot moderate audio. Standalone voice remains available.

A visible notice links to /privacy, which documents stored records, local storage, temporary room chat, voice, SDK use and retention limitations. SDK account linking, cloud progress, platform invites and instant multiplayer remain unimplemented. Retest the deployed URL in CrazyGames after deployment. Rematch preserves the room for ordinary private games when everyone agrees. The results-screen Lobby button leaves the room.

Flick is a multiplayer card game for a single Node.js server. Players use a browser. Artwork, fonts and sounds are served by the game. CrazyGames mode additionally loads the official remote SDK.

## Start on Windows

Double-click **Play.cmd** with Node.js 24 installed. The launcher opens the lobby in the default browser. If the preview is already running it opens that server. Keep the server running while playing.

From PowerShell, the equivalent commands are

```powershell
Set-Location D:\games\Flick
npm start
```

Open [Flick](http://127.0.0.1:3031/). If copying a clean checkout to a new machine, first run `npm ci --ignore-scripts`. Run `npm test` to exercise the rules engine and a live, isolated multiplayer server.

## Play

- **Play Now** searches this server for other players for 3.5 seconds. Bots take any empty seats. Choose **Practice** for an immediate bot game with your own rules.
- **Play with Friends** creates a table. Choose a password if desired. Share the code or link, wait for people to mark themselves ready, and press **Start game**. Use **Join Room** to enter a code, spectate or browse public waiting rooms.
- **All modes** includes a speedy eight-second game, four-seat alternating teams, and an elimination tournament. In a tournament the largest hand is out each round, with ties broken by seat order. The last two compete in the final. Eliminated players may watch.
- **Ranked** waits for at least two humans. Matchmaking compares ranking points against the first player in the queue. Wins award 60 RP and losses or forfeits cost up to 15. Monthly standings count positive RP earned in the current UTC month.
- The avatar opens a profile with name, character, results and optional registration. The Friends screen shows your player ID. Register before switching devices if you want to keep a guest profile. One session plays per profile. For two players on one PC use different browser profiles or a separate private window.

## At the table

Play a glowing card by clicking it or dragging it upward. Match the active color, number or action symbol, or choose a wild. Draw from the face-down stack. Only the new card may be played after drawing. A timeout draws or passes, or plays a forced draw. A round starts with a number.

When you have two cards, press **Flick!** before playing down to one. You can still call it until someone catches you or the next play or draw occurs. A catch costs two cards.

The 112-card base deck includes a Bolt in each color for another turn. Chaos adds 14 special cards. Tables with seven or more seats use two decks. The lobby card guide explains attacks, defenses and challenges. With +4 challenges enabled you can bluff, risking the draw yourself. Only the last sender is challenged in a stack. Without challenges, a +4 cannot be used while holding the active color.

Most games end after one round. Enable **Play to 500 points** for a series. The winner scores the other hands, excluding teammates. Number cards score their face value, wilds 50 and other actions 20. Teams share points. The tournament uses elimination instead.

## Friends on other devices

The default server accepts connections only from this PC. A loopback invitation will only work here. For a separate game on a trusted local network, launch another instance from the Flick directory. Use a separate database for that instance.

```powershell
$env:HOST = '0.0.0.0'
$env:PORT = '3032'
$env:FLICK_DB = 'lan.sqlite'
npm start
```

Open the host PC’s LAN address on port 3032 from every device, including the host browser, before copying invitations. Use guest profiles for plain HTTP. Remote players need a reachable deployment. Voice uses direct WebRTC connections when both players opt in. A microphone requires localhost or HTTPS, browser permission and compatible network connectivity. No TURN relay is configured.

## Hosting and data

Node.js, Socket.IO and SQLite provide game state and persistence. The server shuffles, deals, times turns, validates actions and computes results. A player receives their own cards and public state. Spectators receive no hand. After a disconnect a bot can play after four seconds. The seat is reserved for 90 seconds. Leaving deliberately forfeits it.

Profiles, password hashes, balances, match history, reports and play logs live in `flick.sqlite` by default. Live tables, matchmaking and rematch groups are in memory and end when the server stops. Settings stay in the browser. Back up the database before replacing a deployment. Keep it private.

Optional environment variables include `HOST`, `PORT`, `FLICK_DB` and `FLICK_ADMIN`. The last accepts a trusted player's eight-character ID and enables basic report review, suspension controls and recent events in Settings.

A Dockerfile is included for a single server. The following commands use a named database volume and bind only to localhost.

```sh
docker build -t flick .
docker run --rm -p 127.0.0.1:3032:3031 -v flick-data:/data flick
```

Before public hosting, arrange HTTPS with WebSocket forwarding and the original Host header, backups, log retention, monitoring, moderation and load testing. This build has no distributed live-state recovery, persistent cross-room parties, scheduled tournament service, or account recovery by email. Shop coins are earned only in game.

See [ARTWORK.md](ARTWORK.md) for the generation prompts and artwork locations. Fonts and icons are bundled through the Outfit, Archivo Black and Lucide packages.
