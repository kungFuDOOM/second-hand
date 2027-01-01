# SECOND HAND

SECOND HAND is a grounded military sci-fi browser FPS built with Vite and modern ES-module Three.js. It centers on one instant mechanic: the shift, which snaps Sergeant Vaughn Holt between sunlit autumn Merrow in 2411 (THEN) and the sealed concrete megastructure of Merrow Arc in 2650 (NOW) at the exact same point in space.

Live build: https://kungfudoom.github.io/second-hand/

## Running Locally

```bash
npm install
npm run dev
```

## Build and Headless Verification

```bash
npm run build
npm run verify
node scripts/verify-sealing.mjs
```

URL query flags for testing:
- `?test=1`: skips the pointer lock overlay and renders the Merrow sandbox immediately.
- `?mission=sealing`: starts Map 1 ("The Sealing") directly (also active by default on normal launch).
- `?low=1`: selects the Low quality tier (disables GTAO and SMAA, lowers shadow resolution and pixel ratio cap).

## Map 1: The Sealing

- Section 1 (Ration Corridor): a cold open in NOW 2650. After the intro (Holt woken from a stasis pod in the raided Watch base), the player starts on Line 17 mid raid with a part magazine, fights one ASF group head on, and is cornered at the sealed bulkhead by a second group from the side door until the Escapement unlocks. Controls are taught by one line prompts as they matter (worded for keyboard, gamepad or touch).
- Section 2 (First Shift): Shifting at the sealed bulkhead reveals an open sunlit 2411 stone arcade with arches, lanterns, plants, and a first-shift guidance beat leading onto Merrow market street.
- Section 3 (THEN Market): stalls, awnings and bunting in 2411 with two ASF patrol waves; a NOW service passage and the east gate are walls in THEN and open in NOW, so shifting is the flank route out to the scrubber halls.
- Section 4 (Harbour Works): the scrubber halls are locked, so Holt goes round under the old harbour to Wren's crew door at the foot of the Lamp Stack. The door shuts behind him in the NOW pump gallery (a crew cache restocks ammunition). In 2411 this is open harbour: the Customs Quay, the fish quay and its timber pier over the inlet, the breakwater and the lighthouse seen from the market. In 2650 it is sealed rooms: the intake hall with its open trench, Culvert 9 and the Lamp Stack. The shift rules: open 2411 water refuses a shift, the 2411 pier crosses the 2650 trench, the 2650 culvert floor crosses the 2411 storm breach, the jammed culvert shutter is open breakwater in 2411, and the 2411 lighthouse stair climbs to the 2650 lamp deck.
- Mission 3, The Spine: the Arc's water spine in 2650, the glass atrium of the Calder Exchange (1 October 2411) in THEN. Neither era has the whole way up: the lower atrium, the alternating shaft and the sluice lock override, the spillway fight across both eras, then the crown pressure release and the lift. Falling in the water hurts and puts Holt back on his last footing. Start it from the title or with `?mission=spine`; `npm run verify:level3` plays it through.
- Mission 4, Old Harbour: the drowned dry docks under the 2650 storm wall, and the ferry promenade that stood there on 2 October 2411. Recovery's weapons case on the landing holds the Halden R-6 rail rifle (5, the wheel, SWAP or the d-pad): a press charges it, then it sends three rails. The breached quay and the ferry slip, the crane walkway and the gantry, and the lock each need both eras. In The Sluice the dock is flooded to the coping in 2650, so Holt turns the sluice wheel in 2411, shifts back to 239 years of drainage, holds off the breach squad and leaves through the Harbour Bulkhead on the dock floor. Every beat saves, and falling in the water puts Holt back on his last footing. Start it from the title or with `?mission=harbour`; `npm run verify:level4` plays it through. Radio lines (`l4_*`) show as text until they are recorded.
- Mission 5, Recovery: the sealed LONGCASE laboratory on Tier Minus Six in 2650, the Merrow Central Library and Records Hall (4 October 2411) in THEN. The Kestrel-9 arc carbine (6, the wheel, SWAP or the d-pad) hangs in the arms cage: its arc jumps from the man it hits to the next. Recovery troopers wear tethers and cross after Holt, with a ghost, a rising whine and a crosshair tick 0.4 s before they arrive; shifting while one is still coming through snaps his tether and staggers him. The steam main, the lock interlock and the archive copy each need the right era, the last hold is fought in a blackout, and the level ends in the lift with its own cutscene. Every beat saves, and falling in the trench puts Holt back on his last footing. Start it from the title or with `?mission=recovery`; `npm run verify:level5` plays it through and takes the review images. Radio lines (`l5_*`) show as text until they are recorded.
- Mission 6, Transit Spine: the Jackal, and a road through the arc that nobody is meant to drive. Gates and missing spans of 2650 are passed through the tram tunnel of 2411 at speed, with interceptors behind. The Breach-40 launcher (7) is on a rack in the control room. `?mission=transit`.
- Mission 7, Bulwark: a six legged machine over the Commons of Block 17. The Cinder-8 thermal lance (8) is on Nell Pryce's terrace. Burn the joints, climb a lantern tower in 2411, come down on its deck. `?mission=bulwark`.
- Mission 8, Garrick (10 October 2411): one level as Colonel Garrick. A heavy man with one pistol, the Provost-11 (9), and a tether that gives him a few seconds of 2411 before it pulls him home. `?mission=garrick`.
- Mission 9, Overlap (11 October 2411): holding the shift keeps both cities open for a moment, to stand on, walk through and shoot through. The Tandem-2 (10) fires into both. Forty families walk behind Holt. `?mission=overlap`.
- Mission 10, Open Door (12 October 2411): three tiers down to Dig Nine, and a door that stays open only while the shift is held. The Palisade-60 machine gun (11) is on a landing on the way. `?mission=opendoor`.
- Mission 11, Three Days: no enemies. A morning in the park, a walk through the town with Ines Moreau, her office on the barrier. She hands over the Beacon-3 signal pistol (12) with three flares. `?mission=threedays`.

A level appears on the title once it and every level before it is released (`released` in `src/packs/<id>.meta.js`). `&preview=1` opens one that is not, for work on it. Each of Levels 8 to 11 is a pack in `src/packs/` and loads only when it is chosen.

Checks for Section 4: `node scripts/verify-harbour.mjs` (route, shift rules, doors, cache, stair, checkpoints, culling). `node scripts/measure-level.mjs` reports draw calls and triangles per viewpoint in both eras.

## Weapons, the Marksman and Shift Bleed

- Slots: 1 Verger-9 pistol, 2 Sexton-45 SMG, 3 Tollgate-12 shotgun (found in the Scrubber Halls), 4 Meridian DMR (found in the Spine), 5 Halden R-6 rail rifle (found in Old Harbour), 6 Kestrel-9 arc carbine (found in Recovery), 7 Breach-40 launcher (Transit Spine), 8 Cinder-8 thermal lance (Bulwark), 9 Provost-11 pistol (Garrick), 10 Tandem-2 (Overlap), 11 Palisade-60 machine gun (Open Door), 12 Beacon-3 signal pistol (Three Days). Keys 1 to 9 and 0 for the first ten, and for all twelve the mouse wheel, X for the last weapon (Q is the shift), LB or the D-pad on a gamepad, SWAP on touch (hold it for a list). Finds are kept in localStorage; each mission starts with the weapons of the missions before it, plus its own on a replay (Old Harbour always hands the rail rifle over at its case). Rules in `src/combat/arsenal.js`.
- Recovery Marksman: `role: 'marksman'` on an enemy spec. One heavy round after a 1.25 s laser lock-on; break his line of sight or keep moving. Kit in `src/combat/marksmanKit.js`, numbers in `enemyAccuracy.js` and `enemies.js`.
- Shift bleed: faint outlines and a low ring where the other era has a way through, cover or a soldier close by. Hurried shifts glitch the picture for a moment, most in 2650. Logic in `src/world/shiftBleed.js`.
- `node scripts/verify-combat.mjs` checks all of this and the settings and campaign panels in the running game.

## Checks for the campaign

- `node scripts/verify-level2.mjs` to `verify-level11.mjs`: one level each, in the running game. Levels 7, 8, 9 and 11 take `--only <section>` and `--jobs <n>`.
- `node scripts/verify-campaign.mjs`: all eleven missions one after the other in one page, twice round: errors, memory, weapons, checkpoints, the title and the end cards.
- `node scripts/measure-load.mjs`: how long the title and the levels take to load, on a phone profile and a desktop one.

## Documentation

- Technical and production plan: [PLAN.md](PLAN.md)
- Third-party asset attribution: [CREDITS.md](CREDITS.md)
