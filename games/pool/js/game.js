// Turn flow, input and the heads-up display.
import { boardOf } from '../../../shared/boards.js';
import { luck, seeded } from '../../../shared/random.js';
import * as Hub from '../../../site/hub.js';

export function play() {
  const { W, H, R } = Physics;
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const SHOT_CLOCK = 40;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const store = {
    get() { try { return JSON.parse(localStorage.getItem('eight-ball')) || {}; } catch { return {}; } },
    set(v) { try { localStorage.setItem('eight-ball', JSON.stringify({ ...store.get(), ...v })); } catch { /* private mode */ } Hub.changed(); },
  };

  const view = new Render.View(canvas);
  let scene = null; // the 3D view, built once the fonts it paints with have loaded
  const G = {
    phase: 'menu', mode: 'cpu', rival: 'june', bots: [], strict: false, reach: 'medium', call: null, coach: null, names: ['You', 'June'], score: [0, 0], breaker: 0,
    game: Rules.GAMES[0], s: Rules.start(Rules.GAMES[0]), paused: false,
    balls: Rules.GAMES[0].rack(), angle: 0, power: 0, spin: { x: 0, y: 0 }, clock: SHOT_CLOCK,
    drops: [], rail: [], cueFade: 0, pov: false, lift: 0, placing: false, t: 0, acc: 0, wait: 0,
  };
  if (DEV) window.game = Object.assign(G, { step: (dt) => update(dt) });
  const cueBall = () => G.balls[0];
  const isCpu = (p = G.s.turn) => G.mode === 'cpu' && p > 0;
  const isRemote = (p = G.s.turn) => !!G.net && p !== G.net.seat;
  const away = (p) => isCpu(p) || isRemote(p); // someone else is at the table
  const seated = () => (G.mode === 'solo' ? 1 : G.game.players);
  const timed = () => seated() > 1;
  const be = (p, you, they) => `${G.names[p]} ${G.names[p] === 'You' ? you : they}`;
  const targets = () => G.game.targets(G.s, G.balls);
  const canPlay = () => G.phase === 'aim' && !away() && !G.paused;

  // ---- Rack and turn flow ----

  // Alone or against the computer, a rack counts for the leaderboards. The hub then says how the balls lie and how lucky the
  // computer is, and every shot is written down, so that the server can play the rack again and see what it brought.
  let run = null, daily = false, racking = false;
  const boardFor = (mode = G.mode, game = G.game) => (daily ? Hub.todays('pool') : mode === 'solo' && boardOf(`pool.${game.id}`) ? `pool.${game.id}` : mode === 'solo' || mode === 'cpu' ? 'pool.wins' : null);
  async function rackUp() {
    if (racking) return;
    racking = true;
    const board = boardFor();
    run = board && await Hub.take(board);
    racking = false;
    if (run) {
      if (run.setup.game) G.game = Rules.byId(run.setup.game);
      run.log = { game: G.game.id, strict: G.strict, shots: [], ...(G.mode === 'cpu' && { rival: G.rival, breaker: G.breaker }) };
    }
    hide('start', 'pause', 'over');
    newRack();
    bar.focus({ focusVisible: false });
    if (board) Hub.prepare(board);
  }

  // from: a snapshot of an online table to pick up, instead of a fresh rack.
  function newRack(from) {
    if (G.net) run = null;
    Rules.deal(run && seeded(run.setup.seed));
    Object.assign(G, {
      balls: G.game.rack(), s: Rules.start(G.game, G.breaker, G.strict, G.mode === 'solo'), phase: 'aim',
      drops: [], rail: [], paused: false, cueFade: 0, end: null, drag: null, dragBall: null,
    });
    if (G.net) { Object.assign(G.net, { queue: [], aim: null, ready: [false, false], pick: null }); hide('start', 'invite', 'join', 'over'); }
    if (from) {
      G.s = { ...G.s, ...from.s }; place(from.balls);
      G.rail = G.balls.filter((b) => b.n && !b.on).map((b) => ({ n: b.n, t: 1, v: 0 }));
    }
    $('pauseRule').textContent = G.s.strict ? `${G.game.blurb} ${G.game.strict}` : G.game.blurb;
    setGame(G.game);
    view.sprites.forEach((s, i) => { if (i) s.m = randomFace(); s.key = ''; });
    buildCards();
    $('hud').hidden = false;
    if (from && from.over) { finish(from.over, true); return; }
    beginTurn();
    if (G.net) bar.focus({ focusVisible: false });
    if (!G.s.isBreak) toast(G.names[G.s.turn] === 'You' ? 'Your shot' : `${G.names[G.s.turn]} to shoot`);
    else if (!G.pov || !G.placing || G.mode === 'friend' && seated() > 1) toast(G.names[G.s.turn] === 'You' ? 'Your break' : `${G.names[G.s.turn]} to break`);
  }
  function place(list) {
    G.balls.forEach((b, i) => Object.assign(b, { x: list[i][0], y: list[i][1], on: !!list[i][2], vx: 0, vy: 0, sx: 0, sy: 0, z: 0, moving: false }));
  }
  function randomFace() {
    const m = Render.faceUp(view.turned);
    Render.rollMatrix(m, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 60);
    return m;
  }

  function beginTurn() {
    G.phase = 'aim'; G.clock = SHOT_CLOCK; G.t = 0; G.cueFade = 0;
    G.call = null;
    setPower(0); setSpin(0, 0);
    const c = cueBall();
    const near = targets().sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    if (near) G.angle = Math.atan2(near.y - c.y, near.x - c.x);
    G.placing = !!G.s.hand && !away();
    G.cpu = null;
    if (isCpu()) {
      const c = G.cpu = { stage: 'think', t: 0, shot: null };
      c.gen = Brain.plan(G.s, Physics.cloneBalls(G.balls), G.bots[G.s.turn], run?.ticket ? { random: luck(run.setup.seed, run.log.shots.length) } : { hurry: () => c.t > 3.5 });
    }
    if (isRemote()) G.cpu = { stage: 'aim', remote: true }; // watched like the computer, driven by updateRemote
    if (G.cpu) closeSpin();
    document.title = G.net && !isRemote() ? 'Your shot - Pool Hall' : 'Pool Hall';
    paintPlayers();
    if (!store.get().helped) startCoach();
  }

  function shoot() {
    if (G.phase !== 'aim' || G.power < 0.02) return;
    const call = shownCall();
    Sound.unlock(); closeSpin(); if (!G.cpu) endCoach(true);
    G.shot = { call, power: G.power, speed: Physics.speedFor(G.power), side: G.spin.x, lift: G.spin.y };
    if (G.net) { const c = cueBall(); G.end = commit({ ...G.shot, angle: G.angle, x: c.x, y: c.y }); }
    G.phase = 'strike'; G.t = 0; G.drag = null; G.dragBall = null; G.placing = false;
    paintPlayers();
  }

  function contact() {
    const s = G.shot;
    run?.log.shots.push({ angle: G.angle, speed: s.speed, side: s.side, lift: s.lift, call: s.call, x: cueBall().x, y: cueBall().y });
    G.before = Physics.cloneBalls(G.balls);
    G.rec = Physics.recorder(); G.rec.call = s.call;
    G.phase = 'roll'; G.t = 0; G.acc = 0; G.wait = 0; G.cueFade = 1;
    Physics.strike(cueBall(), G.angle, s.speed, s.side, s.lift);
    Sound.cue(s.power, panOf(cueBall().x, cueBall().y));
  }

  const panOf = (x, y) => clamp((G.pov ? scene.toScreen(x, y) : view.toScreen(x, y)).x / innerWidth * 2 - 1, -1, 1);
  // A ball in the pocket: gravity takes it while it knocks against the back.
  function fall(d, dt) {
    d.t += dt / 0.36;
    d.vh -= 3400 * dt; d.h += d.vh * dt;
    d.x += d.vx * dt; d.y += d.vy * dt;
    view.sprites[d.n].roll(d.vx * dt, d.vy * dt, 0);
    const dx = d.x - d.p.x, dy = d.y - d.p.y, far = Math.hypot(dx, dy), wall = d.p.vis - R * 0.92, out = (d.vx * dx + d.vy * dy) / (far || 1);
    if (far > wall && out > 0) {
      d.vx = (d.vx - 1.35 * out * dx / far) * 0.7; d.vy = (d.vy - 1.35 * out * dy / far) * 0.7;
      d.x = d.p.x + dx / far * wall; d.y = d.p.y + dy / far * wall;
    }
  }

  function live(type, a, b, speed) {
    G.rec.emit(type, a, b, speed);
    const pan = panOf(a.x, a.y);
    if (type === 'hit') Sound.hit(speed, pan);
    else if (type === 'rail') Sound.rail(speed, pan);
    else {
      Sound.pot(speed, pan);
      G.drops.push({ n: a.n, x: a.x, y: a.y, vx: a.vx, vy: a.vy, p: Physics.POCKETS[b], t: 0, h: 0, vh: 0 });
      paintPlayers();
    }
  }

  const settle = () => (G.end ? resolve(G.end.v, G.end) : resolve(Rules.judge(G.s, G.before, G.rec)));

  const WHY = {
    scratch: 'Cue ball potted', miss: 'No ball hit', wrong: 'Wrong ball hit first', wrongpot: 'Wrong ball potted',
    norail: 'No ball reached a cushion', break: 'Weak break', time: 'Out of time',
  };
  const PLACE = { any: 'ball in hand', line: 'ball in hand behind the line', D: 'ball in hand in the D' };

  // Carry out a verdict from the rules: scores, balls coming back, whose turn is next.
  // Online, move holds the position the shooter's side settled on.
  function resolve(v, move) {
    const was = G.s;
    G.end = null;
    if (v.winner !== null) {
      G.s = { ...was, shots: was.shots + 1, pts: was.pts.map((p, i) => p + v.gain[i]) };
      return finish(v);
    }
    const off = G.balls.filter((b) => !b.on).map((b) => b.n);
    if (move) place(move.snap.balls); else Rules.restore(G.balls, v);
    const back = off.filter((n) => G.balls[n].on);
    G.rail = G.rail.filter((r) => !back.includes(r.n));
    back.forEach((n) => { view.sprites[n].key = ''; });
    if (v.rerack) Sound.rail(900);
    G.s = move ? { ...was, ...move.snap.s } : Rules.advance(was, v, G.balls);
    beginTurn();
    if (v.foul) {
      Sound.foul();
      const next = v.hand ? `. ${be(G.s.turn, 'have', 'has')} ${PLACE[v.hand]}`
        : v.cost && was.solo ? `. ${v.cost} points given away` : v.cost ? `. ${v.cost} points to ${G.names[v.next] === 'You' ? 'you' : G.names[v.next]}` : v.gain[was.turn] < 0 ? '. One point lost' : '';
      const more = G.s.free ? '. Free ball' : v.third ? `. Third in a row, ${G.game.foulCost} more lost` : G.s.fouls[was.turn] === 2 ? '. One more foul in a row ' + (G.game.foulOut ? 'loses the rack' : `costs ${G.game.foulCost}`) : '';
      toast(WHY[v.foul] + (v.cost && v.hand ? `, ${v.cost} points` : '') + next + more, true);
    } else if (v.assign) toast(`${be(was.turn, 'are', 'is')} ${v.assign[was.turn]}`);
    else if (v.note) toast(v.note.replace(/\{(\d)\}/, (_, p) => be(+p, 'are', 'is')));
    else if (G.game.id === 'eight' && G.s.groups && targets()[0].n === 8) toast(`${G.names[G.s.turn]}: pot the 8 to win`);
  }

  // Your best alone at each game, kept apart for strict rules: fewest shots, or most points at snooker.
  const bestKey = (game, strict) => game.id + (strict ? '+' : '');
  const bestOf = (game, strict) => store.get().bests?.[bestKey(game, strict)] ?? (game.id === 'practice' && !strict ? store.get().best : undefined);

  function finish(v, counted) {
    const solo = seated() === 1, lost = solo && v.winner > 0;
    G.phase = 'over'; G.placing = false; G.cpu = null; endCoach();
    if (!counted && !solo) { G.score[v.winner]++; G.breaker = (G.breaker + 1) % G.game.players; }
    paintRematch();
    paintPlayers();
    $('overT').textContent = lost ? 'Rack lost' : solo ? ({ snooker: 'Frame cleared', practice: 'Table cleared' }[G.game.id] || 'Rack won') : `${be(v.winner, 'win', 'wins')}`;
    const loser = G.names[G.s.turn];
    let why = v.why.replace('{L}', loser);
    if (solo && !lost) {
      if (G.s.solo) why += ` It took ${G.s.shots} shot${G.s.shots === 1 ? '' : 's'}.`;
      const best = bestOf(G.game, G.s.strict), points = G.game.id === 'snooker', now = points ? G.s.pts[0] : G.s.shots;
      if (best === undefined || (points ? now > best : now < best)) {
        store.set({ bests: { ...store.get().bests, [bestKey(G.game, G.s.strict)]: now } });
        if (best !== undefined) why += ` That beats your best of ${best}.`;
      } else why += ` Your best is ${best}.`;
    }
    $('overWhy').textContent = why;
    $('overScore').textContent = solo ? '' : `Racks won: ${G.names.map((n, i) => `${n} ${G.score[i]}`).join(', ')}`;
    if (!lost && !away(v.winner)) Sound.win(); else Sound.foul();
    $('overHub').hidden = true;
    if (run) Hub.report($('overHub'), run, run.log);
    setTimeout(() => { if (G.phase === 'over' && !offline() && !$('over').open) $('over').showModal(); }, 700);
  }

  // ---- Calling a pocket: under strict rules in games that ask for it ----
  //
  // The pocket nearest your object ball's path is called for you. Tap another one, or press P, to change it.

  function likelyPocket() {
    const { hit, bad } = Render.predict(G.balls, G.angle, new Set(targets().map((b) => b.n)), null, 'medium');
    if (!hit.ball || bad) return null;
    const a = Math.atan2(hit.ball.y - hit.y, hit.ball.x - hit.x);
    const miss = Physics.POCKET_AIM.map((p) => Math.abs(turnTo(a, Math.atan2(p.y - hit.ball.y, p.x - hit.ball.x))));
    return miss.indexOf(Math.min(...miss));
  }
  function shownCall() {
    if (!Rules.calls(G.s)) return null;
    if (G.phase === 'strike' || G.phase === 'roll') return G.shot.call ?? null;
    if (G.phase !== 'aim') return null;
    if (isRemote()) return G.net.aim && G.net.aim.q === G.net.snap.seq ? G.net.aim.k ?? null : null;
    if (G.cpu) return G.cpu.stage === 'aim' || G.cpu.stage === 'pull' ? G.cpu.shot.call ?? null : null;
    return G.call ?? (G.placing ? null : likelyPocket());
  }
  const pocketOnScreen = (k) => { const p = Physics.POCKETS[k]; return G.pov ? scene.toScreen(p.x, p.y, 20) : view.toScreen(p.x, p.y); };
  // Returns whether the tap was on a pocket and so called it.
  function tapPocket(e) {
    if (!Rules.calls(G.s)) return false;
    const far = Physics.POCKETS.map((_, k) => { const p = pocketOnScreen(k); return p.hidden ? Infinity : Math.hypot(p.x - e.clientX, p.y - e.clientY); });
    const near = Math.min(...far);
    if (near > (e.pointerType === 'mouse' ? 24 : 32)) return false;
    callPocket(far.indexOf(near));
    return true;
  }
  function callPocket(k) { G.call = k; if (!called) { called = true; store.set({ called }); } }
  let called = !!store.get().called;
  function drawCall() {
    const k = shownCall();
    if (k === null || !Physics.POCKETS[k]) return;
    const at = pocketOnScreen(k);
    if (!at.hidden) view.callTag(at, G.pov ? 13 : Math.max(11, Physics.POCKETS[k].vis * view.s * 0.72));
  }

  // ---- First-time help: a few steps shown beside the real controls on your first turn ----

  const LESSONS = {
    place: { text: 'Drag the cue ball to where you want it.', next: 'Next' },
    aim: { text: () => (G.reach === 'off' ? 'Drag left or right to turn your cue.' : 'Drag left or right to aim. The line shows where the cue ball will go.'), next: 'Next' },
    spin: { text: 'Tap this ball to choose where the cue strikes. Off centre adds spin.', next: 'Next', at: 'spinBtn' },
    shoot: { text: 'Pull this bar down for power, then let go to shoot. Push it back up to cancel.', at: 'power' },
  };
  function startCoach() {
    if (G.coach || !canPlay()) return;
    G.coach = { steps: [...(G.s.hand ? ['place'] : []), 'aim', 'spin', 'shoot'], i: 0 };
    lesson();
  }
  function lesson() {
    const c = G.coach, id = c.steps[c.i], l = LESSONS[id];
    Object.assign(c, { id, angle: G.angle, x: cueBall().x, y: cueBall().y, seen: false });
    if (id !== 'place') G.placing = false;
    $('coachText').textContent = typeof l.text === 'function' ? l.text() : l.text;
    $('coachNext').hidden = !l.next;
    $('coachDots').replaceChildren(...c.steps.map((_, i) => { const d = document.createElement('i'); d.className = i === c.i ? 'now' : i < c.i ? 'done' : ''; return d; }));
    $('coachDots').setAttribute('aria-label', `Step ${c.i + 1} of ${c.steps.length}`);
    for (const el of ['spinBtn', 'power']) $(el).classList.toggle('teach', l.at === el);
    $('coach').hidden = false;
    $('coach').dataset.step = id;
    $('coach').classList.remove('turn'); void $('coach').offsetWidth; $('coach').classList.add('turn');
  }
  function nextLesson() { const c = G.coach; if (c && c.i < c.steps.length - 1) { closeSpin(); c.i++; lesson(); } }
  // done: skipped or finished, so it does not come back by itself.
  function endCoach(done) {
    if (!G.coach) return;
    G.coach = null; $('coach').hidden = true;
    for (const el of ['spinBtn', 'power']) $(el).classList.remove('teach');
    if (done) store.set({ helped: true });
  }
  // Doing what a step asks moves on to the next one.
  function watchCoach() {
    const c = G.coach;
    if (!c) return;
    if (!canPlay()) { if (G.phase !== 'aim' || away()) endCoach(); return; }
    if (G.drag || G.dragBall) return;
    if (c.id === 'place' && (Math.hypot(cueBall().x - c.x, cueBall().y - c.y) > 4 || (G.pov && !G.placing))) nextLesson();
    else if (c.id === 'aim' && Math.abs(turnTo(c.angle, G.angle)) > 0.012) nextLesson();
    else if (c.id === 'spin') { if (!pop.hidden) c.seen = true; else if (c.seen) nextLesson(); }
  }
  $('coachNext').addEventListener('click', () => { nextLesson(); if ($('coachNext').hidden) bar.focus({ focusVisible: false }); });
  $('coachSkip').addEventListener('click', () => { endCoach(true); bar.focus({ focusVisible: false }); });

  // ---- Computer's turn, played out so you can follow it ----

  const turnTo = (a, b) => ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  function updateCpu(dt) {
    const c = G.cpu;
    c.t += dt;
    if (c.stage === 'think') {
      const until = performance.now() + 9;
      while (!c.shot && performance.now() < until) { const r = c.gen.next(); if (r.done) c.shot = r.value; }
      if (c.shot && c.t > 0.7) next(c.shot.pos ? 'place' : 'aim');
    } else if (c.stage === 'place') {
      const k = ease(clamp(c.t / 0.55, 0, 1)), b = cueBall();
      b.x = c.x + (c.shot.pos.x - c.x) * k; b.y = c.y + (c.shot.pos.y - c.y) * k;
      if (k >= 1) next('aim');
    } else if (c.stage === 'aim') {
      const k = ease(clamp(c.t / 0.8, 0, 1));
      G.angle = c.from + c.by * k;
      if (k >= 1) { G.angle = c.shot.angle; if (c.t > 1) next('pull'); }
    } else {
      // Two practice strokes, then the real one.
      const goal = Physics.powerFor(c.shot.speed), t = c.t;
      const k = t < 1.1 ? 0.28 * (1 - Math.cos(t / 0.55 * TAU)) / 2 : 1 - (1 - clamp((t - 1.1) / 0.6, 0, 1)) ** 2;
      setPower(goal * k);
      if (t > 1.8) { setSpin(c.shot.side, c.shot.lift); shoot(); }
    }
    function next(stage) {
      c.stage = stage; c.t = 0; c.x = cueBall().x; c.y = cueBall().y;
      c.from = G.angle; c.by = turnTo(G.angle, c.shot.angle);
    }
  }

  // ---- Online: two browsers, one table ----
  //
  // The player at the table works out the whole shot when they strike and sends the strike with
  // its result. Both screens play the same physics, then settle on that result. After every shot
  // each side keeps a numbered snapshot, so whoever has the later one brings the other up to date.

  const session = {
    get() { try { return JSON.parse(sessionStorage.getItem('pool-table')); } catch { return null; } },
    set(v) { try { if (v) sessionStorage.setItem('pool-table', JSON.stringify(v)); else sessionStorage.removeItem('pool-table'); } catch { /* private mode */ } },
  };
  const packBalls = (balls) => balls.map((b) => [b.x, b.y, b.on ? 1 : 0]);
  const packState = ({ game, ...rest }) => rest;
  const cleanName = (s) => { const n = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 14); return !n || /^you$/i.test(n) ? 'Friend' : n; };
  const show = (id) => { if (!$(id).open) $(id).showModal(); };
  const hide = (...ids) => ids.forEach((id) => { if ($(id).open) $(id).close(); });

  function remember() {
    const n = G.net;
    session.set({ seat: n.seat, code: n.code, id: n.id, name: n.name, friend: n.friend, snap: n.snap });
  }

  function sit(seat, code, old = {}) {
    G.mode = 'net';
    const n = G.net = {
      seat, code, id: old.id || Net.random(12), name: old.name || '', friend: old.friend || '', snap: old.snap || null,
      up: false, queue: [], aim: null, sent: '', sentAt: 0, ready: [false, false], pick: null,
    };
    n.line = Net.open(code, seat, n.id, {
      up() { if (G.net !== n) return; if (seat === 0) n.line.send({ t: 'info', name: n.name, game: G.game.id, strict: G.strict }); else if (n.name) hello(); },
      down() { if (G.net === n) lineDown(); },
      message(m) { if (G.net === n) try { hear(m); } catch (e) { console.warn('Ignored a message:', e); } },
      status(kind) { if (G.net === n) lineStatus(kind); },
    });
    if (n.snap) { load(n.snap); lineDown(); }
  }
  const hello = () => G.net.line.send({ t: 'hello', name: G.net.name, snap: G.net.snap, ready: G.net.ready[G.net.seat] });

  function hear(m) {
    const n = G.net, them = 1 - n.seat;
    if (m.t === 'info' && n.seat === 1) {
      $('joinT').textContent = `${cleanName(m.name)} wants to play ${Rules.byId(m.game).name.toLowerCase()}${m.strict && Rules.byId(m.game).strict ? ' with strict rules' : ''}`;
      setState('joinState', n.name ? 'Taking your seat' : '');
    } else if (m.t === 'hello') {
      n.friend = cleanName(m.name);
      if (n.seat === 0) hello();
      n.up = true; G.paused = false;
      hide('lost');
      if (goodSnap(m.snap) && m.snap.seq > (n.snap ? n.snap.seq : 0)) load(m.snap);
      else if (n.snap) { setNames(); paintPlayers(); }
      n.ready[them] = !!m.ready; paintRematch();
      if (G.phase === 'over') show('over');
      if (n.seat === 0 && !n.snap) { G.score = [0, 0]; G.breaker = 0; deal(G.game); } else tryDeal();
      remember();
    } else if (m.t === 'bye') { if (n.snap) friendLeft(); else if (n.seat === 1) setState('joinState', 'Your friend closed this table. Ask for a new link', false); }
    else if (!n.up) return;
    else if (m.t === 'deal' && n.seat === 1 && goodSnap(m.snap)) load(m.snap);
    else if (m.t === 'aim' && [m.a, m.p, m.sx, m.sy, m.x, m.y].every(Number.isFinite)) n.aim = m;
    else if (m.t === 'move') {
      const next = n.snap && m.snap && m.snap.seq === n.snap.seq + 1 && n.snap.s.turn === them && !n.snap.over;
      const shot = m.shot && [m.shot.angle, m.shot.speed, m.shot.power, m.shot.side, m.shot.lift, m.shot.x, m.shot.y];
      if (!next || !m.v || !goodSnap(m.snap) || (shot && !shot.every(Number.isFinite))) { if (!next) hello(); return; }
      n.snap = m.snap; n.queue.push(m); remember();
    } else if (m.t === 'ready') { n.ready[them] = true; paintRematch(); tryDeal(); }
    else if (m.t === 'pick') { n.pick = Rules.byId(m.id).id; n.ready = [false, false]; paintRematch(); }
  }
  function goodSnap(p) {
    if (!p || !Number.isInteger(p.seq) || !p.s || ![0, 1].includes(p.s.turn)) return false;
    const game = Rules.GAMES.find((g) => g.id === p.id);
    return !!game && game.players === 2 && Array.isArray(p.balls) && p.balls.length === game.rack().length
      && p.balls.every((b) => Array.isArray(b) && b.slice(0, 2).every(Number.isFinite))
      && [p.s.pts, p.score].every((l) => Array.isArray(l) && l.length === 2 && l.every(Number.isFinite));
  }

  function setNames() { const n = G.net; G.names = n.seat === 0 ? ['You', n.friend] : [n.friend, 'You']; }
  // Only the host racks, so both tables start from the same tiny gaps between balls.
  function deal(game) {
    const n = G.net;
    G.game = game; setNames(); newRack();
    n.snap = { seq: (n.snap ? n.snap.seq : 0) + 1, id: game.id, s: packState(G.s), balls: packBalls(G.balls), score: G.score.slice(), breaker: G.breaker, over: null };
    n.line.send({ t: 'deal', snap: n.snap });
    remember();
  }
  function load(snap) {
    G.net.snap = snap;
    G.game = Rules.byId(snap.id); G.score = snap.score.slice(); G.breaker = snap.breaker; G.strict = !!snap.s.strict;
    setNames(); newRack(snap); remember();
  }

  // Play a move of your own to its end, before anyone sees it, and send it. shot is null when time ran out.
  function commit(shot) {
    const n = G.net, before = Physics.cloneBalls(G.balls), after = Physics.cloneBalls(G.balls);
    let v;
    if (shot) {
      const rec = Physics.recorder(); rec.call = shot.call;
      Physics.strike(after[0], shot.angle, shot.speed, shot.side, shot.lift);
      for (let i = 0; i < 200000 && Physics.step(after, rec.emit); i++);
      v = Rules.judge(G.s, before, rec);
    } else v = Rules.timeout(G.s, before);
    const won = v.winner !== null, score = n.snap.score.slice();
    let s;
    if (won) { s = { ...G.s, pts: G.s.pts.map((p, i) => p + v.gain[i]) }; score[v.winner]++; }
    else { Rules.restore(after, v); s = Rules.advance(G.s, v, after); }
    n.snap = {
      seq: n.snap.seq + 1, id: G.game.id, s: packState(s), balls: packBalls(after), score,
      breaker: won ? 1 - n.snap.breaker : n.snap.breaker, over: won ? v : null,
    };
    const move = { t: 'move', shot, v, snap: n.snap };
    n.line.send(move); remember();
    return move;
  }

  // Your friend's turn: follow their cue as they aim, then play the shot they sent.
  function updateRemote(dt) {
    const n = G.net, c = cueBall();
    const move = n.queue.shift();
    if (move) {
      const s = move.shot;
      if (!s) { resolve(move.v, move); return; }
      c.x = s.x; c.y = s.y; G.angle = s.angle; setPower(s.power); setSpin(s.side, s.lift);
      G.shot = s; G.end = move; G.phase = 'strike'; G.t = 0;
      paintPlayers();
      return;
    }
    const a = n.aim;
    if (a && a.q === n.snap.seq) {
      const k = 1 - Math.exp(-dt * 14);
      G.angle += turnTo(G.angle, a.a) * k; setPower(G.power + (a.p - G.power) * k); setSpin(a.sx, a.sy);
      c.x += (a.x - c.x) * k; c.y += (a.y - c.y) * k;
    }
    if (timed()) { G.clock = Math.max(0, G.clock - dt); paintClock(); }
  }
  function sendAim() {
    const n = G.net, c = cueBall(), now = performance.now();
    if (now - n.sentAt < 70) return;
    const m = { t: 'aim', q: n.snap.seq, a: G.angle, p: G.power, sx: G.spin.x, sy: G.spin.y, x: c.x, y: c.y, k: shownCall() }, key = JSON.stringify(m);
    if (key === n.sent) return;
    n.sent = key; n.sentAt = now; n.line.send(m);
  }

  // Connection trouble, and leaving
  const offline = () => G.mode === 'net' && G.phase !== 'menu' && !(G.net && G.net.up);
  function setState(id, text, waiting = true) { $(id).textContent = text; $(id).classList.toggle('waiting', !!text && waiting); }
  function lineDown() {
    const n = G.net;
    n.up = false; n.aim = null;
    if (!n.snap) {
      if (n.seat === 0) setState('inviteState', 'Waiting for your friend to join'); else setState('joinState', 'Finding the table');
      return;
    }
    G.paused = true; G.drag = G.dragBall = null; closeSpin(); if (pull) { endPull(); setPower(0); }
    $('lostT').textContent = 'Connection lost';
    setState('lostState', `Reconnecting to ${n.friend}`);
    $('lostHelp').textContent = n.seat === 0 ? 'Your table is saved. If they closed the page, the same link brings them back.' : 'Your table is saved. The game carries on when you are both back.';
    $('lostLink').hidden = n.seat !== 0; $('lostLeave').textContent = 'Leave table';
    show('lost');
  }
  function lineStatus(kind) {
    const n = G.net, where = n.snap ? 'lostState' : n.seat === 0 ? 'inviteState' : 'joinState';
    const friend = n.friend || 'your friend';
    const text = {
      ready: n.snap ? `Waiting for ${friend} to come back` : 'Waiting for your friend to join',
      absent: n.snap ? `Waiting for ${friend} to come back` : 'Your friend is not at the table yet. Keep this page open and you will connect when they are back',
      blocked: 'Still trying. One of your networks may be blocking direct connections, so try another Wi-Fi or mobile data',
      offline: 'Cannot reach the internet. Trying again',
      full: 'Someone has already joined this table. Ask for a new link',
      unsupported: 'This browser cannot connect to other players. Try a current version of Chrome, Edge, Firefox or Safari',
    }[kind];
    const dead = kind === 'full' || kind === 'unsupported';
    setState(where, text, !dead);
    if (dead) { $('joinForm').hidden = true; session.set(null); }
  }
  function friendLeft() {
    const n = G.net;
    n.line.stop(); G.net = null; session.set(null); clearHash();
    G.paused = true; hide('pause', 'over'); closeSpin();
    $('lostT').textContent = `${n.friend} left the table`;
    setState('lostState', ''); $('lostHelp').textContent = `Racks won: You ${G.score[n.seat]}, ${n.friend} ${G.score[1 - n.seat]}`;
    $('lostLink').hidden = true; $('lostLeave').textContent = 'Back to menu';
    show('lost');
  }
  function leave() {
    if (G.net) { G.net.line.send({ t: 'bye' }); G.net.line.stop(); G.net = null; }
    session.set(null); clearHash();
    openStart();
  }
  const clearHash = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };

  // Next rack: either player can change the game, and it starts once both are ready.
  function paintRematch() {
    const n = G.net, on = !!n;
    $('rematch').hidden = !on; $('overReady').hidden = !on;
    $('change').textContent = on ? 'Leave table' : 'Change game';
    $('again').disabled = on && n.ready[n.seat];
    $('again').textContent = !on || !n.ready[n.seat] ? 'Rack again' : `Waiting for ${n.friend}`;
    if (!on) return;
    const id = n.pick || G.game.id;
    $('rematch').querySelectorAll('input').forEach((i) => { i.checked = i.value === id; });
    $('overReady').textContent = n.ready[1 - n.seat] ? `${n.friend} is ready` : '';
  }
  function tryDeal() {
    const n = G.net;
    if (n.seat === 0 && n.up && n.ready[0] && n.ready[1]) deal(Rules.byId(n.pick || G.game.id));
  }
  const pickGame = (id) => { const n = G.net; n.pick = id; n.ready = [false, false]; n.line.send({ t: 'pick', id }); paintRematch(); };

  const linkFor = (code) => `${location.origin + location.pathname}#join=${code}`;
  async function copyLink(button) {
    const text = linkFor(G.net.code), label = button.textContent;
    try { await navigator.clipboard.writeText(text); }
    catch { // clipboard blocked: fall back to selecting it
      show('invite'); $('link').focus(); $('link').select();
      if (!document.execCommand('copy')) return;
    }
    if (button.dataset.label) return;
    button.dataset.label = label; button.textContent = 'Copied';
    setTimeout(() => { button.textContent = button.dataset.label; delete button.dataset.label; }, 1600);
  }
  function openInvite(name) {
    sit(0, Net.newCode(), { name });
    $('link').value = linkFor(G.net.code);
    $('shareLink').hidden = !navigator.share;
    setState('inviteState', 'Setting up your table'); markInvite();
    hide('start'); show('invite'); $('copyLink').focus({ focusVisible: false });
    remember();
  }
  // The link names the table, not the game, so the host can change their mind after sending it.
  $('inviteGames').addEventListener('change', (e) => {
    form.game.value = e.target.value; pick(); store.set({ game: G.game.id });
    G.net.line.send({ t: 'info', name: G.net.name, game: G.game.id, strict: G.strict });
  });
  const markInvite = () => $('inviteGames').querySelectorAll('input').forEach((i) => { i.checked = i.value === G.game.id; });
  $('copyLink').addEventListener('click', (e) => copyLink(e.currentTarget));
  $('lostLink').addEventListener('click', (e) => copyLink(e.currentTarget));
  $('link').addEventListener('focus', () => $('link').select());
  $('shareLink').addEventListener('click', () => navigator.share({ title: 'Pool Hall', text: `Play ${G.game.name.toLowerCase()} with me`, url: linkFor(G.net.code) }).catch(() => {}));
  $('cancelInvite').addEventListener('click', leave);
  $('cancelJoin').addEventListener('click', leave);
  $('lostLeave').addEventListener('click', leave);
  $('invite').addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  $('join').addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  $('lost').addEventListener('cancel', (e) => e.preventDefault());
  $('joinForm').addEventListener('submit', (e) => {
    e.preventDefault(); Sound.unlock();
    G.net.name = cleanName($('joinName').value); store.set({ name: $('joinName').value.trim() });
    $('joinForm').hidden = true; setState('joinState', 'Taking your seat');
    hello(); remember();
  });
  $('rematch').addEventListener('change', (e) => pickGame(e.target.value));

  // Arriving by link, or coming back to a table after a reload. Says whether it took over from the menu.
  function arrive() {
    const code = (location.hash.match(/^#join=(.+)$/) || [])[1], old = session.get();
    if (old && Net.isCode(old.code) && (!code || code === old.code) && (old.snap || old.seat === 0)) {
      if (old.snap && !goodSnap(old.snap)) { session.set(null); return false; }
      sit(old.seat, old.code, old);
      if (!old.snap) { $('link').value = linkFor(old.code); $('shareLink').hidden = !navigator.share; setState('inviteState', 'Setting up your table'); markInvite(); show('invite'); }
      return true;
    }
    if (!code) return false;
    if (!Net.isCode(code)) { clearHash(); toast('That invite link is incomplete. Ask your friend to send it again', true); return false; }
    $('joinName').value = store.get().name || '';
    $('joinT').textContent = 'Join your friend’s table'; $('joinForm').hidden = false;
    setState('joinState', 'Finding the table');
    show('join');
    sit(1, code);
    return true;
  }
  addEventListener('hashchange', () => { if (location.hash.startsWith('#join=')) location.reload(); });

  // Browsers stop drawing a hidden tab. Keep an online table running so your friend is not left waiting.
  setInterval(() => {
    if (!document.hidden || !G.net || G.paused || G.phase === 'menu') return;
    const now = performance.now();
    let t = Math.min(90, (now - last) / 1000);
    last = now;
    for (; t > 0; t -= 0.05) update(Math.min(0.05, t));
  }, 500);

  // ---- Main loop ----

  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (!G.paused) update(dt);
    if (G.pov) drawPov(dt, now / 1000); else draw(now / 1000);
    paintView();
    if ($('start').open) drawHero(now);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    watchCoach();
    G.t += dt;
    if (G.phase === 'aim') {
      if (G.net && !isRemote()) sendAim();
      if (isRemote()) updateRemote(dt);
      else if (G.cpu) updateCpu(dt);
      else if (timed()) {
        if (!G.coach || G.net) G.clock -= dt; // no hurry while learning, unless a friend is waiting
        paintClock();
        if (G.clock <= 0) {
          G.drag = null; G.dragBall = null; endPull();
          if (G.net) { const move = commit(null); resolve(move.v, move); }
          else { run?.log.shots.push({ late: true, x: cueBall().x, y: cueBall().y }); resolve(Rules.timeout(G.s, G.balls)); }
        }
      }
    } else if (G.phase === 'strike') {
      if (G.t >= 0.09) contact();
    } else if (G.phase === 'roll') {
      G.acc += dt;
      let going = true;
      while (G.acc >= Physics.DT && going) { going = Physics.step(G.balls, live); G.acc -= Physics.DT; }
      for (const b of G.balls) {
        if (b.rx || b.ry || b.rz) { view.sprites[b.n].roll(b.rx, b.ry, b.rz); b.rx = b.ry = b.rz = 0; }
      }
      G.cueFade = Math.max(0, G.cueFade - dt * 1.7);
      if (!going) { G.wait += dt; if (G.wait > 0.35 && !G.drops.length) settle(); }
    }
    for (const d of G.drops) {
      fall(d, dt);
      if (d.t >= 1 && d.n) G.rail.push({ n: d.n, t: 0, v: 0 });
    }
    G.drops = G.drops.filter((d) => d.t < 1);
    G.rail.forEach((r) => {
      if (r.t < 1) { r.v += dt * 3.4; r.t = Math.min(1, r.t + r.v * dt); view.sprites[r.n].roll(0, r.v * dt * 420, 0);
        if (r.t === 1) Sound.tray(G.rail.length > 1);
      }
    });
    Sound.roll(G.phase === 'roll' ? G.balls.reduce((t, b) => t + (b.on ? Math.hypot(b.vx, b.vy) : 0), 0) : 0);
  }

  function draw(time) {
    view.clear();
    if (G.phase !== 'menu') view.returnRail(G.rail);
    const at = (b) => view.toScreen(b.x, b.y);
    for (const b of G.balls) if (b.on) { const p = at(b); view.shadow(p.x, p.y, G.dragBall && !b.n ? 0.35 : 0); }
    for (const d of G.drops) {
      const k = clamp(-d.h / 130, 0, 1), p = view.toScreen(d.x, d.y);
      view.ball(d.n, p.x, p.y, 1 - k * 0.38, 1 - k * k);
    }
    if (G.game.home && G.phase !== 'menu') {
      G.game.home.slice(0, seated()).forEach((k, p) => view.pocketTag(k, initial(p), p === G.s.turn));
    }
    const aiming = G.phase === 'aim' || G.phase === 'strike';
    const c = cueBall();
    if (aiming && G.s.hand && !G.cpu && G.phase === 'aim') drawHand(c, time);
    drawCall();
    for (const b of G.balls) if (b.on) { const p = at(b); view.ball(b.n, p.x, p.y, G.dragBall && !b.n ? 1.12 : 1); }
    if (aiming && !G.dragBall) {
      const show = !G.cpu || G.cpu.stage === 'aim' || G.cpu.stage === 'pull';
      if (show) view.guide(G.balls, G.angle, new Set(targets().map((b) => b.n)), planned(), G.reach);
      const pull = G.phase === 'strike' ? G.shot.power * (1 - Math.min(1, G.t / 0.09) ** 2) : G.power;
      if (!G.cpu || G.cpu.stage !== 'place') {
        const ox = -Math.sin(G.angle) * G.spin.x * 6, oy = Math.cos(G.angle) * G.spin.x * 6;
        view.cue(c.x + ox, c.y + oy, G.angle, R + (G.phase === 'strike' ? 0 : 6) + pull * 170, Math.min(1, 0.2 + G.t * 5));
      }
    } else if (G.cueFade > 0 && G.before) {
      const b = G.before[0];
      view.cue(b.x, b.y, G.angle, followThrough(), Math.min(1, G.cueFade * 2));
    }
  }

  // The tip carries on through where the ball was, then the cue is drawn back as it fades.
  function followThrough() {
    const k = 1 - G.cueFade, reach = 22 + 46 * G.shot.power;
    return R - reach * Math.sin(Math.min(1, k * 2.6) * Math.PI / 2) * (1 - Math.max(0, k - 0.5));
  }
  // Pace and spin for the aiming guide; a medium shot until you pull the cue back.
  const planned = () => ({ speed: Physics.speedFor(G.power > 0.03 ? G.power : 0.42), side: G.spin.x, lift: G.spin.y });

  function drawPov(dt, time) {
    G.follow = followThrough; G.planned = planned();
    scene.render(G, view, new Set(targets().map((b) => b.n)), G.paused ? 0 : dt, time, still.matches);
    const g = view.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (G.game.home && G.phase !== 'menu') {
      G.game.home.slice(0, seated()).forEach((k, p) => {
        const w = Physics.POCKETS[k], at = scene.toScreen(w.x, w.y, 58), mine = p === G.s.turn;
        if (at.hidden) return;
        g.globalAlpha = mine ? 1 : 0.6; g.fillStyle = mine ? '#e9bd5d' : '#0c1322'; g.strokeStyle = '#fff8'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(at.x, at.y, 15, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = mine ? '#241304' : '#fff'; g.font = '700 17px "Barlow Semi Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(initial(p), at.x, at.y + 1); g.globalAlpha = 1;
      });
    }
    drawCall();
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (canPlay() && !G.placing) drawGauge(g);
  }

  // Power arc beside the cue ball, with the spin you have dialled in at its centre.
  function drawGauge(g) {
    const c = cueBall(), at = scene.toScreen(c.x, c.y), r = view.small || view.turned ? 20 : 25;
    const x = Math.min(view.vw - r - 74, at.x + R * scene.pixels(c.x, c.y) + r * 2.1), y = at.y, a0 = Math.PI / 2, sweep = Math.PI;
    g.lineCap = 'butt'; g.lineWidth = r * 0.3;
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.arc(x, y, r, a0, a0 - sweep, true); g.stroke();
    if (G.power > 0) {
      g.strokeStyle = G.power < 0.45 ? '#f7d633' : G.power < 0.8 ? '#f79a1c' : '#ff4a38';
      g.beginPath(); g.arc(x, y, r, a0, a0 - sweep * G.power, true); g.stroke();
    }
    g.fillStyle = '#f4eedf'; g.beginPath(); g.arc(x, y, r * 0.52, 0, TAU); g.fill();
    g.fillStyle = '#d63328'; g.beginPath(); g.arc(x + G.spin.x * r * 0.34, y - G.spin.y * r * 0.34, r * 0.12, 0, TAU); g.fill();
  }

  // Ring and arrows around a cue ball you are allowed to move.
  function drawHand(c, time) {
    const g = view.g;
    view.apply(g);
    g.fillStyle = 'rgba(200,230,255,.09)';
    if (G.s.hand === 'line') g.fillRect(0, 0, 250, H);
    if (G.s.hand === 'D') { g.beginPath(); g.arc(205, 250, 83, Math.PI / 2, Math.PI * 1.5); g.fill(); }
    const pulse = still.matches || G.dragBall ? 0 : Math.sin(time * 4) * 2;
    g.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(c.x, c.y); g.rotate(i * Math.PI / 2); g.translate(R + 8 + pulse, 0);
      g.beginPath(); g.moveTo(9, 0); g.lineTo(0, -6.5); g.lineTo(0, 6.5); g.closePath();
      g.shadowColor = 'rgba(0,10,30,.6)'; g.shadowBlur = 6; g.fill(); g.restore();
    }
  }

  // ---- Watching: walk around the table while someone else plays or the balls run ----

  const canLook = () => G.pov && !!scene && !G.paused && !canPlay() && (G.phase === 'aim' || G.phase === 'strike' || G.phase === 'roll');
  const fingers = new Map();
  let walked = !!store.get().walked;
  function looked() { if (!walked) { walked = true; store.set({ walked }); } }
  canvas.addEventListener('pointerdown', (e) => {
    if (!canLook() || e.button > 0) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (!canLook()) { fingers.clear(); return; }
    const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
    const span = () => Math.hypot(f.x - other.x, f.y - other.y) || 1;
    const was = other ? span() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    if (other) scene.walk(dx * 0.0025, dy * 0.002, was / span()); else scene.walk(dx * 0.0055, dy * 0.0042);
    looked();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => fingers.delete(e.pointerId));
  function lookKey(e) {
    const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.11] }[e.key];
    if (step) scene.walk(...step); else if (e.key.toLowerCase() === 'c') scene.sit(); else return;
    looked(); e.preventDefault();
  }

  // ---- Table input: drag turns the cue, tap points it, drag the cue ball when in hand ----

  function overCueBall(w, touch) { const c = cueBall(); return Math.hypot(w.x - c.x, w.y - c.y) < Math.max(R * 1.8, (touch ? 30 : 18) / view.s); }
  const pointAt = (e) => (G.pov ? scene.toWorld(e.clientX, e.clientY) : view.toWorld(e.clientX, e.clientY));
  const onCueBall = (e, w) => (G.pov ? !!scene.ballAt(e.clientX, e.clientY, [cueBall()], e.pointerType === 'mouse' ? 1.3 : 2.4) : overCueBall(w, e.pointerType !== 'mouse'));
  function moveCueBall(x, y) {
    const c = cueBall(), at = Rules.clampHand(G.s.hand, x, y);
    if (Physics.isFree(G.balls, at.x, at.y)) Object.assign(c, at);
  }

  canvas.addEventListener('pointerdown', (e) => {
    Sound.unlock(); closeSpin();
    if (!canPlay() || G.drag || G.dragBall || e.button > 0) return;
    canvas.setPointerCapture(e.pointerId);
    const w = pointAt(e);
    if (G.s.hand && onCueBall(e, w) && (!G.pov || G.placing)) G.dragBall = { id: e.pointerId, dx: cueBall().x - w.x, dy: cueBall().y - w.y };
    else G.drag = { id: e.pointerId, w, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, moved: false };
    cursor(e, w);
  });
  canvas.addEventListener('pointermove', (e) => {
    const w = pointAt(e);
    if (G.dragBall?.id === e.pointerId) moveCueBall(w.x + G.dragBall.dx, w.y + G.dragBall.dy);
    else if (G.drag?.id === e.pointerId) {
      const d = G.drag, c = cueBall();
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
      d.moved = true;
      if (G.pov) {
        // Look left and right like a head on a neck: slow drags are fine, quick ones cover ground.
        const dx = e.clientX - d.px, dy = e.clientY - d.py;
        d.px = e.clientX; d.py = e.clientY; G.placing = false;
        G.angle += dx * 0.0007 * (1 + Math.min(Math.abs(dx), 14) * 0.28);
        G.lift = clamp(G.lift + dy * 0.0032, 0, 1);
      } else if (Math.hypot(w.x - c.x, w.y - c.y) > R && Math.hypot(d.w.x - c.x, d.w.y - c.y) > R) {
        G.angle += turnTo(Math.atan2(d.w.y - c.y, d.w.x - c.x), Math.atan2(w.y - c.y, w.x - c.x));
      }
      d.w = w;
    }
    cursor(e, w);
  });
  const release = (e) => {
    if (G.dragBall?.id === e.pointerId) G.dragBall = null;
    if (G.drag?.id === e.pointerId) {
      const { w, moved } = G.drag, c = cueBall();
      if (G.pov && !moved && e.type === 'pointerup') tapPov(e, w);
      else if (!moved && e.type === 'pointerup' && !tapPocket(e) && Math.hypot(w.x - c.x, w.y - c.y) > R) G.angle = Math.atan2(w.y - c.y, w.x - c.x);
      G.drag = null;
    }
    cursor(e, pointAt(e));
  };
  // Tap a ball to aim at its middle, the cloth to aim there, or your cue ball to pick it up.
  function tapPov(e, w) {
    const c = cueBall(), ball = scene.ballAt(e.clientX, e.clientY, G.balls, 1.1);
    if (ball === c) { if (G.s.hand) G.placing = true; return; }
    if (!ball && tapPocket(e)) return;
    const to = ball || w;
    if (Math.hypot(to.x - c.x, to.y - c.y) > R) G.angle = nearest(Math.atan2(to.y - c.y, to.x - c.x));
    G.placing = false;
  }
  const nearest = (a) => G.angle + turnTo(G.angle, a);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (canLook()) { scene.walk(0, 0, Math.exp(clamp(e.deltaY, -120, 120) * 0.0012)); looked(); } else if (canPlay()) G.angle += Math.sign(e.deltaY) * (e.shiftKey ? 0.0006 : 0.003); }, { passive: false });
  function cursor(e, w) {
    canvas.className = canLook() ? 'look' : !canPlay() ? 'wait' : G.dragBall ? 'grabbing' : G.s.hand && onCueBall(e, w) ? 'grab' : '';
  }

  // ---- Power bar ----

  const bar = $('power');
  let pull = null;
  function setPower(p) {
    G.power = clamp(p, 0, 1);
    bar.style.setProperty('--p', G.power);
    const pct = Math.round(G.power * 100);
    bar.setAttribute('aria-valuenow', pct);
    bar.querySelector('output').textContent = `${pct}%`;
    bar.classList.toggle('pull', G.power > 0 && !away());
  }
  function endPull() { pull = null; }
  bar.addEventListener('pointerdown', (e) => {
    Sound.unlock(); closeSpin();
    if (!canPlay() || pull || e.button > 0) return;
    bar.setPointerCapture(e.pointerId);
    G.placing = false;
    pull = { id: e.pointerId, y: e.clientY }; setPower(0);
  });
  bar.addEventListener('pointermove', (e) => { if (pull?.id === e.pointerId) setPower((e.clientY - pull.y) / (bar.clientHeight * 0.72)); });
  bar.addEventListener('pointerup', (e) => { if (pull?.id === e.pointerId) { endPull(); if (G.power > 0.03) shoot(); else setPower(0); } });
  bar.addEventListener('pointercancel', (e) => { if (pull?.id === e.pointerId) { endPull(); setPower(0); } });

  // ---- Spin ----

  const pop = $('spinPop'), pad = $('spinPad'), spinBtn = $('spinBtn');
  function setSpin(x, y) {
    const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    G.spin = { x, y };
    for (const el of [pad, spinBtn]) { el.style.setProperty('--sx', x); el.style.setProperty('--sy', y); }
  }
  function closeSpin(refocus) { if (!pop.hidden) { pop.hidden = true; spinBtn.setAttribute('aria-expanded', 'false'); if (refocus) bar.focus(); } }
  spinBtn.addEventListener('click', () => {
    if (!pop.hidden) return closeSpin();
    if (!canPlay()) return;
    pop.hidden = false; spinBtn.setAttribute('aria-expanded', 'true'); pad.focus({ focusVisible: false });
  });
  const padAt = (e) => { const b = pad.getBoundingClientRect(); setSpin((e.clientX - b.left - b.width / 2) / (b.width * 0.32), -(e.clientY - b.top - b.height / 2) / (b.height * 0.32)); };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); padAt(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) padAt(e); });
  $('spinReset').addEventListener('click', () => setSpin(0, 0));
  pop.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (k) { setSpin(G.spin.x + k[0], G.spin.y + k[1]); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'Escape' || (e.key === 'Enter' && e.target === pad)) { closeSpin(true); e.preventDefault(); e.stopPropagation(); }
  });

  // ---- Keyboard ----

  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (pull) { endPull(); setPower(0); } else openPause();
      return;
    }
    if (e.key.toLowerCase() === 'v') { setPov(!G.pov); return; }
    if (canLook()) { lookKey(e); return; }
    if (!canPlay()) return;
    if (e.key.toLowerCase() === 'c' && G.pov) { stand(); return; }
    if (e.key.toLowerCase() === 'p' && Rules.calls(G.s)) { callPocket(((shownCall() ?? -1) + 1) % 6); return; }
    if (G.pov && G.placing && /^(Arrow|Enter| )/.test(e.key)) G.placing = false;
    const fine = e.shiftKey ? 0.0006 : 0.006, c = cueBall();
    const flip = view.turned && !G.pov;
    const walk = { w: [0, -3], a: [-3, 0], s: [0, 3], d: [3, 0] }[e.key.toLowerCase()];
    if (e.key === 'ArrowLeft') G.angle -= fine;
    else if (e.key === 'ArrowRight') G.angle += fine;
    else if (e.key === 'ArrowDown') setPower(G.power + 0.03);
    else if (e.key === 'ArrowUp') setPower(G.power - 0.03);
    else if (e.key === 'Home' && e.target === bar) setPower(0);
    else if (e.key === 'End' && e.target === bar) setPower(1);
    else if (walk && G.s.hand && G.pov) {
      const a = G.placing ? 0 : G.angle, f = -walk[1], r = walk[0];
      moveCueBall(c.x + Math.cos(a) * f - Math.sin(a) * r, c.y + Math.sin(a) * f + Math.cos(a) * r);
    } else if (walk && G.s.hand) flip ? moveCueBall(c.x - walk[1], c.y + walk[0]) : moveCueBall(c.x + walk[0], c.y + walk[1]);
    else if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.closest?.('button') || e.repeat || pull) return;
      if (G.power > 0.02) shoot(); else toast('Set the power with the down arrow first');
    } else return;
    e.preventDefault();
  });

  // ---- Heads-up display ----

  let cards = [];
  const icons = {};
  const initial = (p) => G.names[p].match(/\d$/)?.[0] || G.names[p][0];
  function icon(look) {
    if (!icons[look]) {
      icons[look] = document.createElement('canvas');
      const m = Render.faceUp(false); Render.rollMatrix(m, 3, 2, 0);
      Render.paintBall(icons[look], look, m, 28, false);
    }
    const c = document.createElement('canvas'); c.width = c.height = icons[look].width;
    c.getContext('2d').drawImage(icons[look], 0, 0);
    return c;
  }
  function buildCards() {
    const row = $('players'), n = seated();
    row.dataset.count = n;
    cards = Array.from({ length: n }, (_, p) => {
      const card = $('card').content.firstElementChild.cloneNode(true);
      card.classList.toggle('flip', p > 0 || n !== 2);
      return card;
    });
    if (n === 2) row.replaceChildren(cards[0], $('score'), cards[1]); else row.replaceChildren($('score'), ...cards);
    $('score').hidden = n !== 2;
    paintPlayers();
  }
  // A card shows either a row of balls or a running score, whichever its game keeps.
  function paintCard(el, p) {
    const c = G.game.card(G.s, G.balls, p), row = el.querySelector('.slots'), tally = el.querySelector('.tally');
    el.querySelector('.name').textContent = G.s.solo ? `${G.s.shots} shot${G.s.shots === 1 ? '' : 's'}` : G.names[p];
    el.querySelector('.group').textContent = [c.label, G.s.fouls[p] ? `${G.s.fouls[p]} foul${G.s.fouls[p] > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
    tally.hidden = c.tally === undefined; row.hidden = !c.slots;
    if (!tally.hidden) tally.textContent = c.tally;
    if (!c.slots) return;
    const key = c.slots.join();
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      row.style.setProperty('--n', c.slots.length);
      row.replaceChildren(...c.slots.map((n, i) => {
        const s = document.createElement('span'); s.className = 'slot';
        if (n) { const b = icon(n); b.dataset.n = n; b.className = 'in'; b.style.animationDelay = `${i * 45}ms`; s.append(b); }
        return s;
      }));
    }
    let left = 0;
    row.querySelectorAll('canvas').forEach((b) => {
      const on = G.balls[b.dataset.n].on; left += on;
      if (on === b.classList.contains('gone')) b.className = on ? 'in' : 'gone';
    });
    row.setAttribute('aria-label', c.slots[0] ? `${left} left` : 'Open table');
  }
  function paintPlayers() {
    cards.forEach((el, p) => {
      el.classList.toggle('on', p === G.s.turn && G.phase !== 'over');
      paintCard(el, p);
    });
    $('score').textContent = `${G.score[0]}–${G.score[1]}`;
    bar.setAttribute('aria-disabled', !(G.phase === 'aim' && !away()));
    canvas.classList.toggle('wait', !canPlay());
    paintClock();
  }
  function paintClock() {
    cards.forEach((card, p) => {
      const el = card.querySelector('.clock'), mine = timed() && p === G.s.turn && G.phase === 'aim' && !isCpu(p);
      const s = Math.max(0, Math.ceil(G.clock));
      el.style.setProperty('--gone', mine ? 100 * (1 - G.clock / SHOT_CLOCK) : 0);
      const text = mine ? String(s) : initial(p);
      const b = el.querySelector('b'); if (b.textContent !== text) b.textContent = text;
      el.classList.toggle('late', mine && s <= 10);
    });
  }
  let toastTimer;
  function toast(text, bad = false) {
    const t = $('toast');
    t.textContent = text; t.className = bad ? 'show bad' : 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), bad ? 2800 : 1900);
  }

  // ---- 3D and top view ----

  function setPov(on) {
    if (!scene) return;
    G.pov = on; G.drag = G.dragBall = null;
    store.set({ pov: on });
    layout();
  }
  function stand() {
    if (G.s.hand) { G.placing = !G.placing; if (!G.placing) G.lift = 0; }
    else G.lift = G.lift > 0.4 ? 0 : 1;
  }
  $('viewBtn').addEventListener('click', () => { setPov(!G.pov); bar.focus({ focusVisible: false }); });
  $('standBtn').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14l7-7 7 7M12 7v11"/></svg>';
  $('standBtn').addEventListener('click', () => { if (canPlay()) stand(); bar.focus({ focusVisible: false }); });
  function setGame(game) { view.setGame(game); scene?.setGame(game); }

  let shown = '';
  function paintView() {
    const up = G.placing || G.lift > 0.4, tip = G.pov && canPlay() && G.placing && !G.coach, ask = !tip && !called && !G.coach && canPlay() && Rules.calls(G.s), watch = canLook(), hint = watch && !walked && !!G.cpu;
    const key = [G.pov, up, tip, ask, watch, hint, G.s.isBreak].join();
    if (key === shown) return;
    shown = key;
    $('viewBtn').hidden = !scene; $('viewBtn').textContent = G.pov ? 'Top' : '3D';
    const s = $('standBtn'); s.hidden = !G.pov || watch; if (watch) canvas.className = 'look'; s.setAttribute('aria-pressed', up); s.setAttribute('aria-label', up ? 'Get down on the shot' : 'Stand up'); s.title = up ? 'Get down (C)' : 'Stand up (C)';
    if (tip) $('prompt').textContent = (G.s.isBreak ? 'Your break. ' : '') + 'Drag the cue ball into place, then tap where you want to aim';
    if (hint) $('prompt').textContent = 'Drag to walk around the table. Scroll or pinch to move closer';
    if (ask) $('prompt').textContent = 'The brass target marks your called pocket. Tap another pocket to change it';
    $('prompt').classList.toggle('show', tip || ask || hint);
  }

  function layout() {
    view.resize(); scene?.resize();
    document.body.classList.toggle('pov', G.pov);
    const { box, turned, small, s, vh } = view, st = document.body.style;
    document.body.classList.toggle('turned', turned);
    const ph = Math.min(box.h * 0.72, 470);
    const set = (k, v) => st.setProperty(k, `${v}px`);
    set('--px', box.x); set('--pw', box.w); set('--ty', box.y); set('--th', box.h);
    set('--powh', ph); set('--powy', box.y + (box.h - ph) / 2);
    set('--powx', Math.max(8, box.x - (small || turned ? 48 : 68)));
    if (G.pov) { // the table fills the screen, so the controls sit on its edges
      const w = Math.min(innerWidth - 180, 1060), h = Math.min(vh * 0.58, 440);
      set('--px', (innerWidth - w) / 2); set('--pw', w); set('--ty', turned ? 170 : small ? 84 : 132); set('--th', 0);
      set('--powh', h); set('--powy', turned ? vh - h - 90 : (vh - h) / 2 + (small ? 22 : 30)); set('--powx', turned || small ? 10 : 24);
    }
  }
  addEventListener('resize', layout);

  // ---- Dialogs ----

  function openPause() {
    if (G.phase === 'menu' || G.phase === 'over') return;
    closeSpin(); G.drag = G.dragBall = null; if (pull) { endPull(); setPower(0); }
    G.paused = !G.net; // a friend online keeps playing while you read this
    $('pauseT').textContent = G.net ? 'Menu' : 'Paused';
    $('rerack').hidden = !!G.net; $('quit').textContent = G.net ? 'Leave table' : 'Quit';
    $('pause').showModal();
  }
  $('menuBtn').addEventListener('click', openPause);
  // Focus goes to the power bar so Space shoots instead of reopening the menu.
  $('pause').addEventListener('close', () => { G.paused = offline(); bar.focus({ focusVisible: false }); });
  $('resume').addEventListener('click', () => $('pause').close());
  $('rerack').addEventListener('click', rackUp);
  $('quit').addEventListener('click', () => { $('pause').close(); leave(); });
  $('teach').addEventListener('click', () => { store.set({ helped: false }); $('pause').close(); G.paused = offline(); startCoach(); });
  $('reach').addEventListener('change', (e) => { G.reach = e.target.value; store.set({ reach: G.reach }); });
  $('sound').addEventListener('change', (e) => { Sound.muted = !e.target.checked; store.set({ muted: Sound.muted }); });
  $('again').addEventListener('click', () => {
    if (G.net) { G.net.ready[G.net.seat] = true; G.net.line.send({ t: 'ready' }); paintRematch(); tryDeal(); return; }
    rackUp();
  });
  $('change').addEventListener('click', () => { $('over').close(); leave(); });
  for (const id of ['start', 'over']) $(id).addEventListener('cancel', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden && canPlay() && !G.net) openPause(); });

  const form = $('setup');
  let heroStart = 0;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  function openStart() {
    Object.assign(G, { phase: 'menu', placing: false, balls: G.game.rack(), drops: [], rail: [], cueFade: 0, paused: false, cpu: null });
    run = null; daily = false; Rules.deal(null);
    endCoach(); $('hud').hidden = true; $('toast').className = ''; document.title = 'Pool Hall';
    hide('invite', 'join', 'lost', 'over', 'pause');
    pick(); // the game may have changed at an online table, or your best in practice
    heroStart = performance.now();
    show('start');
    form.querySelector('.main').focus({ focusVisible: false });
  }
  const { seats } = Brain;
  let wanted = 'cpu'; // the opponent you chose, kept while you look at a game that cannot have it
  // Picking a game renames the page's heading, swaps its ball and re-racks the table behind.
  function pick(first) {
    const game = Rules.byId(form.game.value), solo = game.players === 1;
    $('title').textContent = game.name; $('blurb').textContent = game.blurb;
    $('modes').disabled = solo;
    // A link seats one friend, and cutthroat means nothing without others to knock out.
    for (const i of form.mode) i.disabled = game.players === 3 && (i.value === 'net' || i.value === 'solo');
    form.mode.value = solo ? 'solo' : [...form.mode].find((i) => i.value === wanted && !i.disabled) ? wanted : wanted === 'net' ? 'friend' : 'cpu';
    const invite = !solo && form.mode.value === 'net', alone = form.mode.value === 'solo', best = bestOf(game, form.strict.checked);
    $('levels').hidden = invite; $('nameRow').hidden = !invite;
    $('levels').disabled = solo || form.mode.value !== 'cpu';
    const rival = Brain.player(form.rival.value);
    $('about').hidden = invite; $('about').textContent = alone ? 'Every shot is yours, with no clock.' + (best === undefined ? '' : ` Your best is ${best} ${game.id === 'snooker' ? 'point' : 'shot'}${best === 1 ? '' : 's'}.`) : $('levels').disabled ? '' : rival.about + (game.players === 3 ? ` ${seats(rival.id)[1].name} plays too.` : '');
    $('strictNote').textContent = game.strict;
    $('go').textContent = invite ? 'Create invite link' : 'Break';
    const board = game.players > 1 && boardFor(form.mode.value, game);
    if (board) Hub.prepare(board);
    if (game !== G.game || first) {
      if (!first) heroStart = performance.now() - 350;
      G.game = game; G.s = Rules.start(game); G.balls = game.rack();
      setGame(game);
    }
  }
  form.addEventListener('change', (e) => { if (e.target.name === 'mode') wanted = e.target.value; pick(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault(); Sound.unlock();
    G.mode = G.game.players === 1 ? 'friend' : form.mode.value; G.rival = form.rival.value; G.strict = form.strict.checked;
    store.set({ strict: G.strict });
    const n = seated();
    G.names = n === 1 ? ['You'] : G.mode === 'friend' ? Array.from({ length: n }, (_, i) => `Player ${i + 1}`)
      : ['You', ...seats(G.rival).slice(0, n - 1).map((p) => p.name)];
    G.bots = [null, ...seats(G.rival).map((p) => p.id)];
    if (G.mode === 'net') {
      store.set({ game: G.game.id, mode: 'net', name: $('myName').value.trim() });
      openInvite(cleanName($('myName').value));
      return;
    }
    G.score = Array(n).fill(0); G.breaker = 0;
    store.set({ game: G.game.id, mode: wanted, rival: G.rival });
    rackUp();
  });

  // Today's challenge: the same rack for everyone, played alone.
  function playToday() {
    Sound.unlock();
    Object.assign(G, { mode: 'solo', names: ['You'], score: [0], breaker: 0, strict: form.strict.checked });
    daily = true;
    rackUp();
  }
  $('today').addEventListener('click', playToday);
  addEventListener('hub:progress', () => { if (G.phase === 'menu') pick(); });

  // The game's ball rolls in on the start screen, then leans towards the pointer.
  addEventListener('pointermove', (e) => { tilt.tx = (e.clientX / innerWidth - 0.4) * 9; tilt.ty = (e.clientY / innerHeight - 0.5) * 9; });
  const hero = $('eight');
  function drawHero(now) {
    const size = hero.clientWidth, r = size / 2 * Math.min(devicePixelRatio || 1, 1.5) - 1;
    if (r < 5) return;
    const t = still.matches ? 1 : clamp((now - heroStart) / 1300, 0, 1), off = -Math.pow(1 - t, 3) * (innerWidth * 0.6);
    tilt.x += (tilt.tx - tilt.x) * 0.08; tilt.y += (tilt.ty - tilt.y) * 0.08;
    const m = Render.faceUp(false);
    Render.rollMatrix(m, off * R / (size / 2), 0, 0);
    if (!still.matches) Render.rollMatrix(m, tilt.x, tilt.y, 0);
    const look = Render.lookOf(G.game.hero, G.game.plain), key = m.map((v) => v.toFixed(3)).join() + r + look;
    if (key !== drawHero.key) { Render.paintBall(hero, look, m, r, false); drawHero.key = key; }
    hero.style.transform = `translateX(${off}px)`;
  }

  // ---- Start ----

  const saved = store.get(), sent = Rules.GAMES.find((g) => `pool.${g.id}` === Hub.wanted); // the board they chose on the hub
  if (sent) { saved.game = sent.id; saved.mode = 'solo'; } else if (/^pool\./.test(Hub.wanted)) saved.mode = 'cpu';
  if ([...form.mode].some((i) => i.value === saved.mode)) wanted = saved.mode;
  const rival = Brain.player(saved.rival || { easy: 'dot', hard: 'vera' }[saved.level]).id;
  $('levels').append(...Brain.PLAYERS.map((p) => {
    const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span');
    i.type = 'radio'; i.name = 'rival'; i.value = p.id; i.checked = p.id === rival;
    t.append(p.name); l.append(i, t);
    return l;
  }));
  form.strict.checked = G.strict = !!saved.strict;
  if (['off', 'short', 'medium', 'long'].includes(saved.reach)) G.reach = saved.reach;
  $('reach').querySelectorAll('input').forEach((i) => { i.checked = i.value === G.reach; });
  const chips = (name, list, on) => list.map((g) => {
    const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span');
    i.type = 'radio'; i.name = name; i.value = g.id; i.checked = g === on; t.textContent = g.name;
    l.append(i, t);
    return l;
  });
  $('games').append(...chips('game', Rules.GAMES, Rules.byId(saved.game)));
  $('inviteGames').append(...chips('invited', Rules.GAMES.filter((g) => g.players === 2)));
  $('rematch').append(...chips('regame', Rules.GAMES.filter((g) => g.players === 2)));
  $('myName').value = saved.name || '';
  Sound.muted = !!saved.muted; $('sound').checked = !Sound.muted;
  layout();
  const fonts = ['700 40px "Barlow Semi Condensed"', '400 40px "Alfa Slab One"'].map((f) => document.fonts.load(f).catch(() => {}));
  Promise.race([Promise.all(fonts), new Promise((r) => setTimeout(r, 1500))]).then(() => {
    // Without WebGL the game simply stays in the top view.
    try { if (window.Scene3D) scene = new Scene3D($('scene')); } catch (e) { console.warn('3D view unavailable:', e.message); }
    G.pov = !!scene && saved.pov !== false;
    $('levels').querySelectorAll('span').forEach((t, i) => t.prepend(icon(Brain.PLAYERS[i].face))); // their numbers need the font
    layout(); pick(true);
    if (!arrive()) { openStart(); if (Hub.daily) playToday(); }
    requestAnimationFrame(frame);
  });
}
