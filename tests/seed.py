# Fills a local test database with made-up players, for taking pictures: python tests/seed.py <state folder>
import hashlib, random, sys, time, datetime
from db import open_db
c = open_db(sys.argv[1]); random.seed(4); now = int(time.time() * 1000); day = datetime.datetime.utcnow().strftime('%Y-%m-%d')
people = [('Ada', 'stripe.amber.ink.A'), ('Grace H', 'rays.coral.cream.*crown'), ('Kai', 'waves.aqua.ink.*wave'), ('Hedy', 'dots.lilac.ink.HL'), ('Mae', 'halves.sky.cream.*moon'), ('Joan', 'checks.cream.ink.*pawn'), ('Rosalind', 'rings.pink.ink.51'), ('Bao', 'stripe.lime.ink.8'), ('Ines', 'rays.sky.ink.*star'), ('Theo', 'plain.coral.ink.T'), ('Yuki', 'waves.pink.cream.*heart'), ('Maximilian Featherst', 'halves.lime.coral.MF'), ('Sol', 'dots.amber.coral.*bolt')]
ids = []
for i, (n, b) in enumerate(people):
    tag = hashlib.md5(n.encode()).hexdigest()[:16]; ids.append('seed' + tag)
    c.execute('INSERT OR IGNORE INTO users (id, tag, name, created, badge) VALUES (?,?,?,?,?)', ('seed' + tag, tag, n, now - i * 86400000 * 3, b))
boards = {'pool.wins': (1, 34, -1), 'pool.run': (2, 9, -1), 'chess.wins': (1, 27, -1), 'chess.captures': (9, 212, -1), 'waves.total': (1800, 41200, -1), 'waves.longest': (64, 318, -1), 'football.wins': (1, 22, -1), 'football.goals': (2, 61, -1), 'pool.eight': (9, 22, 1), 'pool.nine': (4, 15, 1), 'pool.ten': (8, 20, 1), 'pool.snooker': (22, 61, -1), 'chess.easy': (14, 40, 1), 'chess.medium': (21, 58, 1), 'chess.hard': (33, 70, 1), 'waves.kaimana': (520, 962, -1), 'waves.reef': (480, 940, -1), 'waves.outer': (510, 985, -1), f'daily.{day}.pool': (8, 19, 1), f'daily.{day}.chess': (22, 51, 1), f'daily.{day}.waves': (610, 948, -1)}
wins = {'football.amateur': 5, 'football.pro': 3, 'football.legend': 2, f'daily.{day}.football': 3}  # the biggest win on each board
def score(b):
    if b not in wins: lo, hi, sign = boards[b]; return sign * random.randint(lo, hi)
    by, against = random.randint(0, wins[b]), random.choice((0, 0, 0, 1, 1, 2)); return -(by * 100 + by + against)
for b in [*boards, *wins]:
    for i in random.sample(ids, random.randint(7, 13)): c.execute('INSERT OR REPLACE INTO scores VALUES (?,?,?,?)', (b, i, score(b), now - random.randint(0, 9) * 3600000))
c.commit(); print(len(people), 'players')
