"""Render scripts/icon.svg to the PNG icons in site/ (WebKit via Playwright, then Lanczos downscale)."""
import io
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent.parent
svg = (root / "scripts/icon.svg").read_text()
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1024, "height": 1024})
    pg.set_content(f'<html><body style="margin:0">{svg}</body></html>')
    full = Image.open(io.BytesIO(pg.locator("svg").screenshot())).convert("RGB")
    b.close()


def rounded(img, size):
    im = img.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * .2237), fill=255)
    im.putalpha(mask.resize((size, size), Image.LANCZOS))
    return im


site = root / "site"
full.resize((180, 180), Image.LANCZOS).save(site / "apple-touch-icon.png")  # full bleed, no alpha
full.resize((512, 512), Image.LANCZOS).save(site / "icon-maskable-512.png")
rounded(full, 192).save(site / "icon-192.png")
rounded(full, 512).save(site / "icon-512.png")
rounded(full, 32).save(site / "favicon-32.png")
print("icons written")
