"""
Remove square background from the current app icon and generate PWA + launcher icons.

Usage:
  1. Put your current icon (with square background) as:  app_icon_source.png
  2. Run:  python remove_background_and_resize_icons.py

Output:
  - favicon.png (32x32)
  - icons/Icon-192.png, icons/Icon-512.png (PWA)
  - Android: mipmap-*/ic_launcher.png (mdpi 48, hdpi 72, xhdpi 96, xxhdpi 144, xxxhdpi 192)

Background removal: makes pixels matching the corner color (or white/light gray) transparent.
"""
import sys
import os

try:
    from PIL import Image
except ImportError:
    print("Install: pip install Pillow")
    sys.exit(1)

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, "app_icon_source.png")
ANDROID_RES = os.path.join(BASE, "..", "android", "app", "src", "main", "res")

# Tolerancia: pixeles con color cercano al fondo se hacen transparentes
BACKGROUND_TOLERANCE = 40  # 0-255, aumentar si queda halo del cuadrado


def _sample_corner_colors(img, size=10):
    w, h = img.size
    corners = []
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        for dx in range(min(size, w)):
            for dy in range(min(size, h)):
                px = min(x + dx, w - 1) if x == 0 else max(x - dx, 0)
                py = min(y + dy, h - 1) if y == 0 else max(y - dy, 0)
                corners.append(img.getpixel((px, py)))
    return corners


def remove_background(img):
    """Hace transparente el fondo tipo cuadrado (color de las esquinas)."""
    img = img.convert("RGBA")
    data = img.getdata()
    w, h = img.size
    corner_samples = _sample_corner_colors(img)
    # Color de referencia: mediana de las esquinas (suele ser el fondo)
    by_r = sorted(corner_samples, key=lambda p: p[0])
    by_g = sorted(corner_samples, key=lambda p: p[1])
    by_b = sorted(corner_samples, key=lambda p: p[2])
    n = len(corner_samples)
    ref = (by_r[n // 2][0], by_g[n // 2][1], by_b[n // 2][2], 255)
    new_data = []
    for i, pixel in enumerate(data):
        if len(pixel) == 3:
            r, g, b = pixel
            a = 255
        else:
            r, g, b, a = pixel
        dr = abs(r - ref[0])
        dg = abs(g - ref[1])
        db = abs(b - ref[2])
        if dr <= BACKGROUND_TOLERANCE and dg <= BACKGROUND_TOLERANCE and db <= BACKGROUND_TOLERANCE:
            new_data.append((r, g, b, 0))
        else:
            new_data.append((r, g, b, a))
    img.putdata(new_data)
    return img


def make_placeholder():
    """Minimal placeholder so web/Android build have an icon until user adds app_icon_source.png."""
    from PIL import ImageDraw
    size = 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = size // 2, size // 2
    d.ellipse([cx - 180, cy - 180, cx + 180, cy + 180], outline=(0x22, 0xd3, 0xee, 255), width=20)
    d.ellipse([cx + 140 - 25, cy - 25, cx + 140 + 25, cy + 25], fill=(0x22, 0xd3, 0xee, 255))
    return img


def main():
    if not os.path.isfile(SRC):
        print("Missing app_icon_source.png - using placeholder. Replace with your icon and run again.")
        img = make_placeholder()
    else:
        img = Image.open(SRC).convert("RGBA")
        img = remove_background(img)

    # Web: favicon + PWA
    web_sizes = [(32, "favicon.png"), (192, "icons/Icon-192.png"), (512, "icons/Icon-512.png")]
    for size, name in web_sizes:
        out = os.path.join(BASE, name)
        os.makedirs(os.path.dirname(out) or BASE, exist_ok=True)
        img.resize((size, size), Image.Resampling.LANCZOS).save(out)
        print("Written", out)

    # Android mipmap (all API levels use these when no mipmap-anydpi-v26)
    android_sizes = [
        (48, "mipmap-mdpi"),
        (72, "mipmap-hdpi"),
        (96, "mipmap-xhdpi"),
        (144, "mipmap-xxhdpi"),
        (192, "mipmap-xxxhdpi"),
    ]
    for size, folder in android_sizes:
        out_dir = os.path.join(ANDROID_RES, folder)
        os.makedirs(out_dir, exist_ok=True)
        out = os.path.join(out_dir, "ic_launcher.png")
        img.resize((size, size), Image.Resampling.LANCZOS).save(out)
        print("Written", out)

    print("Done. Rebuild the app and deploy so the new icon is used (browser + PWA + launcher).")


if __name__ == "__main__":
    main()
