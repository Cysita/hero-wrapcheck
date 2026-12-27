/* Browser geometry and the portable layout. No dependencies or server required. */
"use strict";

const Hero = (() => {
  const demo = {
    headline: "Take the long way home.", button: "Plan a trek",
    height: 400, size: 72, width: 62, inset: 3, limit: 520,
    family: "Inter", weight: "850", scale: "fluid", side: "left", ink: "dark",
    posX: 57, posY: 50, x: 57, y: 20, w: 20, h: 60,
  };
  const fonts = {
    Inter: '"Wrapcheck Inter", Arial, sans-serif',
    Arial: 'Arial, sans-serif',
    Georgia: 'Georgia, serif',
    System: 'system-ui, sans-serif',
  };
  const labels = {
    crop: "Subject cropped",
    headline: "Headline overlaps subject",
    button: "Button overlaps subject",
    headlineClip: "Headline clipped",
    buttonClip: "Button clipped",
  };
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const titleSize = s => s.scale === "fixed" ? `${s.size}px` : `min(${s.size}px, 11.5cqw)`;

  // Generate once for the preview, offscreen probes and exported CSS.
  // All interpolated values are numeric or selected from fixed options.
  function css(s, prefix = "") {
    const right = s.side === "right";
    const dark = s.ink === "dark";
    const scope = prefix + ".hw-hero";
    return `${scope} {
  position: relative;
  container-type: inline-size;
  width: 100%;
  height: ${s.height}px;
  overflow: hidden;
  margin: 0;
  padding: 0;
  border: 0;
  background: ${dark ? "#eef2f5" : "#18232a"};
  color: ${dark ? "#080d11" : "#fff"};
  font-family: ${fonts[s.family]};
  font-synthesis: none;
  text-size-adjust: none;
  -webkit-text-size-adjust: none;
}
${scope} .hw-photo {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: ${s.posX}% ${s.posY}%;
}
${scope} .hw-copy {
  position: absolute;
  ${s.side}: ${s.inset}%;
  top: 50%;
  transform: translateY(-50%);
  width: min(${s.width}%, ${s.limit}px);
  display: flex;
  flex-direction: column;
  align-items: ${right ? "flex-end" : "flex-start"};
  gap: 24px;
  text-align: ${s.side};
  overflow-wrap: anywhere;
}
${scope} .hw-title {
  width: 100%;
  margin: 0;
  padding: 0;
  color: inherit;
  font: ${s.weight} ${titleSize(s)}/1 ${fonts[s.family]};
  letter-spacing: -0.055em;
  white-space: pre-line;
}
${scope} .hw-button {
  display: block;
  box-sizing: border-box;
  min-width: min-content;
  max-width: 100%;
  margin: 0;
  padding: 13px 21px;
  border: 0;
  border-radius: 6px;
  background: ${dark ? "#0b1014" : "#fff"};
  color: ${dark ? "#fff" : "#0b1014"};
  font: 700 16px/1.25 ${fonts[s.family]};
  letter-spacing: -0.02em;
  text-align: center;
  text-decoration: none;
  white-space: normal;
}
${scope} .hw-title:empty, ${scope} .hw-button:empty {
  display: none;
}`;
  }

  function setCopy(root, s) {
    root.querySelector(".hw-title").textContent = s.headline.trim();
    root.querySelector(".hw-button").textContent = s.button.trim();
  }

  function markup(s, isDemo) {
    const escape = value => value.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const lines = ['<div class="hw-hero" lang="en">',
      `  <img class="hw-photo" src="${isDemo ? "assets/alpine.webp" : "hero.jpg"}" alt="">`,
      '  <div class="hw-copy">'];
    if (s.headline.trim()) lines.push(`    <h1 class="hw-title">${escape(s.headline)}</h1>`);
    if (s.button.trim()) lines.push(`    <a class="hw-button" href="#">${escape(s.button)}</a>`);
    return [...lines, '  </div>', '</div>'].join("\n");
  }

  // Coordinates are CSS pixels relative to the top-left of the unscaled hero.
  function project(s, image, width) {
    const scale = Math.max(width / image.width, s.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    return {
      x: (width - w) * s.posX / 100 + w * s.x / 100,
      y: (s.height - h) * s.posY / 100 + h * s.y / 100,
      w: w * s.w / 100,
      h: h * s.h / 100,
    };
  }

  // Guard against floating-point noise at mathematically touching edges.
  const eps = 1e-6;
  function intersection(a, b) {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x;
    const h = Math.min(a.y + a.h, b.y + b.h) - y;
    return w > eps && h > eps ? { x, y, w, h } : null;
  }

  function measure(root, s, image, width) {
    const subject = project(s, image, width);
    const frame = { x: 0, y: 0, w: width, h: s.height };
    const origin = root.getBoundingClientRect();
    const local = r => ({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
    const outside = r => r.x < -eps || r.y < -eps || r.x + r.w > width + eps || r.y + r.h > s.height + eps;
    const ranges = el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Array.from(range.getClientRects(), local).filter(r => r.w > 0 && r.h > 0);
    };
    const title = root.querySelector(".hw-title");
    const lines = ranges(title);
    const cta = root.querySelector(".hw-button");
    const button = cta.textContent ? local(cta.getBoundingClientRect()) : null;
    const issues = [], overlaps = [];
    if (outside(subject)) issues.push("crop");
    const visible = intersection(subject, frame);
    const detect = (key, boxes) => {
      if (!visible) return;
      const hits = boxes.map(r => intersection(r, visible)).filter(Boolean);
      if (hits.length) {
        issues.push(key);
        overlaps.push(...hits);
      }
    };
    detect("headline", lines);
    if (button) detect("button", [button]);
    if (lines.some(outside)) issues.push("headlineClip");
    if (button && (outside(button) || ranges(cta).some(outside))) issues.push("buttonClip");
    // A fragment can cover part of a line. Empty lines have no visible fragment.
    // Our unpadded heading uses a single line height, including manual blank rows.
    const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
    const lineCount = Math.round(title.getBoundingClientRect().height / lineHeight);
    return { width, subject, lines, lineCount, button, overlaps, issues };
  }

  // Group by cause, so an interval never attributes a problem to an unaffected width.
  function intervals(rows) {
    const groups = [];
    for (const { width, issues } of rows) {
      if (!issues.length) continue;
      const last = groups.at(-1);
      if (last && last.end + 1 === width && last.issues.join() === issues.join()) {
        last.end = width;
      } else {
        groups.push({ start: width, end: width, issues });
      }
    }
    return groups;
  }

  // Intersect the legal object-position ranges over all widths. At each width,
  // a scaled source interval [u, v] slides left by (scaled - viewport) * position.
  function fitPosition(s, image, rows, axis) {
    const xAxis = axis === "x";
    const start = s[axis], span = xAxis ? s.w : s.h;
    let lower = 0, upper = 100;
    for (const { width } of rows) {
      const scale = Math.max(width / image.width, s.height / image.height);
      const scaled = scale * (xAxis ? image.width : image.height);
      const viewport = xAxis ? width : s.height;
      const excess = scaled - viewport;
      if (excess <= eps) continue;
      lower = Math.max(lower, ((start + span) * scaled - 100 * viewport) / excess);
      upper = Math.min(upper, start * scaled / excess);
    }
    if (Math.ceil(lower - eps) > Math.floor(upper + eps)) return null;
    return clamp(xAxis ? s.posX : s.posY, Math.ceil(lower - eps), Math.floor(upper + eps));
  }

  // A short list of reversible alternatives, never a guarantee of a solution.
  function candidates(s, image, rows) {
    const posX = fitPosition(s, image, rows, "x");
    const posY = fitPosition(s, image, rows, "y");
    if (posX === null || posY === null) return [];
    const base = { ...s, posX, posY };
    const options = [];
    const add = patch => {
      const next = { ...base, ...patch };
      if (Object.keys(next).some(k => s[k] !== next[k])) options.push(next);
    };
    add({});
    const space = side => Math.min(...rows.map(({width}) => {
      const r = project(base, image, width);
      return (side === "left" ? r.x : width - r.x - r.w) * 100 / width;
    }));
    const other = s.side === "left" ? "right" : "left";
    for (const side of [s.side, other]) {
      const width = Math.min(s.width, Math.floor(space(side) - s.inset - 1 + eps));
      if (side !== s.side) add({ side });
      if (width >= 15 && width < s.width) add({ width, side });
    }
    const reduced = Math.max(16, Math.floor(s.size * 0.8));
    if (reduced < s.size) {
      for (const candidate of [{ ...base }, ...options]) add({ ...candidate, size: reduced });
    }
    return options;
  }

  return { demo, labels, clamp, css, setCopy, markup, project, measure, intervals, candidates, titleSize };
})();
