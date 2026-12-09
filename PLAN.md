# SECOND HAND: Technical & Production Plan

## 1. Vision and the AAA Bar

SECOND HAND is a grounded military sci-fi browser FPS built in Vite and modern ES-module Three.js, centered on one instant verb: **the shift**, which snaps Sergeant Vaughn Holt between Merrow in sunlit autumn 2411 (**THEN**) and the sealed concrete megastructure of Merrow Arc in 2650 (**NOW**) at the exact same point in space. The visual and tactile bar is AAA first-person presentation in the browser at a locked 60 fps: authored, skinned gloved hands with convincing weight, physically based materials lit by real PMREM environments, layered spatial audio, and zero-hitch frame-0 timeline swaps. First-person arms, weapon handling, and reload choreography are our top visual priority because they occupy every frame. Earlier attempts failed by driving arms with scripted procedural poses (hand-typed coordinates that looked stiff and broken) and by dressing the wrist device as either a floating gold band or a plain watch cuff. Both are rejected permanently: all hand and finger motion comes from authored Artist keyframes, and **the Escapement** is built as purpose-engineered military sci-fi hardware (`LONGCASE ESC-2`) mounted cleanly to the left wrist.

---

## 2. Architecture

### Module Tree

```text
second-hand/
├── .github/workflows/deploy.yml   # Vite build + GitHub Pages deploy to /second-hand/
├── index.html                     # Full-viewport canvas shell + DOM HUD mount
├── vite.config.js                 # base: '/second-hand/', clean ES build config
├── package.json                   # three (latest), vite, playwright dev verification
├── CREDITS.md                     # CC BY 4.0 and CC0 asset attribution ledger
├── public/assets/
│   ├── models/fps_animated_smg.glb  # Authored DJMaesen arms + SMG-45 GLB
│   ├── env/                       # Poly Haven CC0 HDRIs (THEN autumn, NOW industrial)
│   └── textures/                  # ambientCG CC0 PBR sets (concrete, sandstone, asphalt, foliage)
├── scripts/verify.mjs             # Headless Playwright harness: console check + screenshots
└── src/
    ├── main.js                    # Bootstrap, renderer, async asset load, warmup, rAF loop
    ├── core/
    │   ├── loop.js                # Fixed-order frame driver, 50 ms dt clamp, frame telemetry
    │   ├── input.js               # Pointer lock, keyboard/mouse/gamepad, 1:1 raw look, action edges
    │   ├── math.js                # Frame-rate-independent damp(), two-stage spring, scratch vecs
    │   └── settings.js            # Sensitivity, quality tier, photosensitivity flash/CA sliders
    ├── player/
    │   ├── player.js              # Movement (walk/sprint/crouch/slide/jump/ADS), coyote time, regen
    │   └── camera.js              # Eye rig, FOV springs (sprint/slide/shift), landing dip, recoil
    ├── world/
    │   ├── collision.js           # Swept capsule vs AABB world, raycasts, 0.6 m clearance solver
    │   ├── shift.js               # Shift state machine, 0.2 s buffer, 0.18 s lockout, denial logic
    │   └── levelMerrow.js         # M1 Merrow block: THEN 2411 built first, NOW 2650 poured over it
    ├── viewmodel/
    │   ├── viewmodel.js           # Separate vmScene/vmCamera, GLB loader, subclips, procedural rig
    │   └── escapement.js          # LONGCASE ESC-2 wrist hardware mesh, canvas stencil, dial animation
    ├── combat/
    │   ├── weapon.js              # Sexton-45 hitscan fire, burst recoil table, spread, clip-synced reload
    │   └── targets.js             # M1 reactive targets and basic NOW salvage-crew enemies (flinch/die)
    ├── fx/
    │   ├── fx.js                  # Pooled tracers, muzzle flash, sparks, impact decals, shell eject
    │   └── audio.js               # Web Audio graph: procedural SFX, E/A shift tones, dual ambience beds
    ├── render/
    │   ├── lighting.js            # Shared fixed light pool, PMREM env loader, CSM/PCF shadow setup
    │   ├── post.js                # EffectComposer: GTAO, ViewmodelPass, Bloom, GradePass, AgX, SMAA
    │   └── warmup.js              # Pre-compiles both timeline layers, ghost wireframe, FX, viewmodel
    ├── ui/
    │   └── hud.js                 # DOM reticle, THEN/NOW pip, lockout ring, ammo, damage/hitmarkers
    └── debug/
        └── hook.js                # window.__sh state inspector + deterministic shift/fire/reload API
```

### Collision Choice: Custom Swept Capsule vs AABB World

We choose a **custom swept capsule-vs-AABB collision module** (`src/world/collision.js`) backed by two independent `CollisionWorld` instances (one per timeline, swapped by a single reference) rather than Rapier or another WASM physics library. Justification:
1. **Zero-frame shift and clearance control:** Swapping collision is a pointer flip with zero physics-world body activation overhead. The 0.6 m clearance solver (cylinder push-out, short vertical lift, then 16-direction ring search) returns the exact blocking AABB so `shift.js` can flash its 0.4 s red denial wireframe.
2. **Exact FPS feel without solver quirks:** Step-up, coyote time (0.1 s), slide transitions, ledge `floorAt()` queries for later mantling, and hitscan raycasts against AABBs + enemy capsules stay 100% deterministic with zero edge snagging.
3. **Lean browser load:** Avoids a ~1.5 MB WASM payload and async initialization delay on GitHub Pages.

### Strict Per-Frame Execution Order

Every `requestAnimationFrame` callback executes in one locked sequence so a shift press always resolves on the exact input tick before movement or shooting:

1. **Sample input (`input.sample()`)**: Read 1:1 mouse delta, movement axes, edge triggers (`shift`, `fire`, `reload`, `jump`, `crouch`, `melee`), and push `shift` into the 0.2 s input buffer.
2. **Resolve shift FIRST (`shift.tick(dt, cmd, player, world)`)**: If buffered and lockout (`0.18 s`) is zero, test destination `CollisionWorld` clearance (`<= 0.6 m`). On success, flip `camera.layers` (layer 0 shared, layer 1 THEN, layer 2 NOW), swap active `CollisionWorld`, recolor the shared light pool, swap PMREM/fog uniforms, reset post-processing temporal/AO history, and trigger `shiftEffects(to)` across grade, camera, viewmodel, HUD, and audio. On denial, refuse loudly (buzz, red Escapement jolt, 0.4 s blocking wireframe, 0.35 s lockout). **Nothing on `player` or `weapon` resets.**
3. **Player simulation (`player.tick(dt, cmd, activeCollision)`)**: Apply look, walk (`5.4 m/s`), sprint (`8.8 m/s`), crouch (`2.7 m/s`), ADS (`3.1 m/s`), slide (`0.7 s`, `11.5 -> 4.5 m/s`), jump (`6.0 m/s`, gravity `16 m/s^2`, `0.1 s` coyote), and resolve against the *new* timeline's collision.
4. **Weapon & combat (`weapon.tick`, `targets.tick`)**: Fire hitscan against the active timeline (a shot fired on a shift frame lands in the destination timeline), advance clip-synced reload timers, and update enemies/targets.
5. **Camera, viewmodel, Escapement & FX (`camera.tick`, `viewmodel.tick`, `escapement.tick`, `fx.tick`)**: Advance `AnimationMixer`, update procedural rig offsets, advance Escapement sweep hand and ring glow, update pooled decals/tracers/sparks, and step Web Audio panner/crossfade parameters.
6. **Render (`post.render()`)**: World opaque/transparent -> GTAO -> depth-clear ViewmodelPass -> Bloom -> GradePass (split tone, flash, sweep, CA, vignette) -> AgX OutputPass -> SMAA -> DOM HUD update.

---

## 3. The Arms Asset (`fps_animated_smg.glb`)

### Measured GLB Audit

Parsing `/workspace/second-hand-assets/djmaesen/fps_animated_smg.glb` (22.1 MB, glTF 2.0) yields:
- **Metadata:** `"fps animated smg"` by DJMaesen (`https://sketchfab.com/bumstrum`), `CC-BY-4.0`.
- **Hierarchy & Bones:** 72 nodes, 1 skin (`49` joints): `_rootJoint`; Left arm (`L_arm_01`, `L_elbow_02`, `L_wrist_03`, `L_palm_015`, 5 digits x 3 phalanges + tip joints); Right arm (`R_arm_024`, `R_elbow_025`, `R_wrist_026`, `R_palm_039`, 5 digits x 3 phalanges + tip joints); IK pole empties (`L_arm_Pole`, `R_arm_Pole`); SMG nodes under `smg45` (`base` 6,826 tris, `carrier` 43 tris, `bolt` 166 tris, `trigger` 113 tris, `clip` 190 tris, child `bullet` 384 tris). Skinned arms mesh `armmesh_arms_0`: 13,700 tris (21,422 tris total).
- **Scale & Axes:** Exported in centimeters (`1 unit = 1 cm`). `base_smg45_0` spans `6.98 x 24.49 x 75.42` units (`+Z` forward toward muzzle, `+Y` up, `+X` player-left). Forearm `L_elbow_02 -> L_wrist_03` measures `32.11` units. At runtime, mount under a rig root at uniform scale `0.01` (`0.75 m` carbine) rotated `Math.PI` around Y to aim down `-Z`.
- **Textures:** 6 embedded 2048x2048 PNGs across 2 PBR materials (`arms` and double-sided `smg45`): baseColor, packed metallicRoughness/AO, and normal map for each.

### Authored Subclip Split (`allanims`, 7.80 s, 234 frames @ 30 fps)

Every segment in `allanims` (70 channels) begins and ends on the exact neutral hold pose `smg45 = (0, 5.74, 8.81)`, allowing pop-free extraction with `THREE.AnimationUtils.subclip(clip, name, startFrame, endFrame, 30)`:

| Subclip | Frames (30 fps) | Time Range | Duration | Key Authored Beats |
| :--- | :--- | :--- | :--- | :--- |
| `fire` | 0 to 6 | 0.00 - 0.20 s | 0.20 s | Recoil back (`Z 8.8->7.5`), carrier cycle (`13.8->6.6->13.8`), trigger + `R_point1_031` pull |
| `reload_empty` | 8 to 81 | 0.27 - 2.70 s | 2.43 s | Mag out f20-30 (`clip.Y -5.3->-47.2`), mag in f30-40, bolt pull f55-58, release f63-66 |
| `reload_tac` | 81 to 129 | 2.70 - 4.30 s | 1.60 s | Mag out f93-103, mag in f103-113, direct return to handguard (no bolt rack) |
| `holster` | 130 to 140 | 4.33 - 4.67 s | 0.33 s | Drops weapon down/back (`Y 5.7->-14.8`) |
| `draw` | 140 to 176 | 4.67 - 5.87 s | 1.20 s | Raises weapon, left hand releases locked bolt at f153-156 |
| `idle` | 186 to 214 | 6.20 - 7.13 s | 0.93 s | Looping breathing cycle (`Y 5.7->7.0->5.6->5.7`) |
| `melee` | 215 to 234 | 7.17 - 7.80 s | 0.63 s | Fast bash sweep (`f215-217`), impact hold (`f217-222`), settle (`f222-234`) |

### Reload Sync, Sprint Cancel, and Procedural Rig Layering

- **Clip-driven reload beats:** `weapon.js` reads the active `AnimationAction.time` directly so sound, ammo refill, and animation can never desync across shifts or frame-rate changes. For `reload_tac` (`1.60 s`), fire `mag_release` at `0.40 s`, `mag_out` at `0.55 s`, `mag_in` + **commit magazine ammo** at `1.07 s` (frame 113). For `reload_empty` (`2.43 s`), fire `mag_out` at `0.55 s`, `mag_in` at `1.07 s`, `bolt_pull` at `1.57 s`, `bolt_release` + **commit ammo** at `1.93 s` (frame 66). Shifting never resets or pauses `action.time`.
- **Sprint cancel and blending:** Sprinting after the ammo-commit beat cleanly cross-fades (`0.12 s`) back to `idle` while keeping the fresh magazine; sprinting before commit cancels the reload (`crossFadeTo(idle, 0.14)`) and leaves the old magazine count intact. Sprint-to-fire delay is `0.15 s`.
- **Authored clips + parent procedural rig:** We **never** overwrite bone transforms in code. `AnimationMixer` exclusively owns all 49 bones and weapon sub-nodes. A parent hierarchy `vmAnchor -> adsOffset -> sprintPose -> swayBob -> recoilShiftKick` layers smooth damped procedural motion on top: mouse sway, walk/sprint figure-8 bob, landing dip, sprint cant/lower, ADS iron-sight alignment (tightening sway and bob to 20%), hitscan recoil kick (`fire` subclip triggered per shot at `timeScale = 1.6` so bolt/trigger cycle inside the `0.098 s` fire interval while the parent recoil spring handles burst climb), and the shift kick.

---

## 4. The Escapement Design and Build

The Escapement is Vaughn's wrist-mounted shift hardware (`LONGCASE ESC-2`), built in `src/viewmodel/escapement.js` from measured multi-part geometry rather than primitive rings or floating bands.

- **Measured Sizing and Placement:** Sampling `armmesh_arms_0` vertices in `L_wrist_03` local space (`+Z` back toward `L_elbow_02`) shows the wrist-cuff cross-section measures `8.42 x 9.04` source units (`avgR = 4.02`, `maxR = 4.96`) at `z = 0`, tapering to `avgR = 4.51` (`maxR = 4.81`) at `z = +4` and `avgR = 4.72` (`maxR = 5.58`) at `z = +6`. At idle (`t = 6.0 s`), `L_wrist_03` local `+Y` points `(-0.615, +0.577, -0.538)` in model space: directly up, inward, and toward the player's eyes. We parent the Escapement to `L_wrist_03` centered at `z = +2.8` (spanning `z = +0.3` to `+5.3`, 50 mm axial length) with a slightly tapered elliptical inner bore (`4.95 -> 5.30` source units) so it wraps the glove-to-sleeve seam snugly without clipping. Because `L_wrist_03` flexes up to `39.8 deg` relative to `L_elbow_02` during the bolt pull (frame 62), keeping the cuff compact and close to the wrist pivot prevents rear-edge interpenetration.
- **Hardware Construction:**
  - **Chassis & Strap Clamps:** Two extruded, beveled half-shells (gunmetal PBR `metalness: 0.85, roughness: 0.34`) joined by recessed side hinge pins and 4 hex socket bolts (`CylinderGeometry` 6-sided heads with dark countersunk collars).
  - **Ceramic Armor Plates:** Two chamfered matte ceramic side shrouds (`#c8cbc6`, `metalness: 0.05, roughness: 0.58`) flanking the dial housing, separated by 1 mm dark panel-seam channels.
  - **Stencil Plate:** A brushed-metal top bezel plate carrying a crisp 512x256 canvas-generated albedo + roughness/bump stencil reading `LONGCASE` / `ESC-2` plus micro serial ticks.
  - **Recessed Dial Assembly:** A lathed knurled outer bezel ring framing a recessed matte-black watch face (`36 mm` diameter), subtle radial tick marks (canvas texture), one metallic **sweep hand** that steps sharply forward on every shift (spring-snapped with slight overshoot), a tinted glass crystal (`MeshPhysicalMaterial`, low roughness, subtle specular), and a thin recessed **emissive status ring** around the dial perimeter.
- **Live Feedback:** On shift, the ring flashes the arrival color (gold `#f4b942` for THEN, teal `#46d8d2` for NOW), the sweep hand ticks forward one index mark, the chassis kicks (`+0.4`, decay `18`), and the ring drains/fills over the `0.18 s` lockout. On denial, the ring flashes red (`#ff3535`) with a sharp lateral jolt.
- **Verification:** The Playwright verification script exposes a close-up camera inspect pose via `window.__sh.inspectEscapement()` and captures screenshots at idle, ADS, reload mag-out (frame 30), and reload bolt-pull (frame 62) to verify zero sleeve clipping, legible `LONGCASE ESC-2` stencil, crisp metallic highlights, and visible dial state.

---

## 5. Rendering Pipeline

- **Lighting & Environments:** One fixed light pool shared across both timelines so the shader light count never changes at runtime: 1 shadowed `DirectionalLight` (THEN warm 35 deg autumn sun `#ffe1b0`, intensity `3.2`; NOW cool overhead lid key `#9ab6cc`, intensity `1.8`), 1 `HemisphereLight` (THEN sky-blue / grass-green bounce; NOW concrete-grey / dark-steel), and 4 pooled local `PointLight`s (THEN dimmed warm shop accents; NOW sodium-orange `#ff9b42` and cold Authority LEDs `#b8e4ff`). Two CC0 Poly Haven HDRIs are pre-filtered via `PMREMGenerator` at startup (warm outdoor autumn sky for THEN; moody industrial warehouse for NOW) and swapped onto `scene.environment` on shift.
- **Separate Viewmodel Render:** `vmScene` has its own `PerspectiveCamera` (`FOV 54 deg`, near `0.02`, far `4.0`), dedicated 3-point key/rim/fill rig (tinted subtly toward the active timeline while keeping Vaughn's weapon and cuff readable), and a clean studio PMREM so the carbine never clips world walls and stays visually grounded.
- **Post-Processing Stack (Three.js `EffectComposer`, `HalfFloatType`):**
  1. `RenderPass` (world `scene` + `camera`, active layer mask).
  2. `GTAOPass` (half-res ambient occlusion on world geometry only, so AO never creates dark halos around the close-up gun; temporal/history reset on shift).
  3. `ViewmodelPass` (custom pass: `clearDepth()` then render `vmScene` + `vmCamera` into the HDR buffer so muzzle flash and the Escapement emissive ring participate in bloom).
  4. `UnrealBloomPass` (high threshold `1.05`, strength `0.35`, radius `0.4` for sun glints, muzzle flash, NOW LED strips, and dial ring).
  5. `GradePass` (custom `ShaderPass`: hard-cut THEN/NOW split tone, 1-frame shift flash `<= 0.25` decaying over `90 ms`, `120 ms` clockwise screen-edge sweep in gold/teal, `x4` edge chromatic aberration spike over `120 ms`, subtle vignette, respecting photosensitivity settings).
  6. `OutputPass` (`THREE.AgXToneMapping`, exposure `1.0`, sRGB conversion).
  7. `SMAAPass` (clean anti-aliasing on tone-mapped LDR).
- **Shadows & Budgets:** `PCFShadowMap`, `2048x2048` tight orthographic frustum fitted to the Merrow street block (updated on shift frame so shadows never lag). Target: **60 fps (`<= 16.6 ms`)** at 1080p/1440p, `<= 300` draw calls in M1, `<= 60` shader programs, `pixelRatio <= 2`, shift frame within `+2 ms` of rolling median.
- **Low-Quality Fallback:** Settings toggle (`High` / `Low`) disables `GTAOPass` and `SMAAPass`, drops shadow map to `1024x1024`, and caps `pixelRatio` at `1.25` while preserving `GradePass`, bloom, and AgX tone mapping.
- **Zero-Hitch Shader Warmup:** `warmup.js` enables both timeline layers, un-hides every FX pool mesh (tracers, decals, sparks, muzzle flash, denial wireframe), runs `renderer.compile(scene, camera)` and `renderer.compile(vmScene, vmCamera)`, and renders two hidden warmup frames through the full `EffectComposer` before dismissing the loading screen.

---

## 6. Milestones

### M1: Playable Vertical Slice (8 Agent-Sized Build Units)

M1 delivers a complete, high-craft slice in one Merrow street block (a harbourside market plaza with arcade columns, tram stop, and upper walkway in **THEN 2411**, with **NOW 2650** Ration Block 17 bulkheads, scrubber ducts, sodium lamps, and the `MERROW ARC · SEALED 15·10·2411 · WE ENDURE` plaque poured over it), full movement, Sexton-45 shooting and authored reload, the Escapement, reactive targets/enemies, audio, HUD, and GitHub Pages deployment.

| Unit | Scope | Exact Files | Acceptance Criteria (`npm run build` + Headless Playwright) |
| :--- | :--- | :--- | :--- |
| **U1: Repo, Loop, Post & Deploy** | Vite + Three.js scaffold, `base: '/second-hand/'`, GH Actions Pages workflow, core loop (`50 ms` clamp), `EffectComposer` (GTAO, Bloom, Grade, AgX, SMAA), warmup, `window.__sh` stub, Playwright harness. | `package.json`, `vite.config.js`, `index.html`, `.github/workflows/deploy.yml`, `src/main.js`, `src/core/loop.js`, `src/core/math.js`, `src/core/settings.js`, `src/render/post.js`, `src/render/warmup.js`, `src/debug/hook.js`, `scripts/verify.mjs` | `npm run build` succeeds; Playwright loads built preview with 0 console/page errors; screenshot confirms lit test frame through AgX + GradePass. |
| **U2: Input, Movement & Collision** | Raw 1:1 mouse/keyboard/gamepad input, swept capsule-vs-AABB `CollisionWorld`, walk/sprint/crouch/slide/jump/coyote/ADS, camera FOV/dip springs. | `src/core/input.js`, `src/world/collision.js`, `src/player/player.js`, `src/player/camera.js` | `npm run build` passes; `window.__sh` movement tests verify walk (`5.4`), sprint (`8.8`), slide speed curve, jump apex (`~1.1 m`), and AABB push-out with 0 errors. |
| **U3: Dual-Timeline Merrow Block** | THEN 2411 street block built first (sunlit sandstone, foliage planters, open tramway, warm sky) and NOW 2650 poured over it (bulkheads, lid ceiling, ducts, stencilled notices, bronze plaque), CC0 PBR textures + Poly Haven HDRIs, fixed light pool. | `src/world/levelMerrow.js`, `src/render/lighting.js`, `public/assets/env/*`, `public/assets/textures/*` | `npm run build` passes; side-by-side THEN and NOW screenshots at same coordinates clearly read as same street in <150 ms; shadows and PBR reflections active. |
| **U4: Shift System & Audio** | Shift state machine (same-tick layer + collision swap before movement, `0.2 s` buffer, `0.18 s` lockout, `0.6 m` clearance, loud denial + `0.4 s` wireframe), full `shiftEffects` grade flash/sweep/CA, procedural Web Audio (E5/A4 tones, tick, dual ambience beds). | `src/world/shift.js`, `src/fx/audio.js` | `npm run build` passes; `window.__sh.shift()` flips timeline in 0 ticks with 0 shader recompiles; screenshots capture shift sweep/flash and red denial wireframe inside a NOW bulkhead. |
| **U5: Authored Arms & Viewmodel** | Separate `vmScene`/`vmCamera` pass, load `fps_animated_smg.glb`, extract all 7 `AnimationUtils.subclip` clips, parent procedural sway/bob/ADS/sprint/kick rig, `ViewmodelPass` integration. | `src/viewmodel/viewmodel.js`, `public/assets/models/fps_animated_smg.glb` | `npm run build` passes; screenshots at idle, ADS, sprint, and mid-reload confirm crisp gloved hands, zero wall clipping, and smooth authored poses. |
| **U6: The Escapement (`LONGCASE ESC-2`)** | Modelled gunmetal/ceramic wrist chassis, bolts, canvas stencil, recessed dial, glass crystal, sweep hand, and emissive ring parented to `L_wrist_03`, wired to shift tick/lockout/denial. | `src/viewmodel/escapement.js` | `npm run build` passes; close-up Playwright screenshots at idle, ADS, reload f30, and bolt-pull f62 confirm zero sleeve clipping, legible stencil, and gold/teal/red ring states. |
| **U7: Sexton-45 Combat, FX & Enemies** | Hitscan firing (`0.098 s` interval), burst recoil spring, spread cone, clip-synced tactical/empty reloads, pooled muzzle flash/tracers/sparks/decals/shells, procedural gun audio, breakable range targets + 4 NOW salvage-crew enemies (flinch, topple). | `src/combat/weapon.js`, `src/combat/targets.js`, `src/fx/fx.js` | `npm run build` passes; `window.__sh.fire()` and `window.__sh.reload()` verify ammo sync, recoil, muzzle flash, hitmarkers, and enemy takedown across screenshots. |
| **U8: HUD, Polish & Verification Gate** | DOM reticle (dynamic spread), THEN/NOW pip + lockout ring, ammo/health readout, hitmarkers, low-quality toggle, photosensitivity controls, `CREDITS.md`, full M1 screenshot suite and latency audit. | `src/ui/hud.js`, `CREDITS.md`, `scripts/verify.mjs` | `npm run build` passes; Playwright executes 20 rapid shifts with 0 console errors, 0 shader-count growth, and full M1 screenshot set green; ready to push to Pages. |

### M2 to M4 Roadmap

- **M2: Combat Loop & The Bleed:** Positional 600 Hz lowpass (`-12 dB`, `40 ms` slapback) bleed routing for off-timeline audio, shot-tail-into-bleed continuity, mantle ledge-hoist (`0.25 s`, `1.6 m` reach), slide-jump carry, salvage-crew AI cover/flanking, and the Block 17 Stairwell vertical-rhythm sequence.
- **M3: Causality, Strain & Contested Shifts:** Data-driven `CausalLink` system (THEN actions reshape NOW with aftermath FX), per-zone strain glitches (bleed-through flickers, signage scramble), Recovery troopers with 3-channel `0.4 s` crossing telegraphs and counter-shift tether snaps, dual-bank adaptive music (E/A motif on one bar grid), and Overlap (hold `> 0.18 s`).
- **M4: Campaign Polish & Climax Systems:** Additional weapons (breaching shotgun, marksman rifle, Garrick's heavy pistol), hit-stop service, Jackal vehicle traversal, Bulwark moving-deck encounter, sustained Open Door hold with toggle accessibility and slip grace, and VO/subtitle sequencer integration.

---

## 7. Risks and Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Wrist/sleeve clipping during 39.8 deg bolt-pull flexion** | Keep Escapement compact (`50 mm`) near `L_wrist_03` pivot (`z = +2.8`); inspect frame 62 in automated close-up screenshots, and if rear bezel clips, add a lightweight `L_elbow_02`-blended sleeve collar or shift attachment to `L_elbow_02` offset. |
| **First-shift shader stall or GTAO ghosting** | Warm both layers, ghost wireframes, and all FX pools via `warmup.js` at load; keep light count fixed; clear/reset `GTAOPass` history on shift frames and verify program count invariance in `verify.mjs`. |
| **22.1 MB GLB + HDRI download weight on GitHub Pages** | Cache-friendly static assets in M1; compress textures (WebP/KTX2) and strip unused vertex attributes via `gltf-transform` in M2 while keeping the exact CC BY 4.0 attribution. |
| **Post-processing cost on laptop iGPUs** | Keep `GTAOPass` half-res, disable `GTAOPass` + `SMAAPass` and lower shadow map to `1024` in Low tier, and cap `devicePixelRatio` at `2` (High) / `1.25` (Low). |
| **Reload or shift state desync** | Drive reload audio and ammo commits directly from `AnimationAction.time`, and keep `shift.js` strictly isolated from weapon/player reset paths. |

---

## 8. Credits Needed (`CREDITS.md`)

- **First-Person Arms & SMG-45 Model (`fps_animated_smg.glb`):** `"fps animated smg"` by **DJMaesen** (`https://sketchfab.com/bumstrum`), sourced from `https://sketchfab.com/3d-models/fps-animated-smg-ea3dad7478624495a5a46f40127b0579`, licensed under **CC BY 4.0** (`https://creativecommons.org/licenses/by/4.0/`). Note runtime adaptations (in-world naming as Sexton-45, subclip slicing, wrist-mounted Escapement attachment).
- **Environment Maps (HDRIs):** **Poly Haven** (`https://polyhaven.com/`), licensed under **CC0 1.0** (list exact chosen THEN outdoor autumn and NOW industrial HDRI slugs in `CREDITS.md` upon download).
- **Architectural PBR Textures:** **ambientCG** (`https://ambientcg.com/`), licensed under **CC0 1.0** (list exact material IDs for board-formed concrete, sandstone, asphalt, painted metal, and foliage in `CREDITS.md` upon download).
- **Audio & Procedural Geometry:** Authored in-repo (Web Audio procedural synthesis, Three.js Escapement mesh, canvas stencils).
