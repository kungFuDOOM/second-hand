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

- Section 1 (Ration Corridor): NOW 2650 tutorial corridor with queue drill, range plates, low-mag reload, side-door salvage ambush, and the sealed bulkhead that unlocks the Escapement.
- Section 2 (First Shift): Shifting at the sealed bulkhead reveals an open sunlit 2411 stone arcade with arches, lanterns, plants, and a first-shift guidance beat leading onto Merrow market street.
- Section 3 (THEN Market): stalls, awnings and bunting in 2411 with two ASF patrol waves; a NOW service passage and the east gate are walls in THEN and open in NOW, so shifting is the flank route out to the scrubber halls.

## Documentation

- Technical and production plan: [PLAN.md](PLAN.md)
- Third-party asset attribution: [CREDITS.md](CREDITS.md)
