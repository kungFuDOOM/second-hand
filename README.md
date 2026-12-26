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
- Mission 4, Old Harbour: the drowned dry docks under the 2650 storm wall, and the ferry promenade that stood there on 19 October 2411. Recovery's weapons case on the landing holds the Halden R-6 rail rifle (3, the wheel, SWAP or the d-pad): a press charges it, then it sends three rails. The breached quay and the ferry slip, the crane walkway and the gantry, and the lock each need both eras. In The Sluice the dock is flooded to the coping in 2650, so Holt turns the sluice wheel in 2411, shifts back to 239 years of drainage, holds off the breach squad and leaves through the Harbour Bulkhead on the dock floor. Every beat saves, and falling in the water puts Holt back on his last footing. Start it from the title or with `?mission=harbour`; `npm run verify:level4` plays it through. Radio lines (`l4_*`) show as text until they are recorded.

Checks for Section 4: `node scripts/verify-harbour.mjs` (route, shift rules, doors, cache, stair, checkpoints, culling). `node scripts/measure-level.mjs` reports draw calls and triangles per viewpoint in both eras.

## Documentation

- Technical and production plan: [PLAN.md](PLAN.md)
- Third-party asset attribution: [CREDITS.md](CREDITS.md)
