"""One-worker sample journal. File-backed mode needs an explicitly initialised file."""
from contextlib import closing
from pathlib import Path
import hashlib
import os
import sqlite3

INITIAL = {'A': 2, 'B': 1}
ISSUE = 'Sample revision issued'
SHEETS = Path(__file__).resolve().parent / 'issued'


def drawings():
    return {(key, rev): (SHEETS / f'{key}-{rev}.pdf').read_bytes()
            for key, start in INITIAL.items() for rev in (start, start + 1)}


def reserve(path):
    if not path.is_absolute() or Path(__file__).resolve().parent in path.resolve().parents:
        raise ValueError('Use an absolute private path outside the application.')
    os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))


def connect(path, mode):
    if not path.is_absolute() or not path.is_file() or path.stat().st_mode & 0o077:
        raise ValueError('Expected an existing private file with mode 0600.')
    db = sqlite3.connect(path.resolve().as_uri() + '?mode=' + mode, uri=True,
                         check_same_thread=False)
    db.execute('PRAGMA trusted_schema=OFF')
    db.execute('PRAGMA foreign_keys=ON')
    return db


def initialise(db):
    with db:
        db.execute('CREATE TABLE drawings(sheet TEXT, rev INTEGER, digest TEXT NOT NULL, PRIMARY KEY(sheet,rev))')
        db.execute('''CREATE TABLE activity(id INTEGER PRIMARY KEY, sheet TEXT NOT NULL,
                    rev INTEGER NOT NULL, pin TEXT NOT NULL, action TEXT NOT NULL,
                    role TEXT NOT NULL, actor TEXT NOT NULL, at INTEGER NOT NULL,
                    FOREIGN KEY(sheet,rev) REFERENCES drawings(sheet,rev))''')
        db.executemany('INSERT INTO drawings VALUES(?,?,?)', manifest())
        db.execute('PRAGMA user_version=1')


def manifest():
    return [(s, r, hashlib.sha256(pdf).hexdigest()) for (s, r), pdf in drawings().items()]


def validate(db):
    if (db.execute('PRAGMA user_version').fetchone() != (1,)
            or db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]
            or db.execute('PRAGMA foreign_key_check').fetchone()
            or db.execute('SELECT * FROM drawings ORDER BY sheet, rev').fetchall() != manifest()):
        raise ValueError('Journal or drawing set does not match this application.')
    revisions = INITIAL.copy()
    for key, rev, action, role in db.execute('SELECT sheet,rev,action,role FROM activity ORDER BY id'):
        if action == ISSUE:
            if role != 'Owner' or revisions[key] != INITIAL[key]:
                raise ValueError('Invalid issue history.')
            revisions[key] += 1
        if rev != revisions[key]:
            raise ValueError('Unexpected revision in activity history.')
    return revisions


def prepare(destination, source=None):
    """Initialise, back up or restore to a new file, never over a working journal."""
    reserve(destination)
    try:
        with closing(connect(destination, 'rw')) as dest:
            if source is None:
                initialise(dest)
            else:
                with closing(connect(source, 'ro')) as src:
                    src.backup(dest)
            validate(dest)
    except BaseException:
        destination.unlink(missing_ok=True)
        raise


class Journal:
    def __init__(self, path=None):
        self.persistent = path is not None
        if self.persistent:
            self.db = connect(Path(path), 'rw')
        else:
            self.db = sqlite3.connect(':memory:', check_same_thread=False)
            initialise(self.db)
        try:
            self.revisions = validate(self.db)
            # Keep checks independent of the in-memory activity window.
            with self.db:
                self.db.execute("""CREATE TABLE IF NOT EXISTS site_checks(
                    id INTEGER PRIMARY KEY, sheet TEXT NOT NULL, rev INTEGER NOT NULL,
                    pin TEXT NOT NULL, reason TEXT NOT NULL, actor TEXT NOT NULL,
                    role TEXT NOT NULL, raised INTEGER NOT NULL, reviewed INTEGER, reviewer TEXT,
                    FOREIGN KEY(sheet,rev) REFERENCES drawings(sheet,rev))""")
        except BaseException:
            self.db.close()
            raise
        self.db.row_factory = sqlite3.Row

    def recent(self, limit=60):
        return [dict(row) for row in self.db.execute(
            'SELECT sheet,rev,pin,action,role,actor AS "by",at FROM activity ORDER BY id DESC LIMIT ?', (limit,))]

    def checks(self, actor=None):
        return [dict(row) for row in self.db.execute("""
            SELECT id,sheet,rev,pin,reason,role,raised,reviewed FROM site_checks
            WHERE (? IS NULL OR actor=?) ORDER BY reviewed IS NOT NULL, id DESC""", (actor, actor))]

    def append(self, event, *, reason=None, review=None):
        with self.db:
            if reason:
                cursor = self.db.execute("""INSERT INTO site_checks(sheet,rev,pin,reason,actor,role,raised)
                    VALUES(:sheet,:rev,:pin,:reason,:by,:role,:at)""", dict(event,reason=reason))
                event['action'] = f"Check #{cursor.lastrowid} · {reason}"
            if review is not None:
                updated = self.db.execute("""UPDATE site_checks SET reviewed=:at, reviewer=:by
                    WHERE id=:check AND sheet=:sheet AND rev=:rev AND pin=:pin AND reviewed IS NULL""",
                    dict(event,check=review))
                if updated.rowcount != 1:
                    raise ValueError('Check no longer pending.')
                event['action'] = f'Check #{review} reviewed'
            self.db.execute('''INSERT INTO activity(sheet,rev,pin,action,role,actor,at)
                             VALUES(:sheet,:rev,:pin,:action,:role,:by,:at)''', event)
            if not self.persistent:
                self.db.execute('DELETE FROM activity WHERE id <= last_insert_rowid()-60')
        self.revisions[event['sheet']] = event['rev']


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Prepare a new sample journal or copy a trusted one')
    parser.add_argument('destination', type=Path)
    parser.add_argument('--copy-from', type=Path)
    args = parser.parse_args()
    prepare(args.destination, args.copy_from)
    print('Verified new sample journal', args.destination)
