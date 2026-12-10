#!/usr/bin/env python3
"""
Complete PBR texture processing pipeline for SECOND HAND (U11a).

1. Processes generated 1024x1024 seamless albedos in
   /workspace/second-hand-assets/gen-textures/ by deriving OpenGL normal maps
   (blurred luminance height + periodic Sobel) and subtle roughness maps
   (inverted local contrast).
2. Builds a seamless hazard-striped steel texture (authored stripes + chipped
   paint wear) and a dense multi-leaf foliage cluster card with alpha, normal,
   roughness, and mip-safe RGB edge dilation from ambientCG CC0 LeafSet010/009.
3. Packages selected CC0 1K PBR sets (Poly Haven + existing ambientCG asphalt)
   with 2x2 tiling previews and phone-friendly 1K + 512 WebP pairs in
   public/assets/textures/<name>/.
"""

from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

GEN_DIR = Path("/workspace/second-hand-assets/gen-textures")
PREVIEW_DIR = GEN_DIR / "previews"
CC0_PH_DIR = Path("/workspace/second-hand-assets/cc0-cache/ph")
CC0_ACG_DIR = Path("/workspace/second-hand-assets/cc0-cache/acg")
OUT_ROOT = Path("/workspace/second-hand/public/assets/textures")

# Generated seamless textures (albedo -> derived GL normal + derived subtle roughness)
GENERATED_CONFIGS = {
    "harbour_cobbles": {
        "src": "cobble_albedo.png",
        "normal_strength": 3.4,
        "height_sigma": 1.1,
        "rough_min": 0.62,
        "rough_max": 0.88,
        "webp_quality": 83,
    },
    "warm_brick": {
        "src": "warm_brick_albedo.png",
        "normal_strength": 3.2,
        "height_sigma": 1.0,
        "invert_height": True,
        "rough_min": 0.66,
        "rough_max": 0.90,
        "webp_quality": 83,
    },
    "painted_plaster": {
        "src": "painted_plaster_albedo.png",
        "normal_strength": 1.8,
        "height_sigma": 1.4,
        "rough_min": 0.68,
        "rough_max": 0.88,
        "webp_quality": 82,
    },
    "grimy_concrete": {
        "src": "grimy_concrete_albedo.png",
        "normal_strength": 2.8,
        "height_sigma": 1.1,
        "rough_min": 0.68,
        "rough_max": 0.92,
        "webp_quality": 82,
    },
    "hazard_steel": {
        "src": "hazard_steel_albedo.png",
        "normal_strength": 2.4,
        "height_sigma": 1.0,
        "rough_min": 0.36,
        "rough_max": 0.72,
        "webp_quality": 83,
    },
}

# CC0 PBR sets with native albedo, normalgl, roughness maps
CC0_PH_CONFIGS = {
    "sunlit_stone": {"slug": "sandstone_blocks_05", "webp_quality": 83},
    "weathered_wood": {"slug": "brown_planks_07", "webp_quality": 83},
    "corroded_metal": {"slug": "blue_metal_plate", "webp_quality": 82},
    "tree_bark": {"slug": "bark_brown_01", "webp_quality": 82},
}


def rgb_to_luminance(rgb: np.ndarray) -> np.ndarray:
    """Perceptual luminance in [0, 1] from float32 RGB in [0, 1]."""
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def periodic_sobel(height: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Compute wrap-around 3x3 Sobel gradients (dx, dy_down) on a 2D array."""
    p = np.pad(height, 1, mode="wrap")
    dx = (
        (p[0:-2, 2:] + 2.0 * p[1:-1, 2:] + p[2:, 2:])
        - (p[0:-2, 0:-2] + 2.0 * p[1:-1, 0:-2] + p[2:, 0:-2])
    ) * 0.25
    dy = (
        (p[2:, 0:-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:])
        - (p[0:-2, 0:-2] + 2.0 * p[0:-2, 1:-1] + p[0:-2, 2:])
    ) * 0.25
    return dx, dy


def derive_normal_gl(
    rgb: np.ndarray,
    strength: float = 2.8,
    height_sigma: float = 1.1,
    periodic: bool = True,
    invert_height: bool = False,
) -> np.ndarray:
    """Derive an OpenGL tangent-space normal map (+X right, +Y up, +Z out)."""
    lum = rgb_to_luminance(rgb)
    if invert_height:
        lum = 1.0 - lum
    mode = "wrap" if periodic else "nearest"
    height = gaussian_filter(lum, sigma=height_sigma, mode=mode)

    if periodic:
        dx, dy = periodic_sobel(height)
    else:
        p = np.pad(height, 1, mode="edge")
        dx = (
            (p[0:-2, 2:] + 2.0 * p[1:-1, 2:] + p[2:, 2:])
            - (p[0:-2, 0:-2] + 2.0 * p[1:-1, 0:-2] + p[2:, 0:-2])
        ) * 0.25
        dy = (
            (p[2:, 0:-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:])
            - (p[0:-2, 0:-2] + 2.0 * p[0:-2, 1:-1] + p[0:-2, 2:])
        ) * 0.25

    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(nx, dtype=np.float32)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx = nx * inv_len * 0.5 + 0.5
    ny = ny * inv_len * 0.5 + 0.5
    nz = nz * inv_len * 0.5 + 0.5

    normal = np.stack([nx, ny, nz], axis=-1)
    return np.clip(normal * 255.0 + 0.5, 0, 255).astype(np.uint8)


def derive_roughness(
    rgb: np.ndarray,
    rough_min: float = 0.62,
    rough_max: float = 0.90,
    periodic: bool = True,
) -> np.ndarray:
    """Derive subtle roughness from inverted local contrast."""
    lum = rgb_to_luminance(rgb)
    mode = "wrap" if periodic else "nearest"
    local_mean = gaussian_filter(lum, sigma=6.0, mode=mode)
    local_var = gaussian_filter((lum - local_mean) ** 2, sigma=6.0, mode=mode)
    contrast = np.sqrt(np.maximum(local_var, 0.0))

    p95 = float(np.percentile(contrast, 95)) + 1e-5
    norm_contrast = np.clip(contrast / p95, 0.0, 1.0)
    inv_contrast = gaussian_filter(1.0 - norm_contrast, sigma=1.2, mode=mode)
    rough = rough_min + inv_contrast * (rough_max - rough_min)
    return np.clip(rough * 255.0 + 0.5, 0, 255).astype(np.uint8)


def edge_seam_score(rgb: np.ndarray) -> tuple[float, float]:
    """Mean absolute edge difference across horizontal and vertical wrap seams."""
    h_diff = float(np.mean(np.abs(rgb[:, 0, :] - rgb[:, -1, :])))
    v_diff = float(np.mean(np.abs(rgb[0, :, :] - rgb[-1, :, :])))
    return h_diff, v_diff


def make_2x2_preview(img: Image.Image, out_path: Path) -> None:
    """Save a 1024x1024 2x2 tiled preview (each tile 512x512) to inspect seams."""
    tile = img.resize((512, 512), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (1024, 1024))
    canvas.paste(tile, (0, 0))
    canvas.paste(tile, (512, 0))
    canvas.paste(tile, (0, 512))
    canvas.paste(tile, (512, 512))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, "PNG")


def export_webp_pair(
    img_1k: Image.Image,
    out_dir: Path,
    stem: str,
    quality: int = 83,
    is_normal: bool = False,
) -> tuple[int, int]:
    """Write <stem>.webp (1024) and <stem>_512.webp (512) and return byte sizes."""
    out_dir.mkdir(parents=True, exist_ok=True)
    p1k = out_dir / f"{stem}.webp"
    p512 = out_dir / f"{stem}_512.webp"

    q = max(quality, 90) if is_normal else quality
    img_1k.save(p1k, "WEBP", quality=q, method=6)

    img_512 = img_1k.resize((512, 512), Image.Resampling.LANCZOS)
    if is_normal:
        arr = np.asarray(img_512, dtype=np.float32) / 255.0 * 2.0 - 1.0
        length = np.sqrt(np.sum(arr * arr, axis=-1, keepdims=True) + 1e-8)
        arr = np.clip((arr / length * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
        img_512 = Image.fromarray(arr, mode="RGB")
    img_512.save(p512, "WEBP", quality=q, method=6)

    return p1k.stat().st_size, p512.stat().st_size


def dilate_rgb_into_transparent(rgba: np.ndarray, iterations: int = 28) -> np.ndarray:
    """Bleed opaque RGB outward into transparent pixels so mipmaps stay halo-free."""
    rgb = rgba[..., :3].astype(np.float32).copy()
    mask = rgba[..., 3] > 24

    for _ in range(iterations):
        if np.all(mask):
            break
        padded_rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        padded_m = np.pad(mask.astype(np.float32), ((1, 1), (1, 1)), mode="edge")

        acc = np.zeros_like(rgb)
        wt = np.zeros(mask.shape, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys = slice(1 + dy, 1 + dy + rgb.shape[0])
                xs = slice(1 + dx, 1 + dx + rgb.shape[1])
                w = padded_m[ys, xs]
                acc += padded_rgb[ys, xs] * w[..., None]
                wt += w

        grow = (~mask) & (wt > 0.0)
        if not np.any(grow):
            break
        rgb[grow] = acc[grow] / wt[grow, None]
        mask[grow] = True

    out = rgba.copy()
    out[..., :3] = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
    return out


def make_periodic_fbm(size: int, seed: int, octaves: list[tuple[float, float]]) -> np.ndarray:
    """Periodic multi-scale smooth noise in [0, 1] using wrap-mode Gaussian filtering."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    weight_sum = 0.0
    for sigma, amp in octaves:
        raw = rng.standard_normal((size, size)).astype(np.float32)
        smooth = gaussian_filter(raw, sigma=sigma, mode="wrap")
        std = float(np.std(smooth)) + 1e-6
        acc += (smooth / std) * amp
        weight_sum += amp
    acc /= max(weight_sum, 1e-6)
    lo, hi = np.percentile(acc, [2, 98])
    return np.clip((acc - lo) / max(hi - lo, 1e-5), 0.0, 1.0)


def build_hazard_steel_source() -> Path:
    """
    Generate a 1024x1024 mathematically seamless diagonal hazard-painted steel
    albedo combining crisp industrial yellow/charcoal stripes with subtle chipped
    bare steel wear and oil grime.
    """
    size = 1024
    yy, xx = np.indices((size, size), dtype=np.float32)

    # 45-degree diagonal phase: integer number of cycles (4) ensures 100% seamless wrap.
    phase = ((xx + yy) / size) * 4.0
    frac = phase - np.floor(phase)

    # Slight organic paint edge wobble using periodic noise.
    wobble = (make_periodic_fbm(size, 41, [(18.0, 0.5), (4.0, 0.5)]) - 0.5) * 0.022
    stripe_mask = np.clip(((frac + wobble) % 1.0 - 0.495) / 0.015 + 0.5, 0.0, 1.0)

    # Base painted colors (industrial ochre-yellow + weathered charcoal).
    yellow = np.array([0.84, 0.64, 0.14], dtype=np.float32)
    charcoal = np.array([0.13, 0.15, 0.17], dtype=np.float32)
    bare_steel = np.array([0.46, 0.49, 0.52], dtype=np.float32)
    rust_stain = np.array([0.36, 0.21, 0.12], dtype=np.float32)

    # Subtle grime, brushed streaks, and paint chipping.
    grime = make_periodic_fbm(size, 77, [(42.0, 0.6), (10.0, 0.4)])
    micro = make_periodic_fbm(size, 99, [(6.0, 0.5), (1.8, 0.5)])
    scratches = make_periodic_fbm(size, 123, [(2.5, 0.7), (0.9, 0.3)])

    # Modulate paint with weathered tonal variation.
    y_col = yellow[None, None, :] * (0.86 + 0.22 * grime[..., None])
    c_col = charcoal[None, None, :] * (0.85 + 0.25 * grime[..., None])
    rgb = c_col * (1.0 - stripe_mask[..., None]) + y_col * stripe_mask[..., None]

    # Chipped bare steel spots concentrated lightly near stripe edges + random knocks.
    edge_band = 1.0 - np.abs(stripe_mask * 2.0 - 1.0)
    chip_field = micro * 0.65 + scratches * 0.35 + edge_band * 0.20
    chip_mask = np.clip((chip_field - 0.79) / 0.06, 0.0, 1.0) * 0.78
    rgb = rgb * (1.0 - chip_mask[..., None]) + bare_steel[None, None, :] * chip_mask[..., None]

    # Faint rust/oil streaks in crevices.
    oil_mask = np.clip((grime * (1.0 - micro) - 0.38) / 0.22, 0.0, 1.0) * 0.28
    rgb = rgb * (1.0 - oil_mask[..., None]) + rust_stain[None, None, :] * oil_mask[..., None]

    # Subtle horizontal bolted panel seam lines (top & middle) for industrial scale.
    seam_y = np.minimum(np.abs(yy - 512.0), np.minimum(yy, size - yy))
    seam_dark = np.exp(-((seam_y / 3.2) ** 2)) * 0.35
    rgb *= (1.0 - seam_dark[..., None])

    out_path = GEN_DIR / "hazard_steel_albedo.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(rgb * 255.0 + 0.5, 0, 255).astype(np.uint8), mode="RGB").save(out_path, "PNG")
    return out_path


def extract_acg_leaf_sprites(aid: str, grid_cols: int, grid_rows: int) -> list[dict]:
    """Slice an ambientCG LeafSet grid into individual RGBA + normal + roughness leaf sprites."""
    base = CC0_ACG_DIR / aid
    col = Image.open(base / f"{aid}_1K-JPG_Color.jpg").convert("RGB")
    opa = Image.open(base / f"{aid}_1K-JPG_Opacity.jpg").convert("L")
    nrm = Image.open(base / f"{aid}_1K-JPG_NormalGL.jpg").convert("RGB")
    rgh = Image.open(base / f"{aid}_1K-JPG_Roughness.jpg").convert("L")

    w, h = col.size
    cw, ch = w // grid_cols, h // grid_rows
    sprites = []
    for gy in range(grid_rows):
        for gx in range(grid_cols):
            box = (gx * cw, gy * ch, (gx + 1) * cw, (gy + 1) * ch)
            c_crop = col.crop(box)
            o_crop = opa.crop(box)
            n_crop = nrm.crop(box)
            r_crop = rgh.crop(box)

            # Tighten crop around non-transparent pixels.
            o_arr = np.asarray(o_crop)
            ys, xs = np.where(o_arr > 40)
            if len(xs) < 200:
                continue
            pad = 6
            x0, x1 = max(0, int(xs.min()) - pad), min(cw, int(xs.max()) + pad + 1)
            y0, y1 = max(0, int(ys.min()) - pad), min(ch, int(ys.max()) + pad + 1)
            tbox = (x0, y0, x1, y1)

            c_arr = np.asarray(c_crop.crop(tbox), dtype=np.uint8)
            a_arr = np.asarray(o_crop.crop(tbox), dtype=np.uint8)
            rgba = np.dstack([c_arr, a_arr])
            # Remove dark fringe around CC0 black-background leaves before compositing.
            rgba = dilate_rgb_into_transparent(rgba, iterations=8)
            sprites.append(
                {
                    "rgba": Image.fromarray(rgba, mode="RGBA"),
                    "normal": n_crop.crop(tbox),
                    "rough": r_crop.crop(tbox),
                }
            )
    return sprites


def build_foliage_cluster_card(export: bool = True) -> dict:
    """
    Composite ambientCG CC0 maple and birch leaves (LeafSet010 + LeafSet009)
    into a dense, sunlit 1024x1024 organic foliage cluster card with matching
    alpha, normal, roughness, and mip-safe RGB edge bleed.
    """
    sprites_maple = extract_acg_leaf_sprites("LeafSet010", 2, 2)
    sprites_birch = extract_acg_leaf_sprites("LeafSet009", 3, 2)
    all_sprites = sprites_maple * 3 + sprites_birch  # Favor crisp iconic maple silhouettes

    size = 1024
    # Accumulate RGBA color, normal, and roughness using painter's order (inner dark -> outer bright).
    col_canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    nrm_canvas = Image.new("RGBA", (size, size), (128, 128, 255, 255))
    rgh_canvas = Image.new("RGBA", (size, size), (185, 185, 185, 255))

    rng = np.random.default_rng(2411)

    # 3 concentric depth layers filling a tight circular disc (radius ~460 px) so octagonal
    # foliage cards have almost zero empty border pixels (prevents GTAO halos against the sky).
    layers = [
        {"count": 26, "r_min": 0.0, "r_max": 205.0, "scale": (0.52, 0.68), "bright": 0.78},
        {"count": 36, "r_min": 140.0, "r_max": 335.0, "scale": (0.46, 0.62), "bright": 0.98},
        {"count": 42, "r_min": 255.0, "r_max": 405.0, "scale": (0.38, 0.54), "bright": 1.15},
    ]

    for layer in layers:
        for idx in range(layer["count"]):
            sp = all_sprites[int(rng.integers(0, len(all_sprites)))]
            angle_rad = (idx / layer["count"]) * 2.0 * np.pi + float(rng.uniform(-0.20, 0.20))
            radius = float(rng.uniform(layer["r_min"], layer["r_max"]))
            cx = size * 0.5 + np.cos(angle_rad) * radius
            cy = size * 0.5 + np.sin(angle_rad) * radius

            # Point leaves generally outward from center for natural radial branch clustering.
            rot_deg = -np.degrees(angle_rad) - 90.0 + float(rng.uniform(-32.0, 32.0))
            sc = float(rng.uniform(layer["scale"][0], layer["scale"][1]))

            rw = max(32, int(sp["rgba"].width * sc))
            rh = max(32, int(sp["rgba"].height * sc))

            leaf_rgba = sp["rgba"].resize((rw, rh), Image.Resampling.LANCZOS)
            # Lift & gently neutralize green channel bias so Three.js instanceColor tinting
            # yields both saturated emerald greens AND luminous golden-amber autumn crowns cleanly.
            arr = np.asarray(leaf_rgba, dtype=np.float32)
            lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
            desat = 0.58  # Keep organic vein/edge variation while allowing crisp gold/green tinting
            for c in range(3):
                arr[..., c] = arr[..., c] * (1.0 - desat) + lum * desat
            b_gain = layer["bright"] * float(rng.uniform(0.93, 1.07))
            arr[..., 0] = np.clip(arr[..., 0] * b_gain * 1.38 + 22.0, 0, 255)
            arr[..., 1] = np.clip(arr[..., 1] * b_gain * 1.42 + 24.0, 0, 255)
            arr[..., 2] = np.clip(arr[..., 2] * b_gain * 1.24 + 14.0, 0, 255)
            leaf_rgba = Image.fromarray(arr.astype(np.uint8), mode="RGBA").rotate(
                rot_deg, resample=Image.Resampling.BICUBIC, expand=True
            )

            # Matching normal & roughness rotated by same angle, masked by leaf alpha.
            alpha_mask = leaf_rgba.split()[3]
            leaf_nrm = sp["normal"].resize((rw, rh), Image.Resampling.LANCZOS).rotate(
                rot_deg, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=(128, 128, 255)
            ).convert("RGBA")
            leaf_nrm.putalpha(alpha_mask)

            leaf_rgh = sp["rough"].resize((rw, rh), Image.Resampling.LANCZOS).rotate(
                rot_deg, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=185
            ).convert("RGBA")
            leaf_rgh.putalpha(alpha_mask)

            px = int(cx - leaf_rgba.width * 0.5)
            py = int(cy - leaf_rgba.height * 0.5)
            col_canvas.alpha_composite(leaf_rgba, (px, py))
            nrm_canvas.alpha_composite(leaf_nrm, (px, py))
            rgh_canvas.alpha_composite(leaf_rgh, (px, py))

    # Mip-safe RGB dilation into transparent pixels so alpha-tested trees have zero dark halos!
    col_arr = np.array(col_canvas, dtype=np.uint8)
    # Keep crisp clean outer margin (zero leaves touching border)
    col_arr[:8, :, 3] = 0
    col_arr[-8:, :, 3] = 0
    col_arr[:, :8, 3] = 0
    col_arr[:, -8:, 3] = 0
    col_arr = dilate_rgb_into_transparent(col_arr, iterations=32)
    final_rgba = Image.fromarray(col_arr, mode="RGBA")
    final_nrm = nrm_canvas.convert("RGB")
    final_rgh = rgh_canvas.convert("L")

    albedo_out = GEN_DIR / "foliage_card_albedo.png"
    final_rgba.save(albedo_out, "PNG")

    # Checkerboard preview
    yy, xx = np.indices((size, size))
    checks = ((xx // 32) + (yy // 32)) % 2
    bg = np.repeat(np.where(checks[..., None] == 0, 185, 225).astype(np.uint8), 3, axis=-1)
    comp = Image.alpha_composite(Image.fromarray(bg, mode="RGB").convert("RGBA"), final_rgba).convert("RGB")
    preview_path = PREVIEW_DIR / "foliage_card_preview.png"
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    comp.save(preview_path, "PNG")

    coverage = float(np.mean(col_arr[..., 3] > 120))
    bytes_total = 0
    if export:
        out_dir = OUT_ROOT / "foliage_card"
        c1, c5 = export_webp_pair(final_rgba, out_dir, "color", quality=86)
        n1, n5 = export_webp_pair(final_nrm, out_dir, "normalgl", quality=90, is_normal=True)
        r1, r5 = export_webp_pair(final_rgh, out_dir, "roughness", quality=80)
        bytes_total = c1 + c5 + n1 + n5 + r1 + r5

    return {
        "name": "foliage_card",
        "status": "ok",
        "coverage": round(coverage, 3),
        "preview": str(preview_path),
        "bytes": bytes_total,
    }


def process_generated(name: str, cfg: dict, export: bool = True) -> dict:
    src_path = GEN_DIR / cfg["src"]
    if not src_path.exists():
        return {"name": name, "status": "missing", "src": str(src_path)}

    img = Image.open(src_path).convert("RGB")
    if img.size != (1024, 1024):
        img = img.resize((1024, 1024), Image.Resampling.LANCZOS)

    rgb = np.asarray(img, dtype=np.float32) / 255.0
    h_diff, v_diff = edge_seam_score(rgb)

    preview_path = PREVIEW_DIR / f"{name}_2x2.png"
    make_2x2_preview(img, preview_path)

    normal_img = Image.fromarray(
        derive_normal_gl(
            rgb,
            strength=cfg["normal_strength"],
            height_sigma=cfg["height_sigma"],
            periodic=True,
            invert_height=bool(cfg.get("invert_height", False)),
        ),
        mode="RGB",
    )
    rough_img = Image.fromarray(
        derive_roughness(rgb, rough_min=cfg["rough_min"], rough_max=cfg["rough_max"], periodic=True),
        mode="L",
    )

    bytes_total = 0
    if export:
        out_dir = OUT_ROOT / name
        c1, c5 = export_webp_pair(img, out_dir, "color", quality=cfg["webp_quality"])
        n1, n5 = export_webp_pair(normal_img, out_dir, "normalgl", quality=90, is_normal=True)
        r1, r5 = export_webp_pair(rough_img, out_dir, "roughness", quality=80)
        bytes_total = c1 + c5 + n1 + n5 + r1 + r5

    return {
        "name": name,
        "status": "ok",
        "seam_h": round(h_diff, 4),
        "seam_v": round(v_diff, 4),
        "preview": str(preview_path),
        "bytes": bytes_total,
    }


def process_cc0_ph(name: str, cfg: dict, export: bool = True) -> dict:
    src_dir = CC0_PH_DIR / cfg["slug"]
    col_path = src_dir / "color.jpg"
    nrm_path = src_dir / "normalgl.jpg"
    rgh_path = src_dir / "roughness.jpg"
    if not col_path.exists():
        return {"name": name, "status": "missing", "src": str(col_path)}

    col = Image.open(col_path).convert("RGB")
    nrm = Image.open(nrm_path).convert("RGB")
    rgh = Image.open(rgh_path).convert("L")
    if col.size != (1024, 1024):
        col = col.resize((1024, 1024), Image.Resampling.LANCZOS)
        nrm = nrm.resize((1024, 1024), Image.Resampling.LANCZOS)
        rgh = rgh.resize((1024, 1024), Image.Resampling.LANCZOS)

    rgb = np.asarray(col, dtype=np.float32) / 255.0
    h_diff, v_diff = edge_seam_score(rgb)
    preview_path = PREVIEW_DIR / f"{name}_2x2.png"
    make_2x2_preview(col, preview_path)

    bytes_total = 0
    if export:
        out_dir = OUT_ROOT / name
        c1, c5 = export_webp_pair(col, out_dir, "color", quality=cfg["webp_quality"])
        n1, n5 = export_webp_pair(nrm, out_dir, "normalgl", quality=90, is_normal=True)
        r1, r5 = export_webp_pair(rgh, out_dir, "roughness", quality=80)
        bytes_total = c1 + c5 + n1 + n5 + r1 + r5

    return {
        "name": name,
        "slug": cfg["slug"],
        "status": "ok",
        "seam_h": round(h_diff, 4),
        "seam_v": round(v_diff, 4),
        "preview": str(preview_path),
        "bytes": bytes_total,
    }


def convert_existing_cc0_asphalt(export: bool = True) -> dict:
    """Export 1K and 512 WebP variants for the kept ambientCG Asphalt031 set."""
    src_dir = OUT_ROOT / "asphalt"
    if not (src_dir / "color.jpg").exists():
        return {"name": "asphalt", "status": "missing"}
    bytes_total = 0
    if export:
        for stem, is_norm, q in [("color", False, 82), ("normalgl", True, 90), ("roughness", False, 80)]:
            im = Image.open(src_dir / f"{stem}.jpg")
            if im.size != (1024, 1024):
                im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
            b1, b5 = export_webp_pair(im, src_dir, stem, quality=q, is_normal=is_norm)
            bytes_total += b1 + b5
    return {"name": "asphalt", "status": "ok", "bytes": bytes_total}


def main() -> None:
    parser = argparse.ArgumentParser(description="Build PBR maps, previews, and WebP textures.")
    parser.add_argument("--preview-only", action="store_true", help="Skip WebP export.")
    args = parser.parse_args()
    export = not args.preview_only

    build_hazard_steel_source()

    total_bytes = 0
    for name, cfg in GENERATED_CONFIGS.items():
        res = process_generated(name, cfg, export=export)
        total_bytes += res.get("bytes", 0)
        print(res)

    for name, cfg in CC0_PH_CONFIGS.items():
        res = process_cc0_ph(name, cfg, export=export)
        total_bytes += res.get("bytes", 0)
        print(res)

    fol = build_foliage_cluster_card(export=export)
    total_bytes += fol.get("bytes", 0)
    print(fol)

    asp = convert_existing_cc0_asphalt(export=export)
    total_bytes += asp.get("bytes", 0)
    print(asp)

    if export:
        print(f"TOTAL NEW WEBP ASSETS: {total_bytes} bytes ({total_bytes / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
