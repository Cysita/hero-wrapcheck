"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const form = $("settings");
  const fields = form.elements;
  const preview = $("preview");
  const sourceImage = $("sourceImage");
  const slider = $("slider");
  const current = $("current");
  const { clamp } = Hero;
  const demoURL = sourceImage.src;
  const boxKeys = ["x", "y", "w", "h"];
  let settings = { ...Hero.demo };
  let min = 480, max = 1200, width = 744;
  let image, rows, undo, timer, drag;
  let generation = 0, fileGeneration = 0;
  let valid = false, fixing = false, loading = true, fontReady = false;

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", `#${name}Icon`);
    svg.append(use);
    return svg;
  }

  function rect(node, r, unit) {
    Object.assign(node.style, {
      left: r.x + unit, top: r.y + unit, width: r.w + unit, height: r.h + unit,
    });
  }

  function fitTextarea() {
    $("headline").style.height = "auto";
    $("headline").style.height = ($("headline").scrollHeight + 2) + "px";
  }

  function writeFields(s, keys = Object.keys(Hero.demo)) {
    for (const key of keys) fields.namedItem(key).value = s[key];
    if (keys.includes("headline")) fitTextarea();
  }

  function readFields() {
    const result = {};
    let error = "";
    for (const key of Object.keys(Hero.demo)) {
      const input = fields.namedItem(key);
      input.removeAttribute("aria-invalid");
      if (input.type === "number") {
        if (!input.validity.valid && !error) {
          input.setAttribute("aria-invalid", "true");
          const label = input.closest("label").firstChild.textContent;
          error = `${label} needs a value from ${input.min} to ${input.max} (step ${input.step || 1}).`;
        }
        result[key] = input.valueAsNumber;
      } else result[key] = input.value;
    }
    if (!error && (result.x + result.w > 100 + 1e-6 || result.y + result.h > 100 + 1e-6)) {
      error = "Keep the subject inside the image. Left + width and top + height must each be at most 100%.";
    }
    $("settingsError").textContent = error;
    return error ? null : result;
  }

  function drawSelection() {
    const box = $("selection");
    rect(box, settings, "%");
    box.classList.toggle("small", box.offsetWidth < 36 || box.offsetHeight < 36);
    const {x, y, w, h} = settings;
    $("position").textContent = `Left ${x}%, top ${y}%, width ${w}%, height ${h}%.`;
  }

  function renderGuides(row, scale) {
    const layer = $("annotations");
    layer.replaceChildren();
    if (!$("guides").checked) return;
    const w = row.width * scale, h = settings.height * scale;
    const scaled = r => ({ x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale });
    const r = scaled(row.subject);
    const box = $("selection").cloneNode(true);
    for (const attr of ["id", "tabindex", "role", "aria-label", "aria-describedby"]) box.removeAttribute(attr);
    box.classList.toggle("small", r.w < 36 || r.h < 36);
    rect(box, r, "px");
    layer.append(box);
    if (r.x < w && r.y < h && r.x + r.w > 0 && r.y + r.h > 0 && w > 90 && h > 44) {
      const tag = el("span", "subject-tag", "Subject");
      layer.append(tag);
      tag.style.left = clamp(r.x + r.w - tag.offsetWidth, 0, w - tag.offsetWidth) + "px";
      tag.style.top = clamp(r.y - tag.offsetHeight + 1, 0, h - tag.offsetHeight) + "px";
    }
    for (const hit of row.overlaps) {
      const patch = el("span", "overlap");
      rect(patch, scaled(hit), "px");
      layer.append(patch);
    }
    const edges = new Set();
    const check = r => {
      if (r.x < -1e-6) edges.add("left");
      if (r.y < -1e-6) edges.add("top");
      if (r.x + r.w > row.width + 1e-6) edges.add("right");
      if (r.y + r.h > settings.height + 1e-6) edges.add("bottom");
    };
    if (row.issues.length) {
      [row.subject, ...row.lines, row.button].filter(Boolean).forEach(check);
      for (const edge of edges) {
        const stripe = el("span", "clip");
        stripe.style[edge] = "0";
        if (edge === "left" || edge === "right") Object.assign(stripe.style, { width: "5px", height: "100%", top: 0 });
        else Object.assign(stripe.style, { height: "5px", width: "100%", left: 0 });
        layer.append(stripe);
      }
    }
  }

  function status(message, state = "") {
    const node = $("status");
    if (node.textContent === message && node.className === state) return;
    node.className = state;
    node.replaceChildren();
    if (state) node.append(icon(state === "ok" ? "check" : "warning"));
    node.append(el("span", "", message));
  }

  function showPreview() {
    if (!image) return;
    const stage = $("stage");
    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / settings.height);
    $("frame").style.width = width * scale + "px";
    $("frame").style.height = settings.height * scale + "px";
    preview.style.width = width + "px";
    preview.style.transform = `scale(${scale})`;
    const row = rows?.[width - min] || probeAt(width);
    renderGuides(row, scale);
    if (!valid) status("Check settings", "error");
    else if (row.issues.length) status(row.issues.map(k => Hero.labels[k]).join(" · "), "error");
    else status("No overlap or clipping", "ok");
  }

  function inspect(value) {
    width = clamp(Math.round(value) || width, min, max);
    current.value = width;
    slider.value = width;
    slider.setAttribute("aria-valuetext", width + " pixels");
    $("narrow").disabled = width === min;
    $("widen").disabled = width === max;
    $("ruler").style.setProperty("--cursor", (width - min) / (max - min) * 100 + "%");
    $("playhead").firstElementChild.textContent = width;
    showPreview();
  }

  function updateRange() {
    for (const input of [slider, current]) {
      input.min = min;
      input.max = max;
    }
    $("rangeButton").firstElementChild.textContent = `${min} – ${max} px`;
    $("rangeButton").setAttribute("aria-label", `Edit scan range, ${min} to ${max} pixels`);
    width = clamp(width, min, max);
    drawTicks();
  }

  function drawTicks() {
    const ticks = $("ticks");
    const count = Math.min(max - min, Math.max(1, Math.floor(ticks.clientWidth / 58)));
    ticks.style.setProperty("--major", 100 / count + "%");
    ticks.style.setProperty("--minor", 100 / (count * 5) + "%");
    ticks.replaceChildren();
    for (let i = 0; i <= count; i++) {
      const mark = el("span", "tick", Math.round(min + (max - min) * i / count));
      mark.style.left = 100 * i / count + "%";
      ticks.append(mark);
    }
  }

  function widthLink(value) {
    const button = el("button", "width-link", value + " px");
    button.title = "Inspect this width";
    button.addEventListener("click", () => inspect(value));
    return button;
  }

  function summarize(groups) {
    const note = $("scanNote");
    note.replaceChildren();
    const bad = rows.filter(row => row.issues.length).length;
    const total = rows.length;
    if (!bad) {
      note.append(`All ${total} widths fit, including both endpoints.`);
      return;
    }
    const inner = !rows[0].issues.length && !rows.at(-1).issues.length;
    const first = groups[0];
    const before = rows[first.start - min - 1], after = rows[first.start - min];
    if (inner) note.append("Both ", widthLink(min), " and ", widthLink(max), " fit. ");
    if (before && before.lineCount !== after.lineCount && first.issues.includes("headline")) {
      const unit = before.lineCount === 1 ? "line" : "lines";
      note.append("At ", widthLink(first.start),
        ` the headline goes from ${before.lineCount} ${unit} to ${after.lineCount}.`);
    } else {
      note.append(`${bad} of ${total} widths fail. Select a range to inspect it.`);
    }
  }

  function showResults(scan) {
    rows = scan;
    const groups = Hero.intervals(rows);
    $("scan").setAttribute("aria-busy", "false");
    $("track").replaceChildren();
    $("issues").replaceChildren();
    summarize(groups);
    if (!fontReady && settings.family === "Inter") $("scanNote").append(" Inter unavailable. Measured the fallback font.");
    for (const {start, end, issues} of groups) {
      const mark = el("span");
      // Each integer owns the half-pixel on either side, clipped at the endpoints.
      const left = Math.max(min, start - 0.5);
      const right = Math.min(max, end + 0.5);
      mark.style.left = 100 * (left - min) / (max - min) + "%";
      mark.style.width = 100 * (right - left) / (max - min) + "%";
      $("track").append(mark);
      const label = start === end ? `${start} px` : `${start}–${end} px`;
      const descriptions = issues.map(k => k === "headline" ? "Headline overlap" : k === "button" ? "Button overlap" : Hero.labels[k]);
      const jump = el("button", "issue");
      jump.title = "Inspect the middle of this range";
      jump.append(el("span", "swatch"), el("span", "range", label), el("span", "error", descriptions.join(" · ")));
      jump.addEventListener("click", () => {
        inspect(Math.floor((start + end) / 2));
        if ($("stage").getBoundingClientRect().top < 0) $("workspace").scrollIntoView({block: "start"});
      });
      $("issues").append(jump);
    }
    if (!groups.length) {
      const clear = el("div", "passed ok");
      clear.append(icon("check"), "No failing widths");
      $("issues").append(clear);
    }
    $("fix").hidden = !groups.length && !undo;
    $("fix").disabled = loading;
    $("fix").lastElementChild.textContent = undo ? "Undo fix" : "Try a fix";
    $("fix").querySelector("use").setAttribute("href", undo ? "#resetIcon" : "#fixIcon");
    $("export").disabled = loading;
    showPreview();
  }

  // Batch writes before layout reads. All probes are unscaled DOMs at (0,0).
  const probes = Array.from({ length: 48 }, () => {
    const probe = preview.cloneNode(true);
    probe.removeAttribute("id");
    probe.querySelector("img").remove(); // absolutely positioned, has no effect on copy
    $("probes").append(probe);
    return probe;
  });

  function probeAt(w) {
    const root = probes[0];
    Hero.setCopy(root, settings);
    root.style.width = w + "px";
    return Hero.measure(root, settings, image, w);
  }

  async function scan(s, id, failFast = false) {
    const result = [];
    for (const probe of probes) Hero.setCopy(probe, s);
    let lastPaint = performance.now();
    let lastProgress = lastPaint;
    for (let first = min; first <= max; first += probes.length) {
      const count = Math.min(max - first + 1, probes.length);
      for (let i = 0; i < count; i++) probes[i].style.width = (first + i) + "px";
      for (let i = 0; i < count; i++) {
        const row = Hero.measure(probes[i], s, image, first + i);
        if (failFast && row.issues.length) return null;
        result.push(row);
      }
      if (performance.now() - lastPaint > 16) {
        if (!failFast && performance.now() - lastProgress > 150) {
          $("scanNote").textContent = `Scanning… ${result.length} of ${max - min + 1} widths checked.`;
          lastProgress = performance.now();
        }
        await new Promise(requestAnimationFrame);
        if (generation !== id) return null;
        lastPaint = performance.now();
      }
    }
    return result;
  }

  function apply(s) {
    settings = s;
    $("recipe").textContent = Hero.css(s);
    Hero.setCopy(preview, s);
    $("insetLabel").textContent = s.side === "left" ? "Left inset" : "Right inset";
    $("formula").textContent = `Headline size: ${Hero.titleSize(s)}. Text width is capped at ${s.limit}px.`;
    drawSelection();
    inspect(width);
  }

  function refresh(delay = 100) {
    const id = ++generation;
    clearTimeout(timer);
    $("trialRecipe").textContent = "";
    fixing = false;
    rows = undo = null;
    $("fixNote").textContent = "";
    $("export").disabled = $("fix").disabled = true;
    $("fix").hidden = true;
    $("issues").replaceChildren();
    $("scan").setAttribute("aria-busy", "true");
    const s = readFields();
    valid = !!s;
    if (!valid || !image) {
      $("scanNote").textContent = valid ? "Loading image…" : "Scan paused. Correct the settings to resume.";
      if (!valid) status("Check settings", "error");
      return;
    }
    apply(s);
    $("scanNote").textContent = "Scanning widths…";
    timer = setTimeout(async () => {
      const result = await scan(s, id);
      if (result && generation === id) showResults(result);
    }, delay);
  }

  async function tryFix() {
    if (!rows || fixing || loading) return;
    if (undo) {
      const previous = undo;
      undo = null;
      writeFields(previous.settings);
      rows = previous.rows;
      apply(previous.settings);
      $("fixNote").textContent = "Original settings restored.";
      showResults(rows);
      return;
    }
    const id = ++generation;
    fixing = true;
    $("fix").disabled = true;
    $("export").disabled = true;
    $("fixNote").textContent = "Checking alternatives across the entire range…";
    $("scan").setAttribute("aria-busy", "true");
    for (const s of Hero.candidates(settings, image, rows)) {
      $("trialRecipe").textContent = Hero.css(s, "#probes ");
      const result = await scan(s, id, true);
      if (generation !== id) return;
      if (!result) continue;
      const labels = {posX: "Image X", posY: "Image Y", size: "Type size", width: "Text width", side: "Text side"};
      const changes = Object.keys(labels).filter(k => s[k] !== settings[k]).map(k => {
        const unit = k === "size" ? "px" : k === "side" ? "" : "%";
        return `${labels[k]} ${settings[k]}${unit} → ${s[k]}${unit}`;
      });
      undo = { settings, rows };
      $("fixNote").textContent = changes.join(", ") + ".";
      writeFields(s);
      rows = result;
      apply(s);
      break;
    }
    if (!undo) $("fixNote").textContent = "No tested fix cleared every width. Check the crop and try a different height or shorter copy.";
    fixing = false;
    $("trialRecipe").textContent = "";
    showResults(rows);
  }

  // Coordinates are percentages of the original, uncropped source.
  const tenth = value => Math.round(value * 10) / 10;
  const point = (event, r) => {
    return {
      x: clamp((event.clientX - r.left) * 100 / r.width, 0, 100),
      y: clamp((event.clientY - r.top) * 100 / r.height, 0, 100),
    };
  };

  function changeBox(box) {
    const w = clamp(tenth(box.w), 1, 100), h = clamp(tenth(box.h), 1, 100);
    const x = tenth(clamp(box.x, 0, 100 - w)), y = tenth(clamp(box.y, 0, 100 - h));
    writeFields({x, y, w, h}, boxKeys);
    refresh(150);
  }

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0 || !image || loading) return;
    const mode = event.target.dataset.edge || (event.target.closest(".box") ? "move" : "draw");
    let bounds = sourceImage.getBoundingClientRect();
    if (event.currentTarget === $("annotations")) {
      // Invert object-fit: cover, including the part hidden outside the preview.
      const frame = $("frame").getBoundingClientRect();
      const scale = Math.max(frame.width / image.width, frame.height / image.height);
      const w = image.width * scale, h = image.height * scale;
      bounds = {
        left: frame.left + (frame.width - w) * settings.posX / 100,
        top: frame.top + (frame.height - h) * settings.posY / 100,
        width: w, height: h,
      };
    }
    drag = { id: event.pointerId, mode, bounds, start: point(event, bounds), box: settings };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const { start, mode, box } = drag;
    const { x, y } = point(event, drag.bounds);
    const dx = x - start.x, dy = y - start.y;
    if (mode === "draw") {
      if (Math.abs(dx) < 1 || Math.abs(dy) < 1) return;
      changeBox({ x: Math.min(x, start.x), y: Math.min(y, start.y), w: Math.abs(dx), h: Math.abs(dy) });
    } else if (mode === "move") {
      changeBox({ ...box, x: box.x + dx, y: box.y + dy });
    } else {
      const next = { ...box };
      if (mode.includes("e")) next.w = clamp(box.w + dx, 1, 100 - box.x);
      if (mode.includes("s")) next.h = clamp(box.h + dy, 1, 100 - box.y);
      if (mode.includes("w")) {
        next.x = clamp(box.x + dx, 0, box.x + box.w - 1);
        next.w = box.x + box.w - next.x;
      }
      if (mode.includes("n")) {
        next.y = clamp(box.y + dy, 0, box.y + box.h - 1);
        next.h = box.y + box.h - next.y;
      }
      changeBox(next);
    }
  }

  for (const surface of [$("thumbnail"), $("annotations")]) {
    surface.addEventListener("pointerdown", startDrag);
    surface.addEventListener("pointermove", moveDrag);
    surface.addEventListener("lostpointercapture", () => { drag = null; });
    surface.addEventListener("pointercancel", () => {
      if (drag) changeBox(drag.box);
      drag = null;
    });
  }
  $("selection").addEventListener("keydown", event => {
    const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (!dx && !dy) return;
    event.preventDefault();
    const {x, y, w, h} = settings;
    if (event.shiftKey) changeBox({x, y, w: clamp(w + dx, 1, 100 - x), h: clamp(h + dy, 1, 100 - y)});
    else changeBox({x: x + dx, y: y + dy, w, h});
  });

  // Reject unrecognized byte signatures before handing local files to the decoder.
  async function rasterFile(file) {
    if (file.size > 12 * 1024 * 1024) throw new Error("Choose a photo up to 12 MiB.");
    const data = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const match = (start, bytes) => bytes.every((n, i) => data[start + i] === n);
    const jpeg = match(0, [255, 216, 255]);
    const png = match(0, [137, 80, 78, 71, 13, 10, 26, 10]);
    const webp = match(0, [82, 73, 70, 70]) && match(8, [87, 69, 66, 80]);
    if (!jpeg && !png && !webp) throw new Error("Choose a JPG, PNG or WebP image.");
    return URL.createObjectURL(file.slice(0, file.size, jpeg ? "image/jpeg" : png ? "image/png" : "image/webp"));
  }

  async function setImage(file) {
    const id = ++fileGeneration;
    drag = null;
    loading = true;
    $("export").disabled = $("fix").disabled = true;
    const message = $("fileMessage");
    message.className = "";
    message.textContent = "Loading image…";
    let url;
    try {
      url = file ? await rasterFile(file) : demoURL;
      const photo = new Image();
      photo.src = url;
      await photo.decode().catch(() => { throw new Error("Could not decode this image. Try another file."); });
      if (photo.naturalWidth * photo.naturalHeight > 36000000) throw new Error("Choose an image up to 36 megapixels.");
      if (id !== fileGeneration) return;
      const oldURL = sourceImage.src;
      sourceImage.src = url;
      preview.querySelector("img").src = url;
      if (oldURL.startsWith("blob:")) URL.revokeObjectURL(oldURL);
      image = { width: photo.naturalWidth, height: photo.naturalHeight };
      $("thumbnail").style.setProperty("--ratio", image.width / image.height);
      message.textContent = file ? `${image.width} × ${image.height} px. Adjust the sample box to your subject.` : "";
      if (file) {
        writeFields({x: 40, y: 25, w: 20, h: 50}, boxKeys);
        fields.posX.value = fields.posY.value = 50;
      } else {
        writeFields(Hero.demo);
        min = 480; max = 1200; width = 744;
        $("guides").checked = true;
        $("more").open = false;
        $("editor").scrollTop = $("workspace").scrollTop = 0;
        updateRange();
      }
      loading = false;
      refresh(0);
    } catch (error) {
      if (id !== fileGeneration) return;
      message.className = "error";
      message.textContent = error.message;
      if (!image) {
        status("Image unavailable", "error");
        $("scanNote").textContent = "Choose an image with Replace, or check that the assets folder is present.";
      }
      loading = false;
      if (rows && !fixing) $("export").disabled = $("fix").disabled = false;
    } finally {
      if (file && url && sourceImage.src !== url) URL.revokeObjectURL(url);
    }
  }

  $("replace").addEventListener("click", () => $("upload").click());
  $("upload").addEventListener("change", event => {
    const file = event.target.files[0];
    if (file) setImage(file);
    event.target.value = "";
  });
  document.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    document.body.classList.add("drop");
  });
  document.addEventListener("dragleave", event => {
    if (!event.relatedTarget) document.body.classList.remove("drop");
  });
  document.addEventListener("drop", event => {
    event.preventDefault();
    document.body.classList.remove("drop");
    const file = event.dataTransfer.files[0];
    if (file) setImage(file);
  });

  form.addEventListener("input", event => {
    if (event.target === $("headline")) fitTextarea();
    refresh();
  });
  form.addEventListener("submit", event => event.preventDefault());
  slider.addEventListener("input", () => inspect(slider.valueAsNumber));
  current.addEventListener("change", () => inspect(current.valueAsNumber));
  current.addEventListener("keydown", event => {
    if (event.key === "Enter") { inspect(current.valueAsNumber); current.select(); }
  });
  $("narrow").addEventListener("click", () => inspect(width - 1));
  $("widen").addEventListener("click", () => inspect(width + 1));
  $("guides").addEventListener("change", showPreview);
  $("fix").addEventListener("click", tryFix);
  $("reset").addEventListener("click", () => setImage(null));
  $("help").addEventListener("click", () => $("guideDialog").showModal());
  document.querySelectorAll(".close").forEach(button => {
    button.addEventListener("click", () => button.closest("dialog").close());
  });
  $("rangeButton").addEventListener("click", () => {
    $("min").value = min;
    $("max").value = max;
    $("max").setCustomValidity("");
    $("rangeDialog").showModal();
    $("min").select();
  });
  $("rangeForm").addEventListener("input", () => $("max").setCustomValidity(""));
  $("rangeForm").addEventListener("submit", event => {
    event.preventDefault();
    if ($("min").valueAsNumber >= $("max").valueAsNumber) {
      $("max").setCustomValidity("Maximum must be greater than minimum.");
      $("max").reportValidity();
      return;
    }
    min = $("min").valueAsNumber;
    max = $("max").valueAsNumber;
    $("rangeDialog").close();
    updateRange();
    refresh(0);
  });

  function report() {
    const failures = Hero.intervals(rows);
    const samples = new Set([min, max, width]);
    for (const group of failures) {
      for (const w of [group.start - 1, group.start, group.end, group.end + 1]) {
        if (w >= min && w <= max) samples.add(w);
      }
    }
    return JSON.stringify({
      tool: "Hero Wrapcheck", version: 1,
      scan: { min, max, step: 1, checked: rows.length, failed: rows.filter(r => r.issues.length).length },
      units: "CSS px from top left. Subject x/y/w/h and positions in settings are percentages of the source or CSS object-position. Endpoints inclusive.",
      method: "cover + DOM Range rectangles + button border box, positive-area overlap inside the hero",
      source: image, settings, selectedWidth: width,
      interLoaded: fontReady,
      labels: Hero.labels, failures,
      measurements: [...samples].sort((a, b) => a - b).map(w => rows[w - min]),
    }, (_, value) => typeof value === "number" ? Number(value.toFixed(6)) : value, 2);
  }

  let format = "css";
  function showExport(kind) {
    format = kind;
    const inter = settings.family === "Inter";
    const isDemo = sourceImage.src === demoURL;
    const font = inter ? $("fontFace").textContent.trim().replaceAll("\n    ", "\n") + "\n\n" : "";
    const html = Hero.markup(settings, isDemo);
    const data = {
      css: [font + Hero.css(settings), "Pair with the HTML snippet." + (inter ? " Keep the bundled Inter font and license in assets/ beside the CSS file." : "")],
      html: [html, "Includes your copy. Use with the CSS. " + (isDemo ? "Keep assets/alpine.webp." : "Replace hero.jpg with your image path.") + " Set the link and alt text."],
      json: [null, "Includes your copy, settings, failure ranges and measurements at the selected width, edges and their neighbors. No image bytes or filename."],
    };
    $("output").value = data[kind][0] ?? report();
    $("output").scrollTop = 0;
    $("exportHint").textContent = data[kind][1];
    $("exportResult").textContent = "";
    $("download").lastElementChild.textContent = "Download " + kind.toUpperCase();
    document.querySelectorAll("[data-format]").forEach(button => {
      button.setAttribute("aria-pressed", button.dataset.format === kind);
    });
  }
  $("export").addEventListener("click", () => {
    if (!rows || !valid || fixing || loading) return;
    showExport("css");
    $("exportDialog").showModal();
  });
  $("formats").addEventListener("click", event => {
    if (event.target.dataset.format) showExport(event.target.dataset.format);
  });
  $("copy").addEventListener("click", async () => {
    const output = $("output");
    try {
      await navigator.clipboard.writeText(output.value);
      $("exportResult").textContent = "Copied.";
    } catch {
      output.focus();
      output.select();
      $("exportResult").textContent = "Clipboard unavailable. Press Ctrl+C or ⌘C to copy the selection.";
    }
  });
  $("download").addEventListener("click", () => {
    const link = document.createElement("a");
    const type = {css: "text/css", html: "text/html", json: "application/json"}[format];
    link.href = URL.createObjectURL(new Blob([$("output").value], {type: type + ";charset=utf-8"}));
    link.download = `hero-wrapcheck.${format}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });

  const resize = new ResizeObserver(() => {
    drawTicks();
    fitTextarea();
    if (image) {
      drawSelection();
      showPreview();
    }
  });
  resize.observe($("stage"));
  resize.observe(sourceImage);
  writeFields(Hero.demo);
  updateRange();
  document.fonts.load('850 72px "Wrapcheck Inter"')
    .then(fonts => { fontReady = fonts.length > 0; })
    .catch(() => { fontReady = false; })
    .finally(() => { if (!fileGeneration) setImage(null); });
})();
