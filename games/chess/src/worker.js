import { LEVELS } from '../../../shared/boards.js';
import { luck } from '../../../shared/random.js';
import { Position, think } from './engine.js';
onmessage = ({ data: { id, moves, level, seed } }) => {
  const p = new Position(); for (const m of moves) p.make(m);
  postMessage({ id, move: think(p, LEVELS[level], luck(seed, moves.length)).move });
};
