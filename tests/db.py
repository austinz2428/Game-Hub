# Looks into a local test database, or changes it: python tests/db.py <state folder> "<sql>" '["values"]'
import glob, json, sqlite3, sys


def open_db(folder):
    file = next(f for f in glob.glob(folder + '/**/*.sqlite', recursive=True) if 'D1' in f and 'metadata' not in f)
    return sqlite3.connect(file, timeout=15)


if __name__ == '__main__':
    c = open_db(sys.argv[1])
    rows = c.execute(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else []).fetchall()
    c.commit()
    print(json.dumps(rows))
