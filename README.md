# Hero Wrapcheck

**The headline fits at 480 px and 1200 px. It covers the hiker at 744 px.**

Find the container widths where a headline or button crosses a subject, a cover crop cuts it off, or the copy runs out of room. Hero Wrapcheck measures your browser’s layout at **every whole CSS pixel** in the range you choose.

**[Try the live demo](https://cysita.github.io/hero-wrapcheck/)** · **[Download the offline ZIP](https://github.com/Cysita/hero-wrapcheck/releases/download/v1.0.0/hero-wrapcheck-v1.0.0-offline.zip)** · [Release notes](https://github.com/Cysita/hero-wrapcheck/releases/tag/v1.0.0) · [简体中文快速上手](#简体中文快速上手) · [Mobile screenshot](docs/mobile.png)

For offline use, extract the ZIP and open `index.html` in your browser. Keep the `assets` folder beside it. No build, server or account required.

![The working inspector at 744 px. Red stripes show where the last letter of “long” crosses the hiker’s protected rectangle.](docs/preview.png)

## Try the one-pixel change

Open the demo, select **688 px** under the ruler, then press **−** once. Watch where the word *long* goes.

| Container | What the browser laid out |
| --- | --- |
| 480–687 px | Three lines. “Take the” fits to the left of the hiker. |
| 688–789 px | Two lines. “Take the long” now reaches into the protected rectangle. |
| 790–1200 px | Still two lines. The subject has moved far enough right to clear the text. |

Choose **Try a fix**. In this example the copy column narrows from 62% to 53%. The words, type size, image and protected area stay the same. At 744 px the title returns to three lines. Across the scan, **102 failing widths drop to zero**. Use **Undo fix** to compare at the same width.

![The repaired 744 px layout. “Take the” and “long way” occupy separate lines, the subject is clear and all 721 checked widths pass.](docs/fixed.png)

These are actual browser captures and measurements from Chromium 145 with the bundled Inter font. Your browser may break a line at a slightly different width. The demo runs the scan on load.

## Check your own hero

1. **Replace** the image or drop a JPG, PNG or WebP into the window. Use a still image up to 12 MiB and 36 megapixels. Draw a rectangle on the full image around what must stay visible. The initial box on a replacement image is a starting point.
2. **Set the copy and layout.** Add a headline and an optional button. Clear both for a crop-only check. Set the hero height, type size, copy width and inset. **More settings** includes the typeface, weight, text side, width limit, image position and exact subject coordinates.
3. **Edit the scan range** with the pencil next to the widths. Scrub the ruler, select a striped interval or enter a width and press Enter. The preview scales the finished layout to fit the workspace. Toggle **Guides** to see the image without annotations.
4. **Adjust and recheck.** Valid edits trigger a fresh scan. **Try a fix** considers a common image position, a narrower column, switching sides and a smaller headline. It applies a candidate only after every width passes. If none works, try changing the height, crop or wording yourself.

The slider accepts arrow keys for 1 px steps and Home/End for the endpoints. Focus the subject box on the source image and use arrows to move it or Shift + arrows to resize. You can drag or resize either box.

## Take the result with you

Open **Export** to copy or download the current settings as code or evidence.

| Format | What to do with it |
| --- | --- |
| **CSS** | Use with the HTML fragment. The export uses the same layout rules as the measuring elements. When using Inter, keep the font and its [license](assets/Inter-OFL.txt) in `assets/` beside the stylesheet or update the font URL. |
| **HTML** | Place the fragment inside your target container. Replace `hero.jpg` for your own image, set appropriate alt text and change the button destination from `#`. The demo uses `assets/alpine.webp`. |
| **Report JSON** | Attach to a design review. It includes the copy, settings, image dimensions, inclusive failure ranges by cause, and measured rectangles at the selected width, scan endpoints, failure edges and their immediate neighbors within the scan. |

For the bundled example, the entire repair fits in one CSS override on top of the original export.

```css
.hw-hero .hw-copy {
  width: min(53%, 520px);
}
```

## What a pass means

- **Scope.** One fixed-height hero, one source image using `object-fit: cover`, one protected rectangle, a vertically centered copy column and one optional button. Choose an inclusive range within 240–2560 CSS px. Width refers to the hero container. Fractional widths and sizes outside that range are untested.
- **Text.** The browser wraps the actual copy in unscaled DOM elements. The inspector checks individual `Range.getClientRects()` fragments and the button’s border box. It also checks for copy clipped by the frame. Rectangles include space around the glyphs. Touching edges pass. The line count includes blank lines inside the trimmed headline. These rows move the surrounding text but have no collision rectangle of their own.
- **Style.** Fluid headlines use `min(type size, 11.5cqw)`, where `1cqw` is 1% of the container width. Fixed mode uses the entered size. The line height is 1, tracking is −0.055 em and the button uses 16 px type. Inspect the exported CSS for all layout details.
- **Image.** The image scale is the larger of the horizontal and vertical fit ratios. Each position percentage multiplies the space left over on that axis after scaling. Any part of the subject outside the frame counts as a crop. Stripes over the photo mark overlaps or clipped edges.
- **Limits.** This tool measures the layout it generates. It does not import your site, infer subjects, follow motion, assess contrast or predict every browser’s font metrics. Inter covers Latin here. Other scripts use available fallback fonts. Check the integrated page, especially after changing fonts, global styles or breakpoints.

**Privacy.** The live demo loads its files from GitHub Pages. The offline ZIP runs without a network connection. Your photos and edits stay in the browser. The app uses no analytics or persistent storage. Reloading or resetting discards your work. HTML and JSON include your entered text. Neither includes your uploaded photo, its filename or its local path. Review the text before sharing exports.

## Reproduce the checks

Use a current browser with CSS container units. To run the automated checks with Python 3.10+ in a development environment, install Playwright and its Chromium build once.

```sh
python -m pip install playwright==1.58.0
python -m playwright install chromium
python -X utf8 tests/check.py
```

[The test](tests/check.py) opens the real file offline, downloads all three formats and renders the exported HTML and CSS in a separate document. It independently compares all 721 demo widths before and after repair. It also counts pixels in screenshots of a known crop, checks a single-width failure, and exercises invalid input, keyboard controls and mobile layouts.

## 简体中文快速上手

直接[在线试用](https://cysita.github.io/hero-wrapcheck/)，或[下载离线包](https://github.com/Cysita/hero-wrapcheck/releases/download/v1.0.0/hero-wrapcheck-v1.0.0-offline.zip)，完整解压后双击 `index.html`。示例中，480 和 1200 px 都正常。点标尺下的 **688 px**，再点一次减号，观察标题从两行变回三行。点 **Try a fix** 会试算修复方案，通过整个扫描范围后才会应用，点 **Undo fix** 可撤销。

点 **Replace** 换图，在左侧原图框选需要保护的主体，填写标题和按钮文案。点击红色区间查看遮挡，点铅笔调整扫描范围。手机上从 **Edit image & copy** 进入编辑区。**Export** 可导出 CSS、HTML 片段和 JSON 证据。图片留在本机，HTML 和 JSON 会包含输入的文案。

## License and assets

[MIT](LICENSE) © 2026 Cysita.

- [`assets/alpine.webp`](assets/alpine.webp) is a synthetic alpine scene generated for this project with OpenAI’s built-in ImageGen tool, then encoded as WebP. It serves as the default sample and appears in the browser screenshots. The hiker and location are fictional.
- [`assets/inter-latin-wght-normal.woff2`](assets/inter-latin-wght-normal.woff2) is the unmodified Latin variable font from [Fontsource](https://fontsource.org/fonts/inter) (`@fontsource-variable/inter` 6.0.0). It remains under the [SIL Open Font License 1.1](assets/Inter-OFL.txt). Keep that notice with redistributions of the font.
