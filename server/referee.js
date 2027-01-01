import { DurableObject } from 'cloudflare:workers';
import { settle } from '../shared/replay.js';

// Works out again what the computer would play, at pool and at hard chess. That can take seconds, so the work is split
// and every part gets a Referee of its own: none of them runs out of processor time, and the leaderboard stays free for
// everyone else.
export class Referee extends DurableObject {
  agrees(game, setup, log, doubt) { return settle(game, setup, log, doubt); }
}
