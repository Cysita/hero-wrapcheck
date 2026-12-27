"""Black-box browser checks. Run with Python and Playwright from the repository root."""
from base64 import b64decode, b64encode
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def ready(page):
    page.locator('#scan[aria-busy="false"]').wait_for()
    assert page.locator("#export").is_enabled()


def artifact(page, kind):
    page.click("#export")
    page.click(f'[data-format="{kind}"]')
    shown = page.input_value("#output")
    with page.expect_download() as pending:
        page.click("#download")
    download = pending.value
    assert download.suggested_filename == f"hero-wrapcheck.{kind}"
    text = download.path().read_text(encoding="utf8")
    assert text == shown
    page.keyboard.press("Escape")
    return json.loads(text) if kind == "json" else text


def inspect(page, width):
    page.fill("#current", str(width))
    page.press("#current", "Enter")
    assert int(page.input_value("#slider")) == width
    return page.inner_text("#status")


def set_range(page, start, end):
    page.click("#rangeButton")
    page.fill("#min", str(start))
    page.fill("#max", str(end))
    page.click("#rangeForm .primary")
    ready(page)


def render(page, proof, folder, image=None):
    # A plain new document has no inspector CSS, JavaScript or measurement probes.
    css, html = artifact(page, "css"), artifact(page, "html")
    if image:
        (folder / "photo.png").write_bytes(image)
        html = html.replace("hero.jpg", f"{folder.name}/photo.png")
    document = folder / "example.html"
    document.write_text(
        '<!doctype html><meta charset="utf-8"><base href="../">'
        f"<style>body {{ margin:0 }} {css}</style>{html}", encoding="utf8"
    )
    proof.goto(document.as_uri())
    proof.evaluate("async () => { await document.fonts.ready }")
    assert proof.locator(".hw-photo").evaluate("im => im.naturalWidth > 0")


def check_demo(page, proof, folder):
    report = artifact(page, "json")
    assert report["interLoaded"] and report["source"] == {"width": 1774, "height": 887}
    group, = report["failures"]
    lo, hi = group["start"], group["end"]
    assert 480 < lo < 744 < hi < 1200 and group["issues"] == ["headline"]
    assert report["scan"] == dict(min=480, max=1200, checked=721, step=1, failed=hi-lo+1)
    samples = {r["width"]: r for r in report["measurements"]}
    assert samples[lo-1]["lineCount"] == 3 and samples[lo]["lineCount"] == 2
    assert samples[hi]["overlaps"] and not samples[hi+1]["overlaps"]
    assert samples[744]["button"]["h"] == 46
    page.locator("#scanNote button").last.click()
    assert int(page.input_value("#current")) == lo
    for width in (480, lo-1, lo, 744, hi, hi+1, 1200):
        status = inspect(page, width)
        assert ("Headline overlaps" in status) == (lo <= width <= hi), (width, status)
        assert page.locator("#annotations .overlap").count() == int(lo <= width <= hi)
    page.click("#issues button")
    assert lo <= int(page.input_value("#current")) <= hi
    page.press("#slider", "End")
    assert page.input_value("#current") == "1200"
    page.press("#slider", "Home")
    assert page.input_value("#current") == "480"
    inspect(page, 744)

    for repaired in (False, True):
        if repaired:
            page.click("#fix")
            ready(page)
            after = artifact(page, "json")
            assert not after["failures"] and after["scan"]["checked"] == 721
            assert after["settings"]["width"] == 53
            assert after["selectedWidth"] == 744
        render(page, proof, folder)
        # Independent demo geometry. The left edge is anchored at 57%. The
        # protected rectangle covers 20% x 60% of the 2:1 image, centered on y.
        measured = proof.evaluate("""() => {
          const hero = document.querySelector('.hw-hero');
          const text = document.createRange();
          text.selectNodeContents(document.querySelector('.hw-title'));
          const button = document.querySelector('.hw-button');
          const photo = getComputedStyle(document.querySelector('img'));
          if (photo.objectFit !== 'cover' || photo.objectPosition !== '57% 50%')
            throw new Error('Wrong image styling');
          const bad = [];
          for (let w = 480; w <= 1200; w++) {
            hero.style.width = w + 'px';
            const rects = [...text.getClientRects(), button.getBoundingClientRect()];
            const left = w * .57, right = left + .2 * Math.max(800, w);
            const half = .3 * Math.max(400, w / 2);
            for (const r of rects) {
              if (r.left < 0 || r.right > w || r.top < 0 || r.bottom > 400)
                throw new Error('Unexpected clipping at ' + w);
              if (r.right > left && r.left < right && r.bottom > 200-half && r.top < 200+half) {
                bad.push(w); break;
              }
            }
          }
          return bad;
        }""")
        assert measured == ([] if repaired else list(range(lo, hi+1)))
    page.click("#fix")
    ready(page)
    assert page.input_value('[name="width"]') == "62"
    print(f"PASS  Export replay at all 721 widths before ({lo}–{hi}) and after repair")

    set_range(page, lo-1, lo)
    assert page.inner_text(".range") == f"{lo} px"
    page.click(".issue")
    page.click("#narrow")
    assert "No overlap" in page.inner_text("#status")
    page.click("#widen")
    assert "overlaps" in page.inner_text("#status")
    page.click("#rangeButton")
    page.fill("#min", str(lo+1))
    page.click("#rangeForm .primary")
    assert page.locator("#rangeDialog").is_visible()
    page.keyboard.press("Escape")
    print("PASS  Keyboard, neighboring widths, one-pixel interval and invalid range")

    page.fill("#headline", "First\n\n\nLast")
    ready(page)
    for sample in artifact(page, "json")["measurements"]:
        assert sample["lineCount"] == 4 and len(sample["lines"]) == 2
    print("PASS  Blank lines add height without creating collision rectangles")


def check_image(page, proof, folder):
    set_range(page, 300, 480)
    before = page.get_attribute("#sourceImage", "src")
    page.set_input_files("#upload", {"name": "broken.png", "mimeType": "image/png",
                                    "buffer": b"\x89PNG\r\n\x1a\nbroken"})
    page.locator("#fileMessage.error").wait_for()
    assert page.get_attribute("#sourceImage", "src") == before
    encoded = page.evaluate("""() => {
      const c = document.createElement('canvas');
      c.width = 800; c.height = 400;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 800, 400);
      ctx.fillStyle = 'red'; ctx.fillRect(400, 100, 200, 200);
      return c.toDataURL().split(',')[1];
    }""")
    image = b64decode(encoded)
    with page.expect_file_chooser() as chooser:
        page.click("#replace")
    chooser.value.set_files({"name": "private-name.png", "mimeType": "image/png", "buffer": image})
    page.locator("#fileMessage").filter(has_text="800").wait_for()
    page.fill("#headline", "")
    page.fill("#button", "")
    page.click("#more summary")
    page.fill('input[name="w"]', "25")
    page.fill('input[name="x"]', "50")
    ready(page)
    report = artifact(page, "json")
    assert "private-name" not in json.dumps(report) and "blob:" not in json.dumps(report)
    assert report["failures"] == [dict(start=300, end=399, issues=["crop"])]
    assert "cropped" in inspect(page, 399)
    assert "No overlap" in inspect(page, 400)
    render(page, proof, folder, image)
    # Count red pixels in the actual browser screenshot, without an image library.
    for width, expected in [(398, 199), (400, 200), (402, 200)]:
        hero = proof.locator(".hw-hero")
        hero.evaluate("(h, w) => { h.style.width = w+'px' }", width)
        png = b64encode(hero.screenshot()).decode()
        count = proof.evaluate("""async data => {
          const im = new Image(); im.src = 'data:image/png;base64,' + data; await im.decode();
          const canvas = document.createElement('canvas');
          canvas.width = im.width; canvas.height = 1;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(im, 0, -200);
          return ctx.getImageData(0,0,im.width,1).data.filter((v,i) => i%4===1 && v<100).length;
        }""", png)
        assert count == expected, (width, count)
    page.click("#fix")
    ready(page)
    assert page.input_value("[name=posX]") == "60" and page.locator(".passed").count()
    page.click("#fix")
    page.fill("[name=x]", "90")
    assert page.locator("#export").is_disabled() and page.locator("#settingsError").is_visible()
    page.fill("[name=x]", "50")
    ready(page)
    page.fill("#button", "Join the walk")
    page.fill("[name=inset]", "45")
    ready(page)
    assert "Button overlaps" in inspect(page, 400)
    page.fill("[name=height]", "120")
    page.fill("#headline", "<img src=x> & 雪山" + "a"*150)
    ready(page)
    assert "Headline clipped" in page.inner_text("#issues")
    assert "&lt;img src=x&gt; &amp;" in artifact(page, "html")
    assert not page.locator("#preview .hw-title img").count()
    page.click("#fix")
    ready(page)
    assert "No tested fix" in page.inner_text("#fixNote")
    print("PASS  Upload, real crop pixels, position fix, button, overflow and escaped markup")


def check_mobile(page):
    page.set_viewport_size({"width": 390, "height": 844})
    page.tap("#guides")
    assert not page.locator("#annotations .box").count()
    page.tap("#guides")
    page.tap("#fix")
    ready(page)
    assert "No failing widths" in page.inner_text("#issues")
    page.tap("#fix")
    page.tap("#workspace .jump")
    page.fill("#headline", "Walk with me")
    ready(page)
    assert page.inner_text("#preview .hw-title") == "Walk with me"
    page.press("#selection", "ArrowLeft")
    ready(page)
    assert page.input_value("[name=x]") == "56"
    page.locator("#thumbnail").scroll_into_view_if_needed()
    box = page.locator("#thumbnail").bounding_box()
    page.mouse.move(box["x"] + 20, box["y"] + 20)
    page.mouse.down()
    page.mouse.move(box["x"] + 100, box["y"] + 130, steps=4)
    page.mouse.up()
    ready(page)
    assert 21 < float(page.input_value("[name=w]")) < 24
    page.tap("#editor .jump")
    page.tap("#reset")
    page.locator(".issue").filter(has_text="Headline overlap").wait_for()
    ready(page)
    assert page.input_value("#headline") == "Take the long way home."
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.tap("#export")
    assert page.locator("#exportDialog").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.tap("#exportDialog .close")
    print("PASS  Touch controls, edit, redraw, reset and narrow layout")


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as tmp:
        browser = pw.chromium.launch()
        errors = []
        print("Chromium", browser.version)
        desktop = browser.new_page(viewport={"width": 1366, "height": 768}, offline=True)
        proof = browser.new_page(offline=True)
        mobile = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True,
                                  is_mobile=True, offline=True)
        for tab in (desktop, proof, mobile):
            tab.set_default_timeout(8000)
            tab.on("pageerror", lambda exc: errors.append(str(exc)))
            tab.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
            tab.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        desktop.goto((ROOT / "index.html").as_uri())
        ready(desktop)
        assert "Hero Wrapcheck" in desktop.title()
        fix_box = desktop.locator("#fix").bounding_box()
        assert fix_box["y"] + fix_box["height"] <= 768
        check_demo(desktop, proof, Path(tmp))
        check_image(desktop, proof, Path(tmp))
        mobile.goto((ROOT / "index.html").as_uri())
        ready(mobile)
        check_mobile(mobile)
        browser.close()
        assert not errors, errors
        print("PASS  No app warnings, runtime errors or external requests")
