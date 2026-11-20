# App icon (favicon + PWA + Android launcher)

Use **your current icon** (e.g. with "TW" or your logo) **without the square background**:

1. Save your icon as **`web/app_icon_source.png`** (square image; the script removes the background).

2. Run **from the project root** (no Python needed—uses Dart):
   ```bash
   dart run tool/remove_icon_background.dart
   ```
   Or with Python (if you have Pillow): `cd web && python remove_background_and_resize_icons.py`

3. The script will:
   - Remove the square background (corner/edge color → transparent)
   - Create **favicon.png**, **icons/Icon-192.png**, **icons/Icon-512.png** (browser + PWA)
   - Create **Android** launcher icons in `../android/.../res/mipmap-*/ic_launcher.png`

4. Rebuild and deploy so the new icon is used everywhere.

If you run the script **without** `app_icon_source.png`, it creates a placeholder icon so the project still builds. Replace with your icon and run again.

**Before the first Android build** you must run the script at least once (with or without your icon) so that `mipmap-*/ic_launcher.png` exist.

If the background is not fully removed, edit `BACKGROUND_TOLERANCE` in the script (e.g. 50 or 60).
