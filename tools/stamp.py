#!/usr/bin/env python3
"""Version stamp for the games: `?v=<hash>` on every local module import and asset.

Why: the site is served with `Cache-Control: max-age=600`. Right after a deploy, a
returning browser can keep an old module from its cache and fetch a new one next to
it. The old module then imports a name the new one no longer exports, the game fails
to start and shows the "navigateur récent" poster (seen on Firefox, 2026-12-04).

With a stamp, a new deploy imports new URLs, so a browser loads either the whole old
set or the whole new set, never a mix. The stamp is a hash of the game folder's own
files with the stamps stripped, so it only moves when the content does.

    python3 tools/stamp.py          # write the stamps (run before committing a game change)
    python3 tools/stamp.py --check  # fail if a stamp is missing or stale
"""
import hashlib
import re
import sys
from pathlib import Path

GAMES = Path(__file__).resolve().parent.parent / 'docs' / 'jeux'
# a local import ('./x.js'), or a path to the folder's own assets ('assets/…'), with an optional stamp
REF = re.compile(r"""(?P<q>['"])(?P<path>\./[\w-]+\.js|assets/[\w.-]+)(?:\?v=[0-9a-f]*)?(?P=q)""")


def files(game):
    return sorted(p for p in game.rglob('*') if p.is_file() and (p.suffix in ('.js', '.html') or p.parent.name == 'assets'))


def text(p):
    return p.suffix in ('.js', '.html')


def stamp_of(game):
    h = hashlib.sha1()
    for p in files(game):
        b = p.read_bytes()
        if text(p):
            b = REF.sub(lambda m: m['q'] + m['path'] + m['q'], b.decode()).encode()
        h.update(p.relative_to(game).as_posix().encode() + b'\0' + b)
    return h.hexdigest()[:10]


def main():
    check = '--check' in sys.argv[1:]
    bad = []
    for game in sorted(d for d in GAMES.iterdir() if d.is_dir()):
        v = stamp_of(game)
        for p in files(game):
            if not text(p):
                continue
            old = p.read_text()
            new = REF.sub(lambda m: f"{m['q']}{m['path']}?v={v}{m['q']}", old)
            if new != old:
                if check:
                    bad.append(p.relative_to(GAMES.parent.parent))
                else:
                    p.write_text(new)
        print(f'{game.name}: v={v}')
    if bad:
        print('FAIL: stale version stamps in', *bad, '-> run `make stamp` and commit', sep='\n  ')
        sys.exit(1)


if __name__ == '__main__':
    main()
