"""Edit tim.js, then run python ekspor.py. Install qrcode[pil] when adding a public URL."""
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1080, "height": 1350})
    page.goto((root / "Poster.html").as_uri())
    data = page.evaluate("poster")
    url = data["preview"]
    if url:
        import qrcode
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.path != "/preview":
            raise ValueError("URL harus berupa https://domain/preview")
        qrcode.make(url).save(root / "preview.png")
        page.reload()
    page.evaluate("document.fonts.ready")
    missing = page.evaluate("[...document.images].filter(i=>!i.hidden && !i.naturalWidth).map(i=>i.src)")
    if missing:
        raise ValueError(f"Gambar belum tersedia: {missing}")
    overflow = page.evaluate("""[...document.querySelectorAll('body,header,main,section,footer,.title')]
        .filter(e=>e.scrollHeight>e.clientHeight||e.scrollWidth>e.clientWidth).map(e=>e.tagName)""")
    if overflow:
        raise ValueError(f"Teks terlalu panjang: {overflow}")
    name = "StokPilot-Draf"
    if not page.evaluate("draft"):
        leader = re.sub(r"[^\w-]", "", data["ketua"])
        name = f"SoftDev_TigaPilot_{leader}_Poster"
    output = root / (name + ".png")
    page.screenshot(path=output)
    browser.close()
    if output.stat().st_size > 5_000_000:
        raise ValueError("Berkas melebihi 5 MB")
    print(output.name, output.stat().st_size)
