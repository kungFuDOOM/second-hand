# Level 5 RECOVERY: swarm contract (temporary, removed at integration)

Canon: /workspace/second-hand-campaign.md section "Mission 6: Recovery" (lines 346-368), tone rules (110-116), cast (588-616).
NOW = the sealed LONGCASE laboratory, Tier Minus-6, behind Dig 9, sixty years of dust, reoccupied by ASF Recovery.
THEN = Merrow Central Library and Records Hall, 4 OCT 2411. HUD date "4 OCT 2411". Player text: no dashes, no religious or space words.
World x = 1600 + local x. NOW = timeline 1, THEN = timeline 0.

## Ownership (edit ONLY your files; need something elsewhere -> say so in your final report)
- ORCHESTRATOR: src/main.js, index.html, src/debug/hook.js, src/ui/touchControls.js, scripts/verify-level5.mjs, package.json, this doc, README, git.
- (a) MISSION: src/mission/recovery.js, src/mission/recovery.test.js, src/mission/recoveryOutro.test.js, src/core/campaignProgress*.js
- (b) WORLD: src/world/recovery/{layout,recoveryLevel,materials,surfaces}.js, new src/world/recovery/*.js, layout.test.js. Not encounters.js.
- (c) ENEMIES: src/combat/*, src/world/recovery/encounters.js + encounters.test.js, src/ui/hud.js, src/fx/audio.js
- (d) GRAPHICS: src/render/*, src/fx/{fx,arcBolts,fireSmoke,steam,levelFire,recoveryFx}.js, src/player/*, src/core/{time,loop,input,feelMath,settings,dynamicRes}.js, src/viewmodel/*
- (e) CINEMATIC+AUDIO: src/cinematics/*, src/mission/recoveryLines.js, src/fx/{music,musicDirector,stings}.js, vite.config.js, public/assets/audio/*, CREDITS.md, docs/story.md, /workspace/second-hand-fps15/l5-vo-manifest.json

## Mission steps (a)
lab_arrive, lab_arm, lab_guards, cells_fight, decon_valve, decon_interlock, decon_ambush, core_fight, core_files, core_hold, core_escape
Export: createRecoveryMission(deps), RECOVERY_STEPS, STEP_START, RECOVERY_CHECKPOINT_KEY='sh-recovery-checkpoint', re-export RECOVERY_VOICE_IDS.
missionId 'recovery'. deps = the same as createSpineMission (incl. `cutscenes`), plus `recoveryFx` (may be null). Same returned surface as spine (incl. tickCinematic). getState() also has: crossings, snaps, copy (0..1), blackout (0..1), wave, falls.

## Level API (b), all methods keep { immediate } where they have it
Existing: setDoorOpen/isDoorOpen (airlock, arms, cells, decon, lock, core, serviceN, serviceS, lift), setCacheUsed, setCarbineTaken, setCurtain, curtainOn, setInterlock, setValve, setAlarm(0..1), setBreach(0..1), setVisible, setQuality, setWarmupVisible, setDepthProxy, updateView, tick.
New: setBlackout(k 0..1, { immediate }) = room lamps, wells, servers and screens die in 2650, low emergency strips along the way to the lift come on (2411 untouched).
     setCopyProgress(k 0..1) = console screen and archive racks light up as the copy runs. `consolePos` {x,y,z}.
FROZEN: positions and ids in BLOCKS, FLOORS, STAIRS, DOORS, SPAWNS, TRIGGERS, RACK, INTERLOCK, VALVE, CONSOLE, CACHES, ARMOR, COVER. Adding is fine when it blocks no route, spawn, enemy box or cover point.

## Enemies API (c)
Spec: `tether: true`, `crossBounds: { 0: box, 1: box }` (box = {minX,maxX,minZ,maxZ}). Enemy `.timeline` becomes live (changes on a crossing); getState().timeline and `.tether` {phase:'idle'|'telegraph'|'snapped', ...} too. enemies.reset* puts them back in the era and place of their spec.
Holt shifts away from an engaged tether trooper -> short beat -> 0.4 s telegraph at the arrival point in Holt's era -> he arrives, then >= 0.55 s before he can shoot. Holt shifting during the telegraph snaps it: back in the era he left, staggered 1 s.
enemies.armFirstCrossing() : the next crossing has a 0.8 s telegraph. Event bus:
  'tetherTelegraph' { id, pos, from, to, seconds, first }  'tetherArrive' { id, pos, timeline }  'tetherSnap' { id, pos, timeline }
Three channels: ghost silhouette at arrival point, rising positional whine + escapement tick (audio.playTetherWhine/Snap/Arrive), HUD crosshair-edge tick in its own colour.
GROUPS (l5-*): guards, cellsA, cellsB, ambush, coreA, coreB, coreC (second hold wave, in the blackout), escape. ENEMY_SPECS[group]. ALL_GROUPS.
Character variants for cutscenes: 'recovery' (trooper with forearm tether rig, cable, backpack unit), 'marsh' (the same kit, hurt young private, helmet or mask off if the assets allow it).

## Render API (d)
lighting.setBlackout(k 0..1, { immediate }): 2650 l5-* zones drop to emergency light; muzzle flashes then carry the room. Reset to 0 on any other zone. No lights added or removed at runtime.
src/fx/recoveryFx.js: createRecoveryFx({ scene, settings }) -> { object, setVisible, setWarmupVisible(v, camera), setDepthProxy, setQuality, setTimeline(t), setBlackout(k), burst(kind:'glitch'|'paper'|'sparks', pos), tick(dt, camera), dispose }. GPU (shader driven) particles.

## Cinematic (e)
CUTSCENES.l5_outro, handoff 'fade', 24-38 s, voices l5_outro_<who>_NN, staged at the core's east end and lift (local x 126..146, |z| < 6, floor y 0). Hooks sent through onEvent(id), handled by (a): 'lift_hold' (lift door open), 'lights_out' (blackout 1, immediate), 'emergency' (blackout 0.8), 'lift_slam' (lift door shut).
Stings: new ids only play when the file is there (no failed requests). 'gridDown' = the blackout hit, 'copyDone' = archive copied. audio.playSting returns false when missing.

## Working rules
No browser of any kind. No git add/commit/stash/checkout. No npm install. Do not write dist: check with `npx vite build --outDir /tmp/l5-build-<letter> --emptyOutDir` (may fail on someone else's half finished file: retry).
Run your own unit tests with `node --test <files>`. Levels 1-4 must keep working and look no worse. No program may first compile during play: everything new must be drawable in warmup.
Do not kill processes you did not start. Do not start agents of your own.

## RESUME STATUS (second swarm; the drafts at 57f8283 are the base, extend them, do not restart)
Build passes; 1 unit test fails (recovery.test.js "voices never talk over each other").
- (a) recovery.js complete draft (1262 lines) + tests. Left: that failure, a review against the final encounters, a 5 to 8 minute pace.
- (b) recoveryLevel.js predates the swarm. MISSING: setBlackout, setCopyProgress, consolePos, layout.test.js, the LONGCASE lab / Central Library identity and dressing (old text says "Containment and Triage Wing" and "Civic Archive and Clinic": both are wrong now).
- (c) tether.js, tetherKit.js, soldierModel/armoredSoldier variants done. MISSING: tetherGhost.js, all wiring in enemies.js, armFirstCrossing, events, groups coreC + escape, tether/crossBounds in specs, HUD tick, audio.playTether*, tests.
- (d) softShadows, recoveryLights, lighting.setBlackout, recoveryFx, post/atmosphere/fogVolumes edits drafted. Left: review, the gaps of the graphics and feel list, player/viewmodel/core feel.
- (e) scenes.js l5_outro, actorPoses.js, director poses, recoveryLines.js, recoveryOutro.test.js done. MISSING: stings gridDown/copyDone (skip when no file), vite config list for stings, music cues, VO manifest, CREDITS, story.md.
- ORCHESTRATOR: main.js wiring and verify-level5.mjs drafted; browser work is all done at integration.
