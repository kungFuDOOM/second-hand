# Pistol reload animation: notes (not started in code)

Planned order, from the user's clarification: old magazine out, new magazine in, then one overhand
top rack of the slide taken from the second rack in reload.mov. Plays once per reload, never after shots.

Current game reload (read earlier): the pistol reload is procedural, not a glTF clip.
src/viewmodel/pistol.js holds keyframed tracks for reload_tac (1.2 s) and reload_empty (1.6 s) over
channels gx gy gz pitch yaw roll, left hand lx ly lz lroll open, mag, magx, slide, trigger. The
magazine moves along MAG_AXIS (0,-1,-0.27) and the slide moves back along -Z by up to 3.4. Beats are
in PISTOL_RELOAD_BEATS. The SMG instead splits the `allanims` clip of fps_animated_smg.glb with an
AnimationMixer. The pistol GLB has no skeleton, so a Blender clip would need either an armature added
to vm_pistol.glb plus an AnimationMixer in pistol.js, or the Blender keys baked out to the existing
procedural channels.

Model nodes ready for it: pistol_slide, pistol_mag, pistol_trigger, and pistol_slide_stop and
pistol_mag_release parented under pistol_frame with origins on their pivots.

Frames pulled: /workspace/sh-reload/frames (10 fps, 640 px wide, from 2.6 s), contact sheets
/workspace/sh-reload/sheet0.jpg, sheet1.jpg, rack2.jpg. The clip is filmed from above looking down at a
table, and the toy is small in frame, so roll and pitch cannot be read reliably from these frames
without tracking. Rough reading: about 6.6 to 6.9 s the gun is turned onto its side (the side rack),
about 7.1 to 7.3 s the support hand comes over the top, about 7.5 to 7.8 s the slide is back. Treat
breakdown.md numbers (roll left about 45 deg, muzzle up about 20 deg) as the working targets until
measured properly.
