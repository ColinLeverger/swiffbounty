---
project: swiffbounty
type: plan
status: current
updated: 2026-12-06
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
| 1 | Police Won't Stop Me | Burst the wall, smash the surveillance cameras, then ruin the boss "LE PATRON" (Normal: two beat-locked meters, Simple: tap where you throw, words as targets, on-beat streak that opens the music, mode amour or grenade, 2 levels with their own rules, daily wall, challenge links) | `docs/jeux/demo-e56bf18937e2/` | Unlisted demo, placeholder music |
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
- **Every local import and asset carries a version stamp** (`?v=<hash>`, written by
  `make stamp`, checked by `make prepush` and `make smoke`). The site is served with a
  10-minute cache. Without the stamp, a returning browser right after a deploy kept the
  old `game.js`, fetched the new `config.js`, failed on an import that no longer exists
  and showed the "navigateur récent" poster (Firefox, 2026-12-04). The hash covers the
  game folder's own files, so it only moves when they change.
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
- `challenge.js`: the challenge link codec (`?d=YYYYMMDD&s=<score>&n=<name>&l=<level>`).
  It validates the date, clamps the score and the level, and strips the name to
  letters, digits and spaces (16 at most). The page still renders the name with
  `textContent` only.
- `prefs.js`: one remembered choice in localStorage (`pref(key, default, allowed)`),
  safe in private mode. Holds the mode, the level, the level-2 unlock and the name.
- `pick.js`: tap picking in screen space (`pick()` nearest projected point within a
  radius, `toScreen()`). Used to swat the boss's items.
- `rig()` in `toon.js`: builds a skinned low-poly character from rigid parts on bones.
  The cops, the boss, the cows and the hens all use it.
- `theme.js` is the pattern for a skin switch: one data object per theme (names, icons,
  projectile, burst, messages); the generic code reads it and never tests the theme.
- `musicfilter.js`: routes the music element through a low-pass filter and a gain, so
  the music opens up as the player does well. Create it inside the first tap (iOS).

Specific to game 1: `game.js`, `wall.js`, `cops.js`, `world.js`, `heli.js`, `boss.js`,
`country.js`, and the content of `theme.js`.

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
- 2026-12-04: the artist's version is merged into game 1 (see the section below).
  No audio and no part of his file entered git; every new sound is procedural WebAudio.
  Check the new sounds and the swat on a real iPhone before release.
- 2026-12-04: the owner's feedback on game 1 is in (see "Game 1: feedback round" below):
  tap where you throw replaces the two meters, the boss fight is shorter with 3 phases
  and visible hits, level 2 gets one new rule per act, and a "Difficile" mode keeps
  the long game for those who want it. Normal is short: about 1 min for the simulated
  average player. Check the tap aim and the reticle on a real phone before release.
- 2026-12-04: Normal level 2 gets 8 more starting ammo and 4 more for the drones
  (`RULES.l2`, zero in Difficile). The weak simulated player now wins 13/16, up from
  5/16. The demo badge moved below the word chips: it covered the third one on phones.
- 2026-12-06: the client found tap aim too simple. Normal (the default) brings the two
  meters back; tap aim stays as "Simple"; "Difficile" is hidden. See "Game 1: Simple and
  Normal aim" below.

## Game 1: the artist's version, merged (2026-12-04)

Swiff built his own fork of V1 (`orca_share_media…html`, kept out of git because it
embeds the release track). His ideas join ours as follows.

**Police are never targets: their shields block, nothing else. Decided 2026-12-04, for legal safety.**
In every mode, level, text and test, the player never aims at a police officer. The
riot cops patrol in front of the wall; a shot that meets a shield is blocked
("BLOQUÉ !"): the shot is spent, the cop stays standing and keeps blocking. When the
wall falls they walk off to the sides. When the player runs out of ammo they take him
away. `make smoke` asserts that a shield hit leaves the cop standing and blocking, and
fails if the game folder contains wording from an earlier version where they were hit.

In amour mode only, warmth reaches the cops without making them targets:

- **Contagion:** a heart that lands on the wall or a word within 2.5 units of a
  patrolling cop sends hearts up over his helmet; he smiles and lowers his shield a
  little for about 1 s ("L’amour est contagieux 💘"). It is cosmetic: blocking works
  exactly as before. A shot on the shield never sets it off.
- **Finale:** when the wall falls, the cops put their shields down and dance on the
  sidewalk, out of the line of fire, for the rest of the run.
- **Lose scene:** the cops walk off arm in arm with Swiff, with hearts. Grenade mode
  keeps the scene where they take him away.

`make smoke` checks that a nearby wall hit sets off the contagion, that a shield hit
does not, and that the shield still blocks during it.

What was built:

- **Mode amour 💘 / grenade 💣**, chosen on the start and end screens and remembered.
  `theme.js` holds the ammo name and icon, the projectile (3D heart or grenade), the
  burst palette and the messages. A blocked shot: sparks and a puff in grenade mode, a
  heart that bounces back off the shield in amour mode.
- **Four acts.** Act 1, the wall. Act 2 at half wall HP: "ALERTE ! SURVEILLANCE !", the
  police helicopter lowers 3 surveillance cameras on cables (CCTV boxes with a lens and
  a blinking red light). The HUD reads "CAMÉRAS n/3". A hit: "CAMÉRA HS !"; in grenade
  mode the camera drops off its cable and breaks on the ground, in amour mode it tilts
  down, its light glows pink, then goes dark. All 3 down: +6 ammo, "BIEN JOUÉ ! FINIS LE
  MUR !". Act 3, the rest of the wall. Act 4: the wall explodes (+24 ammo) and LE PATRON
  comes, a fictional fat-cat caricature.
- **The boss's luxury is the target.** His weak spots are the objects he wears or
  carries: a gold chain with a medallion, two cash bags, gold shades, a cigar. Two of
  them glow at a time; a hit breaks the object into bits of its colours, and the spot
  moves to another object. A broken object comes back when it is picked again (he has
  plenty). He throws a watch, a gold bar, champagne, a handbag or banknotes: a tap
  destroys it (+2, no shot fired), a landed one costs 1. Every 16 s a "SUPER ATTAQUE"
  charges for 6 s and steals 4, unless one of his objects is hit during the charge.
- **Endings.** Grenade: his fortune bursts out of him (banknotes, gold, champagne), he
  is left in his plain suit, turns and runs off. He does not blow up. Amour: he
  "craque", hands on his heart, hearts rise, he hops, then strolls away happy.
- The boss's spot order and item sequence come from the daily seed, on two streams of
  their own, so they do not depend on how the player plays.
- **Ambience:** a police car passes every 16 s (red and blue lights, doppler siren).
  Night sky with stars and a moon.
- **Level 2 "La campagne":** day sky, clouds, sun, grass, flowers, a dirt path, ivy on
  the wall, trees, hay bales, fences, a barn, cows and hens (moo and cluck). Unlocked
  after winning level 1 once; `?niveau=2` unlocks it for testing; challenge links carry
  the level.
- **Polish:** in daylight the wall holes show the sky colour and fire, glow and smoke
  are halved; a lighter love finale; the big message and its sub-line stack in one box.
- **Balance before the feedback round** (two meters, ~2.7 s per shot): average aim won
  15/16 on level 1 and 12/16 on level 2, a run lasted about 2 min 20. Boss HP 140. The
  current figures are in the next section.
- Draw calls stay under 70 in every state of both levels (budget 150).

Kept from our version: the words are the targets, the Three.js engine, beat sync, the
streak and music filter, the daily seed, challenge links. Title stays "Police Won't
Stop Me".

## Game 1: feedback round (2026-12-04)

The owner's feedback, and what changed. His words, relayed by the coordinator: "too
long to kill the boss and we don't see that we hit him", "aiming is annoying and slow",
"la campagne is too similar to la ville", and "the goal is to promote the song but not
to make the gamer suffer very long. maybe create a hard mode / difficult mode for the
persons interested in playing long".

**Tap where you throw.** The two sweeping meters are gone. One tap throws at once
toward the tapped point, on a lob, up to 2 shots in the air. The tap is cast onto the
plane of the act's targets: the wall (and the boss just behind it), or the cameras'
plane in act 2. Only that plane is read. A tap on a cop's screen area aims at the wall
behind him; his shield then blocks the lob or not, exactly as before, and there is no
cop-specific aim code. `make smoke` asserts that such a tap lands on the wall plane, on
the same screen ray. A tap on a flying item still swats it first.

- **Beat timing is the precision.** Within the beat window (0.11 s Normal, 0.08 s
  Difficile) the shot lands dead-on and feeds the streak and the music filter. Off the
  beat it drifts from the point, in proportion to the timing error (up to 1.5 units
  Normal, 2.2 Difficile). The drift direction comes from the run's seeded stream, so the
  same inputs give the same run.
- **Reticle.** A cyan cross follows the pointer (desktop) or stays at the last tap
  (touch), with the arc of the lob and a dashed ring showing the drift a throw would
  get right now. The ring closes onto the cross on each beat and opens between beats.
  Space or Enter throws at the reticle.

**Boss: shorter, 3 phases, visible hits.** Boss HP 85 in Normal (6 to 7 good hits),
140 in Difficile. At 2/3 and 1/3 HP he loses one luxury item for good (LE PATRON: the
gold chain, then the gold shades), staggers back, cash and bits spill, and the HUD says
"PHASE 2 !". The spots then pick only from his remaining items. Every hit: an 80 ms
hit-stop of the game clock (the music goes on), a recoil scaled to the damage, a
floating damage number at the impact ("−14", "CRITIQUE −18" for a hit within 0.55 of
the spot's centre; pink with a heart in amour mode), a small camera shake. Body hits
get a smaller version. An HP bar now floats over his head in world space; the HUD bar
stays too and reads "LE PATRON · PHASE n/3".

**Level 2 "La campagne": one new rule per act.** Level 1 is unchanged.

- **Wind** (acts 1 to 3): seeded, two slow waves, pushes every shot sideways by up to
  1.3 units at the wall (2.8 Difficile). A windsock by the wall and the grass show it;
  the HUD shows "VENT" with 0 to 3 arrows. The player leads the aim.
- **Drones** replace the helicopter cameras in act 2: smaller, faster, seeded zigzags.
  Same count and bonus.
- **Cows** cross the path between the player and the cops. A low shot that meets one
  stops ("MEUH !"); the cow walks on. Cows are never targets: nothing happens to them.
- **Boss variant "LE GROS PROPRIO"**, a fictional land-grab tycoon: brown tweed, a big
  hat, a gold pocket watch, bundles of title deeds, a gold pipe. He throws title deeds,
  a tractor key, a golden watering can, gold bars and cash. His super attack is
  "EXPROPRIATION". He loses his hat, then his watch. It is data in `boss.js`
  (`VARIANTS`), read by the same code as LE PATRON.

**Difficulty: Normal (default) or Difficile 🔥** (Difficile hidden since 2026-12-06, see the next section). Chosen on the start screen,
remembered, never locked. `HARD` in `config.js` is merged over `RULES`: more wall (240
HP, 18 hits a word), more ammo to match, boss HP 140, faster items and charges, a tighter
beat window, more drift, stronger wind, faster and smaller drones, faster cows. Each
difficulty keeps its own record (`pwsm-record…-hard`) and its own daily seed. Challenge
links carry it (`&x=hard`; anything else reads as Normal).

**Balance** (`node tools/smoke.mjs --balance 16`, run on 2026-12-04). Simulated
players tap the target with hand noise, lead moving targets, read the wind, hit the
beat half of the time (average) or a quarter (weak), take 1.4 to 2.4 s per shot, and
wait for a shield or a cow to pass 80 % of the time.

| Difficulty | Level | Average aim | Run (boss) | Weak aim | Bad aim |
|---|---|---|---|---|---|
| Normal | 1 | 16/16 | 61 s (16 s) | 16/16, 82 s | 0/16 |
| Normal | 2 | 16/16 | 66 s (17 s) | 13/16, 105 s | 0/16 |
| Difficile | 1 | 15/16 | 137 s (26 s) | 0/16 | 0/16 |
| Difficile | 2 | 9/16 | 136 s (25 s) | 0/16 | 0/16 |

Before this round the run lasted about 2 min 20 (138 to 148 s). Normal is now about
1 min in the simulation; a human who looks for the beat will take longer, which still
fits in 1 min 30. Difficile has the old length.

## Game 1: Simple and Normal aim (2026-12-06)

The client found tap aim too simple. The owner decided: keep it as **Simple**, make
**Normal** (the default) the old two-meter aim again, hide **Difficile 🔥**.

- **Start screen:** one row, "Simple" / "Normal", Normal preselected and remembered.
  The how-to line follows the choice. Difficile stays in the code: `HARD` and
  `rulesFor` are untouched, and adding `'hard'` to `DIFFS` in `config.js` brings back
  its button and its links (as the meters with HARD's numbers).
- **Normal, the meters.** A laser sweeps sideways on the beat grid; a tap locks the
  direction. A gauge then sweeps the height (the HUD bar on the right, gold ticks at the
  targets' heights); a tap throws. Gauge low: a short throw; top: over the wall. A
  meter cycle is 4 beats, 3 near the end of the wall or the boss (`sweepBeats`,
  `fastAt`).
- **The locked point goes through the same launch path as Simple.** It is a point on
  the act's plane: the wall (and the boss behind it), or the cameras' plane in act 2.
  Shields, cows, wind, drones, boss spots and hit-stop work unchanged. A cop is never
  aimed at: a low lock in front of him meets his shield, which blocks, as in Simple.
- **Beat timing in Normal.** Each lock on the beat feeds the streak and the music
  filter, as in V1. A shot with both locks on the beat gets the on-beat damage. The
  meters are the precision: a meter shot never drifts.
- **Reach.** The laser sweeps ±7.4, plus the wind strength on level 2, so the player
  can lead the wind. It covers the drones' whole range (8.7 against 8.2, checked by
  `make smoke`).
- **Same RULES for both,** no extra ammo. Each keeps its own record (`pwsm-record` for
  Normal, `…-simple` for Simple) and its own daily seed. Challenge links carry it
  (`&x=simple`; no `x`, or an old `x=hard`, plays Normal).
- **Fixed on the way:** in Simple, an off-beat drift that pushed a shot below the wall
  sent it to x = 0. It now keeps its drifted x.

**Balance** (`node tools/smoke.mjs --balance 16`, 2026-12-06, same numbers for both).
The Normal bot taps when the laser, then the gauge, crosses its target. Half the time
(average) or a quarter (weak) it holds the tap for the nearest beat when the meter is
within 0.9 of the target there.

| Aim | Level | Average aim | Run (boss) | Ammo left on a win | Weak aim | Bad aim |
|---|---|---|---|---|---|---|
| Simple | 1 | 16/16 | 62 s (17 s) | 25.2 | 16/16, 85 s | 0/16 |
| Simple | 2 | 16/16 | 66 s (16 s) | 35.8 | 15/16, 93 s | 0/16 |
| Normal | 1 | 16/16 | 113 s (28 s) | 17.8 | 9/16, 130 s | 0/16 |
| Normal | 2 | 16/16 | 115 s (30 s) | 27.4 | 10/16, 144 s | 0/16 |

Normal is about twice as long as Simple, close to the old ~2 min 20. The weak player
loses 7 of 16 on level 1, all of them against the boss.

## Open

- **OPEN:** Normal is won 9/16 (level 1) and 10/16 (level 2) by the weak simulated
  player, all level-1 losses at the boss. The owner chose the same numbers for both
  aims; check with real players whether Normal needs more boss ammo.

- **OPEN:** Difficile level 2 is won 9/16 by the average simulated player. That is the
  point of the mode, but check it with real players.

- **OPEN:** titles, release dates and game ideas for songs 2 to 6.
- **OPEN:** whether the V1 track in `private/` is the final master. If not, measure the
  beat grid again.
