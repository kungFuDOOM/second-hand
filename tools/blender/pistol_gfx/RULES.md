# Pistol gfx rules (new first person pistol for SECOND HAND)

Design: an original, believable modern polymer frame, striker fired service pistol. No brand names,
logos, markings or text anywhere.

## Space and fit (must not change, the hands, aim pose and animations depend on it)
- Authored in the viewmodel rig's centimetre space: +Z down the barrel (muzzle), +Y up, +X to the
  player's left. In Blender this is B(x, y, z) = (x, -z, y), as in tools/blender/pistol_vm.py.
- The grip must stay where the current grip is: front strap z about 11.2 at y 8.0 down to z 8.2 at
  y -3.0, back strap z about 4.7 at y 8.0 down to z 2.9 at y -3.0, grip half width about 1.3 cm,
  mag baseplate bottom near y -4.1. The right hand wraps this grip.
- Sight line (top of front sight / top of rear notch) at y 13.35 to 13.55. The ADS code centres the
  sight line at 13.35 cm.
- Muzzle face near z 23.2 to 23.6. Muzzle anchor is (0, 11, 24), eject anchor (-1.7, 11.6, 12).
- Real world reference size about 185 mm long, 135 mm tall; the game pistol is about 22 cm long in
  rig units, so treat 1 mm as about 0.118 rig cm when converting the parts.json, but the fit
  constraints above win where they conflict.

## Nodes the game animates (src/viewmodel/pistol.js)
- `pistol_frame`, `pistol_slide`, `pistol_mag`, `pistol_trigger` must exist as nodes, each with its
  origin at the rig origin (0,0,0) in its rest pose, because the code sets slide.position.z = -slide
  (slide travels back up to 3.4), trigger.position.z = -trigger (up to 0.5), mag.position along
  (0,-1,-0.27) by up to 26 and hides/scales the mag.
- Reload ready: `pistol_slide_stop` and `pistol_mag_release` as separate named nodes, parented under
  `pistol_frame`, with their object origins on their pivot (the slide stop pin axis, the mag release
  button centre) so a later reload clip can rotate or press them. Slide and magazine are separate.
  Export an armature only if it costs nothing; separate named objects with proper pivots are enough.

## Look
- Slide with front and rear cocking serrations (real cut grooves), ejection port on the right side
  (-X is the player's right? check: +X is screen left, so the ejection port is on -X), barrel hood
  visible in the port, sights with white or tritium dots, beveled slide edges.
- Frame: polymer, stippled grip (normal and roughness detail), trigger guard with a squared or
  hooked front, curved trigger with safety blade, slide stop lever on the left (+X), mag release on
  the left (+X) behind the trigger, takedown lever, accessory rail with slots under the dust cover,
  magazine baseplate.
- Bevels on every hard edge and a weighted normal modifier so edges catch the light.
- PBR: matte polymer frame, slightly worn dark metal slide with edge wear, stippled grip.
  Textures 1024 or 2048, compressed (JPEG or WebP in the GLB). Under about 15k triangles total.
- Must look good under the game lighting and tone mapping. Note dressMaterials in pistol.js
  currently overwrites map and roughnessMap with a runtime wear texture and scales colours; the
  integration must not destroy the new baked textures.

## Output
- Build script: tools/blender/pistol_gfx/build_pistol.py (headless, writes an intermediate GLB and
  the final public/assets/models/vm_pistol.glb only when integrating).
- Renders: /workspace/pistol-gfx/renders/.
