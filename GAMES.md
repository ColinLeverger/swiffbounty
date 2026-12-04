---
project: swiffbounty
type: plan
status: current
updated: 2026-12-04
---

# Release games: six songs, six games

**TLDR.** Each of the six upcoming songs gets its own mini-game, released with it.
Game 1 is *Police Won't Stop Me*. It is online as an unlisted demo with placeholder
music. Every game lives in `docs/jeux/<folder>/`. It stays unlisted until its release
day. The release song is never committed before that day. Next step: review the demo,
then build game 2 on the same engine.

## The six releases

| # | Song | Game | Folder | State |
|---|------|------|--------|-------|
| 1 | Police Won't Stop Me | Burst the wall (hammer golf, words as targets, beat sync, on-beat streak that opens the music, daily wall, challenge links) | `docs/jeux/demo-e56bf18937e2/` | Unlisted demo, placeholder music |
| 2 | TBD | TBD | — | — |
| 3 | TBD | TBD | — | — |
| 4 | TBD | TBD | — | — |
| 5 | TBD | TBD | — | — |
| 6 | TBD | TBD | — | — |

## Rules for every game

- **One folder per game, always two levels deep:** `docs/jeux/<folder>/`. Shared files
  are reached with `../../assets/…` (Three.js in `assets/js/vendor/three/`, site logos,
  fonts). Renaming the folder on release day therefore breaks nothing.
- **A demo is unlisted.** Its folder is `demo-<random hex>`, it carries
  `<meta name="robots" content="noindex, nofollow, noarchive">` and `DEMO = true` in
  `config.js`, and no site page, sitemap or robots.txt names it. `make unlisted` checks
  all of this and `make smoke` runs it first.
- **Unlisted is not secret.** The GitHub repository is public: anyone who browses it
  can see a demo's code and folder name. Nothing that must stay secret goes in `docs/`.
- **The release song stays out of git until release day.** Local copies live in
  `private/` (ignored). A demo plays a song already published on the site. Each game's
  `config.js` holds its music path and its beat grid (`BPM`, `BEAT_OFFSET`), measured
  with `tools/beat-detect.py`.
- **Each game keeps its own record** (`STORAGE_KEY` in `config.js`), so the scores
  of different games never mix.

## Release-day checklist for one game

1. Copy the song from `private/` to `docs/assets/audio/`. Point `ASSETS.music` at it.
   Set `BPM` and `BEAT_OFFSET` to the values measured for that song (game 1: 138.00 BPM,
   first beat 0.487 s).
2. Set `PRESAVE_URL` (or the streaming link). Set `DEMO = false`.
3. Remove the robots `noindex` meta. Add the Open Graph tags (title, description, image).
4. `git mv docs/jeux/demo-<hex> docs/jeux/<song-slug>`. Update `GAME` in the Makefile.
   Retire the demo URL: it then returns 404.
5. Link the game from the site (FR and EN home pages). `make unlisted` will then fail:
   restrict its check to the remaining demo folders.
6. `make smoke`, then test on real phones (iOS Safari, Android Chrome) and Firefox.
   Then push.

## Engine reuse for games 2 to 6

Game 1's modules split into two groups. Generic: `toon.js`, `post.js`, `fx.js`,
`audio.js`, `avatar.js` (Swiff's rig), the beat clock, `boot.js`, the HUD and share
image, and three small modules written to be reused as they are:

- `seed.js`: a PRNG seeded by a string, and the local date. Same date, same run: the
  "wall of the day" everyone plays.
- `challenge.js`: the challenge link codec (`?d=YYYYMMDD&s=<score>&n=<name>`). It
  validates the date, clamps the score and strips the name to letters, digits and
  spaces (16 at most). The page still renders the name with `textContent` only.
- `musicfilter.js`: routes the music element through a low-pass filter and a gain, so
  the music opens up as the player does well. Create it inside the first tap (iOS).

Specific to game 1: `game.js`, `wall.js`, `cops.js`, `world.js`.

Recommendation: start game 2 by copying game 1's folder. Move the generic modules to
`docs/jeux/_engine/` only when game 2 actually reuses them unchanged. Extracting an
engine before a second game exists would be guessing its needs.

## Journal

- 2026-12-04: the demo is tested on Firefox and iOS. The friend who wrote V1 agreed
  to the rework and to the reuse of his avatar mesh.
- 2026-12-04: game 1 gets rhythm at the core (no dead time, up to 2 shots in the air,
  on-beat streak up to x3 that opens a low-pass filter on the music, hit-stop) and
  "challenge a friend" (daily seeded wall, challenge links). 24 shots per run now.
  The music now plays through WebAudio: check it again on iOS Safari before release.

## Open

- **OPEN:** titles, release dates and game ideas for songs 2 to 6.
- **OPEN:** whether the V1 track in `private/` is the final master. If not, measure the
  beat grid again.
