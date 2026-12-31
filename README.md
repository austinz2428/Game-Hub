<p align="center">
  <img src="assets/logo.svg" width="96" alt="Game Hub logo">
</p>

<h1 align="center">Game Hub</h1>

Four browser games in one menu, with one account, live leaderboards and a new challenge every day.

![The title screen: the Game Hub logo and a short menu over a photo of a pool break](assets/screenshot.jpg)

The front page is a title screen: the logo, a short list, and a full-screen photo of whichever game you point at.

- **Pool Hall**: eight games from 8 ball to snooker
- **Across the board**: chess at a 3D table
- **Overhead**: big-wave surfing

![A game of chess in progress against Duska, a night moth, at a table in a library](assets/chess.jpg)
- **Matchday**: football under floodlights, with clubs, national teams and a cup

![Today's leaderboard for Matchday, with made-up players](assets/leaderboards.jpg)

## Play it here

Double-click `Play.bat`, or run `npm ci` once and then `npm start`, and open http://localhost:4200. Accounts and scores are kept in `.wrangler/state` on this computer. Use `localhost`, not `127.0.0.1`: passkeys only work there.

No email is really sent from your own computer. What the hub would send, such as the code for a new account, is in the test inbox at http://localhost:4200/api/mail.

## How it fits together

One Cloudflare Worker serves the pages and the API.

| Folder | What is in it |
| --- | --- |
| `site/` | The front page, the account page, the account window, and `hub.js`, which each game uses to talk to the hub |
| `games/` | The four games, adapted from their own projects |
| `server/` | The Worker: accounts, emails, saves, and `board.js`, the Durable Object behind each leaderboard |
| `assets/` | The logo, which is also the site's icon, the link preview, and the pictures above |
| `shared/` | What the browser and the server must agree on: boards, daily challenges, badges, password rules, and replaying a run |

Accounts, saved progress and scores are in a D1 database. Every leaderboard has its own Durable Object, which hands out runs, checks them, and sends new standings to everyone looking at the board.

A browser never sends a score. It gets a signed ticket that says which rack, game, wave or match to play, and sends back what the player did. The server plays that again and works out the score itself. A ticket counts once, and a run has to have taken as long as it would in real life. This stops made-up scores, but not somebody who lets a chess engine or a bot play for them.

The replay only works if every browser and the server get exactly the same numbers, so the game rules use the maths in `shared/fix.js` instead of `Math.sin` and the like.

## Accounts

An account starts with an email address, confirmed with six digits. Then the player picks a name, makes a badge, and chooses how to sign in: a passkey, a password, or a code by email each time. A backup code can be made for when nothing else works.

On `/account/` players change their name, badge, address and password, add passkeys, turn on two-step sign-in, sign out other devices, choose emails, hide from the leaderboards, clear a game, download their data and delete the account. Changes to the way in ask for proof if the last sign-in was more than 15 minutes ago.

- Passwords are stored as scrypt hashes. A Durable Object (`keeper.js`) works them out, because that takes more processor time than one request may use on Workers Free.
- Sessions, emailed codes and backup codes are stored only as hashes.
- Asking for a code gives the same answer whether or not the address has an account.
- Two emails are up to the player: losing first place, at most once a day for each board, and yesterday's challenge results, sent at 00:05 UTC. Emails about the safety of the account always go out.

## Tests

```
npm test             # replays real runs of every game, and refuses made-up ones
npm run test:site    # plays the site in Chromium: accounts, emails, boards, saves, each game
```

The site tests need Python, which they use to change the test database. `npm test` takes about a minute, most of it in chess. `node tests/browsers.mjs` plays each game in WebKit and Firefox and checks that the server gets the same result.

`node build.mjs --dev` makes a test build in `.test-site` that lets the tests steer the games. Never deploy that one: it can play by itself.

`node tests/look.mjs <folder>` takes pictures of every screen, and `node tests/photo.mjs` takes the menu's photos inside the games.

## Put it online

It has to be a Worker, because Cloudflare Pages can't hold Durable Objects by itself.

1. `npx wrangler login`
2. `npx wrangler d1 create game-hub`, then put the id it prints in `wrangler.toml`
3. `npx wrangler d1 migrations apply DB --remote`
4. `npm run build`
5. `npx wrangler deploy`

Before step 4, set up email, because nobody can make an account without it:

1. Add a domain to the same Cloudflare account and turn on Email Sending for it: `npx wrangler email sending enable example.com`
2. In `wrangler.toml`, set `SITE` to the address people will open and `MAIL_FROM` to an address at that domain

On the free Workers plan, email only reaches addresses you have verified in Cloudflare. Sending to anybody needs Workers Paid.

Wrangler needs Node 22 or newer. Passkeys belong to the address they were made on, so choose the final address before people make accounts.

## Credits

- Surfers and footballers: made with MakeHuman / MPFB assets (CC0)
- Running and kicking motion: Carnegie Mellon University motion capture database, mocap.cs.cmu.edu (created with funding from NSF EIA-0196217)
- Sea sounds: ["Oceanwavescrushing"](https://commons.wikimedia.org/wiki/File:Oceanwavescrushing.ogg) by Luftrum ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), cut and looped); public domain: [strong sea waves, Brighton](https://archive.org/details/aporee_27515_31722) by RorySmith, [wave punch, Funchal](https://archive.org/details/aporee_28097_32376) by maciej janasik, [under water, Tenby](https://archive.org/details/aporee_52930_60490) by david.j.pitt
- Table sounds: [Pool And Billiards SFX](https://papapleygames.itch.io/pool-and-billiards) by Suraj Kispotta (CC0)
- [three.js](https://threejs.org), PeerJS and [SimpleWebAuthn](https://simplewebauthn.dev) (MIT)
- Typefaces, all under the SIL Open Font License: [Sofia Sans](https://github.com/lettersoup/Sofia-Sans), [Gabarito](https://github.com/naipefoundry/gabarito), Alfa Slab One, Archivo, Barlow, Kalam, Saira Condensed and Saira Extra Condensed

Matchday's clubs, players and sponsors are fictional, including the players of the national teams. It is not connected with FIFA or any football association.
- Football crowds, all marked public domain or CC0: [Benfica v Vitória de Setúbal, Estádio da Luz](https://archive.org/details/aporee_22905_26605) by Carlos Felgueiras, [Napoli scoring at home](https://archive.org/details/aporee_67254_77805) by timmermans.noa, [Galatasaray v Gençlerbirliği, Türk Telekom Arena](https://archive.org/details/aporee_22882_26577) by emreyucelen, [TSV 1860 München v SC Verl](https://archive.org/details/aporee_60842_69928) by Gerhard Wicho, [France v USA, 2018](https://commons.wikimedia.org/wiki/File:Match_amical_France-USA_-_58241_spectateurs_-_Action_rat%C3%A9e_sur_faute_21h38.ogg) by Romainbehar
- Ball strikes: cut from ["Match de football", Aix-les-Bains](https://archive.org/details/aporee_59099_67822) by georgescastagne ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), cleaned up and shortened)
- Referee's whistle: a Fox 40 from [The Designer's Choice UCS Collection, Whistles](https://archive.org/details/Designers-Choice-Collection-Whistles) by Nicholas A. Judy (CC0)
