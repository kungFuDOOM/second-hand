# Credits and Asset Attribution

## First-Person Arms and SMG-45 Model

- **Asset:** "fps animated smg" (`public/assets/models/fps_animated_smg.glb`)
- **Author:** DJMaesen (https://sketchfab.com/bumstrum)
- **Source:** https://sketchfab.com/3d-models/fps-animated-smg-ea3dad7478624495a5a46f40127b0579
- **License:** CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
- **Adaptations:** Renamed in-world as the Sexton-45 carbine, sliced into runtime animation subclips via Three.js `AnimationUtils.subclip`, and fitted with the wrist-mounted LONGCASE ESC-2 Escapement hardware mesh.

## Enemy Soldier Model

- **Asset:** "SWAT" animated character (`public/assets/models/enemy_soldier.glb`)
- **Author:** Quaternius (https://quaternius.com/)
- **Source:** https://poly.pizza/m/Btfn3G5Xv4
- **License:** CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
- **Adaptations:** Shipped as the original GLB (not recompressed). At runtime its skinned parts are merged into one mesh, scaled to the 1.8 m enemy height, tinted per faction (ASF troopers cold grey blue with a pale visor, salvage crew worn olive and rust browns), given an in-repo primitive sidearm on the right hand, and its animation clips are remapped to the enemy AI states (idle, patrol, run, aim, shoot, hit flinch, death) with a procedural cover crouch.
- **Armor and look (in-repo, no new third-party assets):** The faceted source normals are replaced with creased smooth normals and a box-projected UV set so the existing tactical weave normal map (`src/render/pbrDetail.js`) covers the fabric. ASF troopers and Commander Voss wear procedurally built armor (`src/combat/soldierGear.js`): chest and back plates, shoulder pads, forearm guards, knee and thigh plates, helmet or peaked cap, a canvas-drawn Sealing Force insignia and, for Voss, a coat, cape and gold rank bars. The Low quality tier drops the detail maps and the extra pieces.

## Environment Maps (HDRIs)

- **Source:** Poly Haven (https://polyhaven.com/)
- **License:** CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
- **THEN Outdoor Autumn Sky:** `autumn_field_puresky` (1K HDR, `public/assets/env/autumn_field_puresky_1k.hdr`, https://polyhaven.com/a/autumn_field_puresky)
- **NOW Industrial Interior:** `aircraft_workshop_01` (1K HDR, `public/assets/env/aircraft_workshop_01_1k.hdr`, https://polyhaven.com/a/aircraft_workshop_01)

## Architectural PBR Textures

### Generated for SECOND HAND

Seamless 1024x1024 albedos generated for SECOND HAND with derived OpenGL normal maps (blurred luminance height and periodic Sobel filter) and subtle roughness maps (inverted local contrast) via `tools/textures/process.py`, shipped as 1K and 512 WebP pairs:

- **Harbour Cobbles (THEN roadway):** `public/assets/textures/harbour_cobbles/` (generated for SECOND HAND)
- **Warm Brick Facade (THEN buildings):** `public/assets/textures/warm_brick/` (generated for SECOND HAND)
- **Painted Plaster (THEN facades and trim):** `public/assets/textures/painted_plaster/` (generated for SECOND HAND)
- **Grimy Board-Formed Concrete (NOW bulkheads and walls):** `public/assets/textures/grimy_concrete/` (generated for SECOND HAND)
- **Hazard Painted Steel (NOW safety strips and ledges):** `public/assets/textures/hazard_steel/` (generated for SECOND HAND)

### CC0 PBR Sets (Poly Haven and ambientCG)

Shipped as 1K and 512 WebP pairs via `tools/textures/process.py`:

- **Source:** Poly Haven (https://polyhaven.com/), License: CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
  - **Sunlit Dressed Stone (THEN arcade, seawall, sidewalks, planters):** `sandstone_blocks_05` (`public/assets/textures/sunlit_stone/`, https://polyhaven.com/a/sandstone_blocks_05)
  - **Weathered Maritime Wood (THEN crates, shopfronts, tram bench):** `brown_planks_07` (`public/assets/textures/weathered_wood/`, https://polyhaven.com/a/brown_planks_07)
  - **Corroded Metal Panels (NOW Authority steel, ducts, trim normals):** `blue_metal_plate` (`public/assets/textures/corroded_metal/`, https://polyhaven.com/a/blue_metal_plate)
  - **Tree Bark (THEN tree trunks and branches):** `bark_brown_01` (`public/assets/textures/tree_bark/`, https://polyhaven.com/a/bark_brown_01)
- **Source:** ambientCG (https://ambientcg.com/), License: CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
  - **Street Asphalt (NOW roadway):** `Asphalt031` (`public/assets/textures/asphalt/`, https://ambientcg.com/view?id=Asphalt031)
  - **Foliage Cluster Card (THEN instanced tree canopies and planter shrubs):** Composited cluster card with alpha, normal, roughness, and mip-safe edge bleed from `LeafSet010` (https://ambientcg.com/view?id=LeafSet010) and `LeafSet009` (https://ambientcg.com/view?id=LeafSet009), stored in `public/assets/textures/foliage_card/`.

## Audio and Procedural Geometry

- Time shift (`shift-impact.mp3`), SMG shot (`smg-shot.mp3`), enemy shot (`enemy-shot.mp3`), body hit (`body-hit.mp3`), reload foley (`reload-mag-out.mp3`, `reload-mag-in.mp3`, `reload-bolt.mp3`), and THEN/NOW ambience loops (`amb-then.mp3`, `amb-now.mp3`): source takes generated with ElevenLabs Sound Effects v3 for SECOND HAND, then sound designed offline with spotify/pedalboard (layering, distortion, compression, room reverb, limiting, seamless equal-power loop crossfades) and librosa (transient aligned to frame 0). Script: `tools/sound/design.py`.
- Authored in-repo: Web Audio procedural synthesis, Three.js architectural extrusions and Escapement mesh, instanced foliage cluster cards, and canvas-generated signage, Authority notices, and bronze plaque textures.

## Asset Compression

- The first person arms model is compressed with gltfpack (zeux/meshoptimizer, MIT): meshopt geometry and animation, quantized, WebP textures (22 MB to 2.9 MB). Loaded with three's MeshoptDecoder. WebP textures need a modern browser.
- Level PBR textures are compressed to 1K WebP for High quality and 512 WebP for Low quality (`public/assets/textures/`).
