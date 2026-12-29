#!/usr/bin/env python3
"""
Generates all official Colibrí Finanzas & Colibrí icons from the canonical
engraved hummingbird master (`public/brand/colibri-logo-master.png`).

Why Python + Pillow:
- Auto-crops to the real `alpha > 20` bounding box (eliminating stray ghost pixels).
- Produces a dedicated dark-surface etching (`colibri-mark-dark.png`) via luminance
  extraction (`alpha = orig_alpha * (1 - luma)`) in pure `#F3F3F2` ink, avoiding
  the X-ray negative artifacts caused by naive `invert()` on opaque white fills.
- Generates crisp Notion-style `#FFFFFF` square app tiles and Android maskable
  icons with calibrated safe zones and Lanczos downsampling + mild ink sharpening.
"""

from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
MASTER_PATH = ROOT / "public" / "brand" / "colibri-logo-master.png"
ICONS_DIR = ROOT / "public" / "icons"

DARK_INK_RGB = (243, 243, 242)  # #F3F3F2 (Notion Grafito ink)
LIGHT_TILE_BG = (255, 255, 255, 255)


def crop_real_bird(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda p: 255 if p > 20 else 0)
    bbox = mask.getbbox()
    if not bbox:
        raise RuntimeError("Master logo appears completely transparent")
    cropped = rgba.crop(bbox)
    # Clean residual ultra-faint edge noise below alpha 8
    r, g, b, a = cropped.split()
    a = a.point(lambda p: 0 if p < 8 else p)
    return Image.merge("RGBA", (r, g, b, a))


def make_square_transparent(bird: Image.Image, size: int, fill_ratio: float = 0.90) -> Image.Image:
    target = int(round(size * fill_ratio))
    w, h = bird.size
    scale = min(target / w, target / h)
    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    resized = bird.resize((nw, nh), Image.Resampling.LANCZOS)
    if size <= 192:
        # Preserve stippled engraving crispness at small UI sizes
        resized = resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=120, threshold=2))
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - nw) // 2
    oy = (size - nh) // 2
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def extract_white_etching(rgba_mark: Image.Image) -> Image.Image:
    """
    Converts black-ink-on-white-body engraving into luminous white-ink etching on
    transparent background so dark charcoal surfaces show crisp stippled strokes
    without turning the white chest into a solid dark negative block.
    """
    w, h = rgba_mark.size
    src = rgba_mark.convert("RGBA")
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    src_pixels = src.get_flattened_data()
    out_pixels = []
    for r, g, b, a in src_pixels:
        if a == 0:
            out_pixels.append((0, 0, 0, 0))
            continue
        luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        # Ink density = darkness; apply gentle gamma curve to keep fine stippling visible
        ink = max(0.0, min(1.0, 1.0 - luma))
        ink_boosted = ink ** 0.72
        # Add a very subtle body silhouette presence (0.07) so the chest remains readable
        final_alpha = int(round((a / 255.0) * min(1.0, ink_boosted * 0.96 + 0.06) * 255))
        out_pixels.append((DARK_INK_RGB[0], DARK_INK_RGB[1], DARK_INK_RGB[2], final_alpha))

    out.putdata(out_pixels)
    return out


def make_white_tile(bird: Image.Image, size: int, fill_ratio: float = 0.82, opaque_rgb: bool = False) -> Image.Image:
    mark = make_square_transparent(bird, size, fill_ratio=fill_ratio)
    tile = Image.new("RGBA", (size, size), LIGHT_TILE_BG)
    tile.alpha_composite(mark)
    if size <= 192:
        tile = ImageEnhance.Contrast(tile).enhance(1.08)
    return tile.convert("RGB") if opaque_rgb else tile


def make_voice_shortcut_tile(bird: Image.Image, size: int) -> Image.Image:
    """Monochrome voice-shortcut tile: hummingbird centered with minimal mic dot badge."""
    tile = make_white_tile(bird, size, fill_ratio=0.76, opaque_rgb=False)
    draw = ImageDraw.Draw(tile)
    badge_r = max(10, int(size * 0.16))
    cx = size - badge_r - max(6, int(size * 0.08))
    cy = size - badge_r - max(6, int(size * 0.08))
    # Crisp white halo + solid black circular badge
    halo = max(2, int(size * 0.025))
    draw.ellipse((cx - badge_r - halo, cy - badge_r - halo, cx + badge_r + halo, cy + badge_r + halo), fill=(255, 255, 255, 255))
    draw.ellipse((cx - badge_r, cy - badge_r, cx + badge_r, cy + badge_r), fill=(25, 25, 25, 255))
    # Minimal geometric white mic capsule inside badge
    mw = max(2, int(badge_r * 0.24))
    mh_top = max(5, int(badge_r * 0.56))
    mh_bot = max(2, int(badge_r * 0.16))
    draw.rounded_rectangle((cx - mw, cy - mh_top, cx + mw, cy + mh_bot), radius=mw, fill=(255, 255, 255, 255))
    sw = max(2, int(size * 0.022))
    arc_r = max(4, int(badge_r * 0.44))
    draw.arc((cx - arc_r, cy - int(badge_r * 0.28), cx + arc_r, cy + int(badge_r * 0.44)), start=0, end=180, fill=(255, 255, 255, 255), width=sw)
    draw.line((cx, cy + int(badge_r * 0.44), cx, cy + int(badge_r * 0.68)), fill=(255, 255, 255, 255), width=sw)
    draw.line((cx - int(mw * 1.1), cy + int(badge_r * 0.68), cx + int(mw * 1.1), cy + int(badge_r * 0.68)), fill=(255, 255, 255, 255), width=sw)
    return tile


def main() -> None:
    if not MASTER_PATH.exists():
        raise FileNotFoundError(f"Missing master logo: {MASTER_PATH}")
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    master = Image.open(MASTER_PATH)
    bird = crop_real_bird(master)

    # 1. Transparent editorial marks (light & dark themes)
    mark_light = make_square_transparent(bird, 512, fill_ratio=0.92)
    mark_light.save(ICONS_DIR / "colibri-mark-light.png", optimize=True)

    mark_dark = extract_white_etching(mark_light)
    mark_dark.save(ICONS_DIR / "colibri-mark-dark.png", optimize=True)

    # 2. Transparent mascot for AI assistant orb (light + dark)
    mascot_light = make_square_transparent(bird, 256, fill_ratio=0.90)
    mascot_light.save(ICONS_DIR / "colibri-mascot.png", optimize=True)
    mascot_dark = extract_white_etching(mascot_light)
    mascot_dark.save(ICONS_DIR / "colibri-mascot-dark.png", optimize=True)

    # 3. Notion-style crisp white app tiles (favicon / PWA / Apple Touch / Maskable)
    make_white_tile(bird, 96, fill_ratio=0.84).save(ICONS_DIR / "colibri-96.png", optimize=True)
    make_white_tile(bird, 192, fill_ratio=0.82).save(ICONS_DIR / "colibri-192.png", optimize=True)
    make_white_tile(bird, 512, fill_ratio=0.80).save(ICONS_DIR / "colibri-512.png", optimize=True)
    make_white_tile(bird, 180, fill_ratio=0.80, opaque_rgb=True).save(
        ICONS_DIR / "colibri-apple-touch-180.png", optimize=True
    )
    # Android maskable safe zone (~64-68% inner circle)
    make_white_tile(bird, 512, fill_ratio=0.64, opaque_rgb=True).save(
        ICONS_DIR / "colibri-maskable-512.png", optimize=True
    )

    # 4. Monochrome voice shortcut tiles
    make_voice_shortcut_tile(bird, 96).save(ICONS_DIR / "colibri-voice-96.png", optimize=True)
    make_voice_shortcut_tile(bird, 192).save(ICONS_DIR / "colibri-voice-192.png", optimize=True)

    print("Generated official Colibri monochrome icon set in", ICONS_DIR)


if __name__ == "__main__":
    main()
