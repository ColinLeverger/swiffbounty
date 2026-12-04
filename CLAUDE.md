# Swiff Bounty site: rules for agents

## Games (`docs/jeux/`): non-negotiable content rules

- **A police officer is never a target.** In every game, mode, level, act, text, test
  and doc. Cops are obstacles and pursuers only: their shields block shots, nothing
  else happens to them. Never aim at, hit, knock out, "fait craquer" or defeat a cop.
  Decided 2026-12-04 for legal safety, after a version that broke the rule was erased
  from the git history.
- **An unreleased track never enters git.** It stays in `private/` (ignored) until its
  release day. The artist's own game files embed tracks as base64: keep them
  untracked and ignored, never copy their audio.
- **A demo stays unlisted.** `make unlisted` must pass before every push. See
  `GAMES.md` for the folder rules and the release-day checklist.
