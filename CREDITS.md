# Credits and Asset Attribution

## First-Person Arms and SMG-45 Model

- **Asset:** "fps animated smg" (`public/assets/models/fps_animated_smg.glb`)
- **Author:** DJMaesen (https://sketchfab.com/bumstrum)
- **Source:** https://sketchfab.com/3d-models/fps-animated-smg-ea3dad7478624495a5a46f40127b0579
- **License:** CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
- **Adaptations:** Renamed in-world as the Sexton-45 carbine, sliced into runtime animation subclips via Three.js `AnimationUtils.subclip`, and fitted with the wrist-mounted LONGCASE ESC-2 Escapement hardware mesh.

## Environment Maps (HDRIs)

- **Source:** Poly Haven (https://polyhaven.com/)
- **License:** CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
- **THEN Outdoor Autumn Sky:** `autumn_field_puresky` (1K HDR, `public/assets/env/autumn_field_puresky_1k.hdr`, https://polyhaven.com/a/autumn_field_puresky)
- **NOW Industrial Interior:** `aircraft_workshop_01` (1K HDR, `public/assets/env/aircraft_workshop_01_1k.hdr`, https://polyhaven.com/a/aircraft_workshop_01)

## Architectural PBR Textures

- **Source:** ambientCG (https://ambientcg.com/)
- **License:** CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
- **Poured Concrete:** `Concrete034` (1K-JPG: Color, NormalGL, Roughness, `public/assets/textures/concrete/`, https://ambientcg.com/view?id=Concrete034)
- **Harbourside Sandstone:** `Bricks084` (1K-JPG: Color, NormalGL, Roughness, `public/assets/textures/sandstone/`, https://ambientcg.com/view?id=Bricks084)
- **Harbourside Brick:** `Bricks059` (1K-JPG: Color, NormalGL, Roughness, `public/assets/textures/brick/`, https://ambientcg.com/view?id=Bricks059)
- **Street Asphalt:** `Asphalt031` (1K-JPG: Color, NormalGL, Roughness, `public/assets/textures/asphalt/`, https://ambientcg.com/view?id=Asphalt031)
- **Painted Industrial Metal:** `PaintedMetal012` (1K-JPG: Color, NormalGL, Roughness, Metalness, `public/assets/textures/painted_metal/`, https://ambientcg.com/view?id=PaintedMetal012)

## Audio and Procedural Geometry

- Time shift (`shift-impact.mp3`), SMG shot (`smg-shot.mp3`), enemy shot (`enemy-shot.mp3`), body hit (`body-hit.mp3`), reload foley (`reload-mag-out.mp3`, `reload-mag-in.mp3`, `reload-bolt.mp3`), and THEN/NOW ambience loops (`amb-then.mp3`, `amb-now.mp3`): source takes generated with ElevenLabs Sound Effects v3 for SECOND HAND, then sound designed offline with spotify/pedalboard (layering, distortion, compression, room reverb, limiting, seamless equal-power loop crossfades) and librosa (transient aligned to frame 0). Script: `tools/sound/design.py`.
- Authored in-repo: Web Audio procedural synthesis, Three.js architectural extrusions and Escapement mesh, and canvas-generated signage, Authority notices, and bronze plaque textures.

## Asset Compression

- The first person arms model is compressed with gltfpack (zeux/meshoptimizer, MIT): meshopt geometry and animation, quantized, WebP textures (22 MB to 2.9 MB). Loaded with three's MeshoptDecoder. WebP textures need a modern browser.
