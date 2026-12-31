import { DurableObject } from 'cloudflare:workers';
import { wouldPlay } from '../shared/replay.js';

// Works out again what the hard chess computer would play. That takes seconds for each move, so every move gets a
// Referee of its own: none of them runs out of processor time, and the leaderboard stays free for everyone else.
export class Referee extends DurableObject {
  agrees(setup, moves) { return wouldPlay(setup, moves); }
}
