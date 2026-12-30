"""A server test, run on Postgres: python on_postgres.py <test file> (from web/server, with DATABASE_URL set).

The tests set up SQLite for themselves. This gives the same test the store the live site uses, and leaves its checks as they are.
"""
import os
import sys

DSN = os.environ["DATABASE_URL"]
sys.path.insert(0, os.getcwd())
import db  # noqa: E402


class Conn:
    """What a test asks of SQLite's own connection, asked of Postgres."""
    def __init__(self, store):
        self.store = store

    def execute(self, sql, params=()):
        with self.store._tx() as cur:
            cur.execute(sql.replace("?", "%s"), params)
            self.rows = [tuple(r) for r in cur.fetchall()] if cur.description else []
        return self

    def fetchall(self):
        return self.rows

    def commit(self):
        pass


db.PostgresStore._conn = property(Conn)
src = open(sys.argv[1], encoding="utf-8").read()
want = {'os.environ.pop("DATABASE_URL", None)': "pass",
        'SQLiteStore(os.environ["NIMROD_DB"])': "PostgresStore(os.environ['DATABASE_URL'])",
        "import SQLiteStore, _later": "import PostgresStore, _later"}
for a, b in want.items():
    src = src.replace(a, b)
src = src.replace("import app as appmod  # noqa: E402", "import app as appmod\nassert type(appmod.store).__name__ == 'PostgresStore'\n"
                  "print('store:', type(appmod.store).__name__)")
exec(compile(src, os.path.abspath(sys.argv[1]), "exec"), {"__name__": "__main__", "__file__": os.path.abspath(sys.argv[1])})
