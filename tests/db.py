# Looks into a local test database, or changes it: python tests/db.py <state folder> "<sql>" '["values"]'
# Makes a run look as if it began earlier: python tests/db.py <state folder> --age '{ "body", "sig" }' <seconds>
import base64, glob, hashlib, hmac, json, sqlite3, sys


def open_db(folder):
    file = next(f for f in glob.glob(folder + '/**/*.sqlite', recursive=True) if 'D1' in f and 'metadata' not in f)
    return sqlite3.connect(file, timeout=15)


def aged(folder, ticket, seconds):
    sign = lambda key, body: base64.b64encode(hmac.new(key, body.encode(), hashlib.sha256).digest()).decode()
    for file in glob.glob(folder + '/**/*Board/*.sqlite', recursive=True):  # every board has a key of its own
        try:
            keys = sqlite3.connect(file, timeout=15).execute('SELECT key FROM secret').fetchall()
        except sqlite3.OperationalError:
            continue
        for (key,) in keys:
            if sign(key, ticket['body']) == ticket['sig']:
                run = json.loads(ticket['body'])
                body = json.dumps({**run, 'issued': run['issued'] - seconds * 1000}, separators=(',', ':'))
                return {'body': body, 'sig': sign(key, body)}
    raise SystemExit('No board gave out this ticket')


if __name__ == '__main__' and sys.argv[2] == '--age':
    print(json.dumps(aged(sys.argv[1], json.loads(sys.argv[3]), int(sys.argv[4]))))
elif __name__ == '__main__':
    c = open_db(sys.argv[1])
    rows = c.execute(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else []).fetchall()
    c.commit()
    print(json.dumps(rows))
