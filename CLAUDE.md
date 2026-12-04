# Swiff Bounty site: rules for agents

## Games (`docs/jeux/`): non-negotiable content rules

- **A police officer is never a target.** In every game, mode, level, act, text, test
  and doc. Cops are obstacles and pursuers only: their shields block shots, nothing
  else happens to them. Never aim at, hit, knock out, "fait craquer" or defeat a cop.
  Decided 2026-12-04 for legal safety, after a version that broke the rule was erased
  from the git history.
- **Love mode may reach cops, never by aiming.** Hearts landing near a cop make him
  smile and lower his shield for a moment (blocking still works), cops dance once the
  wall falls, and the love-mode lose scene is an arm-in-arm exit. A hit on a cop or
  his shield never triggers any of this. Decided 2026-12-04.
- **An unreleased track never enters git.** It stays in `private/` (ignored) until its
  release day. The artist's own game files embed tracks as base64: keep them
  untracked and ignored, never copy their audio.
- **A demo stays unlisted.** `make prepush` (unlisted check + version stamps) must
  pass before every push. See `GAMES.md` for the folder rules and the release-day
  checklist.
- **Every game change is stamped.** Run `make stamp` after editing a game and commit
  the stamps: without them a returning browser mixes cached old modules with new ones
  and the game falls back to the poster (Firefox, 2026-12-04).
