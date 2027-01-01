<p align="center">
  <img src="assets/logo.svg" width="96" alt="Game Hub logo">
</p>

<h1 align="center">Game Hub</h1>

Four browser games in one menu, with one account, live leaderboards and a new challenge every day.

**Play it at https://playgamehub.pages.dev**

![The title screen: the Game Hub logo and a short menu over a photo of a pool break](assets/screenshot.jpg)

The front page is a title screen: the logo, a short list, and a full-screen photo of whichever game you point at.

- **Pool Hall**: eight games from 8 ball to snooker
- **Across the board**: chess at a 3D table
- **Overhead**: big-wave surfing
- **Matchday**: soccer under floodlights, with clubs, national teams and a cup

Pool, chess and soccer can also be played with a friend on another computer or phone: make an invite link and send it.

Ordinary play gets you on the leaderboards. Every game has a daily challenge, boards for its best single results, and two that any run can count for:

| Game | From ordinary play | Best results |
| --- | --- | --- |
| Pool Hall | Wins against the computer, most balls potted in one turn | Fewest shots at 8, 9 and 10 ball, most points at snooker, played alone |
| Across the board | Wins, pieces taken in all your games | Fewest moves to beat each level |
| Overhead | Scores of all your waves added up, longest ride | Best wave at each spot |
| Matchday | Wins, goals in all your matches | Biggest win at each level |

![A game of chess in progress against Duska, a night moth, at a table in a library](assets/chess.jpg)

![Overhead: a surfer carves up the face of a tall blue wave below green cliffs](assets/overhead.jpg)

![A soccer match in Matchday: a striker takes the ball past the goalkeeper, seen in the replay of the goal](assets/matchday.jpg)

![The Wins leaderboard for Matchday, with made-up players](assets/leaderboards.jpg)

## Play it here

Double-click `Play.bat`, or run `npm ci` once and then `npm start`, and open http://localhost:4200. Accounts and scores are kept in `.wrangler/state` on this computer. Use `localhost`, not `127.0.0.1`: passkeys only work there.

No email is really sent from your own computer. What the hub would send, such as the code for a new account, is in the test inbox at http://localhost:4200/api/mail.

## How it fits together

A Cloudflare Worker answers `/api`. Everything else is plain files.

| Folder | What is in it |
| --- | --- |
| `site/` | The front page, the account page, the account window, and `hub.js`, which each game uses to talk to the hub |
| `games/` | The four games, adapted from their own projects |
| `server/` | The Worker: accounts, emails, saves, and `board.js`, the Durable Object behind each leaderboard |
| `online/` | The Cloudflare Pages site in front of the Worker, and the script that puts both online |
| `assets/` | The logo, which is also the site's icon, the link preview, and the pictures above |
| `shared/` | What the browser and the server must agree on: boards, daily challenges, badges, password rules, and replaying a run |

Accounts, saved progress and scores are in a D1 database. Every leaderboard has its own Durable Object, which hands out runs, checks them, and sends new standings to everyone looking at the board.

A browser never sends a score. It gets a signed ticket that says which rack, game, wave or match to play, and sends back what the player did. The server plays that again and works out the score itself. At pool and chess it also works out whether the computer opponent would really have played that way, so nobody can send in a game that was thrown. A ticket counts once, and a run has to have taken as long as it would in real life. This stops made-up scores, but not somebody who lets a chess engine or a bot play for them.

The replay only works if every browser and the server get exactly the same numbers, so the game rules use the maths in `shared/fix.js` instead of `Math.sin` and the like.

## Playing a friend

Whoever makes the invite link keeps the table, and the friend who opens it gets the other seat. PeerJS's public server introduces the two browsers, and after that they talk to each other directly over WebRTC, so nothing of the game goes through the hub. These games don't count for the leaderboards. `site/friend.js` finds the friend and keeps the connection; each game decides what to say over it. Reloading the page brings either player back to the same game.

- **Pool and chess** send each shot or move, which the other side plays too.
- **Soccer** can't wait for turns. Both computers play the whole match and only send each other the buttons, 60 times a second (`games/football/js/duel.js`). What you press counts a moment later, 50 to 70 ms on a good connection, so that it has reached the other side by then. Every two seconds the two compare notes, and the match stops if they ever differ. Both players need the same version of the game.

## Accounts

The hub online can't send email yet, so an account there starts with a username. Then the player picks a name, makes a badge, chooses a passkey or a password, and gets a backup code for when nothing else works.

Where the hub can send email, as it seems to on your own computer, an account starts with an email address instead, confirmed with six digits. A code by email is then a third way to sign in, and two-step sign-in and emailed notices are there too.

On `/account/` players change their name, badge and password, add passkeys, sign out other devices, hide from the leaderboards, clear a game, download their data and delete the account. Changes to the way in ask for proof if the last sign-in was more than 15 minutes ago.

- Checking the computer's shots at pool, or the hard computer's moves at chess, can take seconds, so `referee.js` splits the work over Durable Objects of its own.
- Passwords are stored as scrypt hashes. A Durable Object (`keeper.js`) works them out, because that takes more processor time than one request may use on Workers Free.
- Sessions, emailed codes and backup codes are stored only as hashes.
- Asking for a code gives the same answer whether or not the address has an account. Usernames can't be hidden that way, because picking one has to say if it is taken.
- Two emails are up to the player: losing first place, at most once a day for each board and once for each run, and yesterday's challenge results, sent at 00:05 UTC. Emails about the safety of the account always go out.

## Tests

```
npm test             # replays real runs of every game, and refuses made-up ones
npm run test:site    # plays the site in Chromium, with email and without: accounts, boards, saves, each game, friends
```

The site tests need Python, which they use to change the test database. `npm test` takes about a minute, most of it in chess. `node tests/browsers.mjs` plays each game in WebKit and Firefox and checks that the server gets the same result. It also plays soccer between Firefox and Chromium.

`node build.mjs --dev` makes a test build in `.test-site` that lets the tests steer the games. Never deploy that one: it can play by itself.

`node tests/look.mjs <folder>` takes pictures of every screen, and `node tests/photo.mjs` takes the menu's photos inside the games.

## Put it online

https://playgamehub.pages.dev runs on Cloudflare's free plan, in two parts. Cloudflare Pages serves the files and passes `/api` on to a Worker (`online/`). The Worker has everything else, because Pages can't hold Durable Objects by itself.

To send up a new version, sign in once with `npx wrangler login`, then run `npm run online`. It builds the hub, brings the database up to date, and deploys the Worker and the site.

To run a copy of your own:

1. `npx wrangler d1 create game-hub`, then put the id it prints in `wrangler.toml`
2. `npx wrangler pages project create <name> --production-branch main`, run inside `online/`, with the same name in `online/wrangler.toml` and its address as `SITE` in `wrangler.toml`. Newer versions of Wrangler make a Worker instead unless you add `--force`
3. `npm run online`

Email needs a domain of your own, because Cloudflare can't send from a `pages.dev` address. Add one to the account, run `npx wrangler email sending enable example.com`, and set `MAIL_FROM` in `wrangler.toml` to an address there. New accounts then start with an email address, and people who have a username can add one. On the free plan email only reaches addresses you have verified in Cloudflare. Sending to anybody needs Workers Paid.

Wrangler needs Node 22 or newer. Passkeys belong to the address they were made on, so choose the final address before people make accounts.

## Credits

- Surfers and soccer players: made with MakeHuman / MPFB assets (CC0)
- Running and kicking motion: Carnegie Mellon University motion capture database, mocap.cs.cmu.edu (created with funding from NSF EIA-0196217)
- Sea sounds: ["Oceanwavescrushing"](https://commons.wikimedia.org/wiki/File:Oceanwavescrushing.ogg) by Luftrum ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), cut and looped); public domain: [strong sea waves, Brighton](https://archive.org/details/aporee_27515_31722) by RorySmith, [wave punch, Funchal](https://archive.org/details/aporee_28097_32376) by maciej janasik, [under water, Tenby](https://archive.org/details/aporee_52930_60490) by david.j.pitt
- Soccer crowds, all marked public domain or CC0: [Benfica v Vitória de Setúbal, Estádio da Luz](https://archive.org/details/aporee_22905_26605) by Carlos Felgueiras, [Napoli scoring at home](https://archive.org/details/aporee_67254_77805) by timmermans.noa, [Galatasaray v Gençlerbirliği, Türk Telekom Arena](https://archive.org/details/aporee_22882_26577) by emreyucelen, [TSV 1860 München v SC Verl](https://archive.org/details/aporee_60842_69928) by Gerhard Wicho, [France v USA, 2018](https://commons.wikimedia.org/wiki/File:Match_amical_France-USA_-_58241_spectateurs_-_Action_rat%C3%A9e_sur_faute_21h38.ogg) by Romainbehar
- Ball strikes: cut from ["Match de football", Aix-les-Bains](https://archive.org/details/aporee_59099_67822) by georgescastagne ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), cleaned up and shortened)
- Referee's whistle: a Fox 40 from [The Designer's Choice UCS Collection, Whistles](https://archive.org/details/Designers-Choice-Collection-Whistles) by Nicholas A. Judy (CC0)
- Table sounds: [Pool And Billiards SFX](https://papapleygames.itch.io/pool-and-billiards) by Suraj Kispotta (CC0)
- [three.js](https://threejs.org), PeerJS and [SimpleWebAuthn](https://simplewebauthn.dev) (MIT)
- Typefaces, all under the SIL Open Font License: [Sofia Sans](https://github.com/lettersoup/Sofia-Sans), [Gabarito](https://github.com/naipefoundry/gabarito), Alfa Slab One, Archivo, Barlow, Kalam, Saira Condensed and Saira Extra Condensed

Matchday's clubs, players and sponsors are fictional, including the players of the national teams. It is not connected with FIFA or any soccer association.
