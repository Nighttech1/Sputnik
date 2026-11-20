"""Generate app_icon_source.png: orbit circle + satellite, transparent background, no square."""
import sys
try:
    from PIL import Image, ImageDraw
except ImportError:
    print("Install: python -m pip install Pillow")
    sys.exit(1)
import os

size = 512
cx, cy = size // 2, size // 2
orbit_radius = int(size * 0.34)
satellite_radius = int(size * 0.06)
satellite_x = cx + orbit_radius
satellite_y = cy
cyan = (0x22, 0xd3, 0xee, 255)

img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)
# Orbit circle (stroke only)
draw.ellipse([cx - orbit_radius, cy - orbit_radius, cx + orbit_radius, cy + orbit_radius], outline=cyan, width=4)
# Satellite dot
draw.ellipse(
    [satellite_x - satellite_radius, satellite_y - satellite_radius, satellite_x + satellite_radius, satellite_y + satellite_radius],
    fill=cyan,
)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app_icon_source.png")
img.save(out)
print("Written", out)
