"""Resize app icon to favicon and PWA icon sizes. Run: python resize_icons.py"""
import sys
try:
    from PIL import Image
except ImportError:
    print("Install: python -m pip install Pillow")
    sys.exit(1)
import os
base = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(base, "app_icon_source.png")
if not os.path.isfile(src):
    print("Missing app_icon_source.png")
    sys.exit(1)
img = Image.open(src).convert("RGBA")
for size, name in [(32, "favicon.png"), (192, "icons/Icon-192.png"), (512, "icons/Icon-512.png")]:
    out = os.path.join(base, name)
    os.makedirs(os.path.dirname(out) if os.path.dirname(out) else base, exist_ok=True)
    img.resize((size, size), Image.Resampling.LANCZOS).save(out)
    print("Written", out)
print("Done.")
