"""Render an icon SVG to the PNG app icons (Chromium via Playwright, then Lanczos downscale).

Usage: python scripts/render_icons.py [svg] [out_dir]   (defaults: scripts/icon.svg, site/)
Same style as the owner's other apps: full-bleed square, the OS rounds the corners.
"""
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent.parent
svg_path = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "scripts/icon.svg"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "site"
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1024, "height": 1024})
    pg.set_content(f'<html><body style="margin:0">{svg_path.read_text()}</body></html>')
    full = Image.open(io.BytesIO(pg.locator("svg").screenshot())).convert("RGB")
    b.close()
for name, size in (("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512),
                   ("icon-maskable-512.png", 512), ("favicon-32.png", 32)):
    full.resize((size, size), Image.LANCZOS).save(out / name)
print("icons written to", out)
