(function (root) {
  "use strict";

  const { palette, scene: sceneApi, renderer } = root.DenevaDraw;

  const TOOL_LABELS = {
    select: "Select",
    brush: "Brush",
    line: "Line",
    rect: "Rectangle",
    circle: "Circle",
    bucket: "Bucket",
    eraser: "Eraser",
  };

  const state = {
    scene: sceneApi.createScene(),
    tool: "brush",
    rgb: { r: 14, g: 165, b: 233 },
    opacityPercent: 100,
    strokeWidth: 5,
    filled: false,
    drawing: null,
    selectedIds: new Set(),
    moving: null,
  };

  const dom = {
    svg: document.getElementById("artboard"),
    statusReadout: document.getElementById("status-readout"),
    undoBtn: document.getElementById("undo-btn"),
    clearBtn: document.getElementById("clear-btn"),
    groupBtn: document.getElementById("group-btn"),
    ungroupBtn: document.getElementById("ungroup-btn"),
    mirrorHorizontalBtn: document.getElementById("mirror-horizontal-btn"),
    mirrorVerticalBtn: document.getElementById("mirror-vertical-btn"),
    toolButtons: Array.from(document.querySelectorAll("[data-tool]")),
    swatchGrid: document.getElementById("swatch-grid"),
    colorPreview: document.getElementById("color-preview"),
    rgbReadout: document.getElementById("rgb-readout"),
    channels: {
      r: {
        slider: document.getElementById("slider-r"),
        input: document.getElementById("input-r"),
      },
      g: {
        slider: document.getElementById("slider-g"),
        input: document.getElementById("input-g"),
      },
      b: {
        slider: document.getElementById("slider-b"),
        input: document.getElementById("input-b"),
      },
    },
    opacitySlider: document.getElementById("slider-a"),
    opacityInput: document.getElementById("input-a"),
    strokeWidth: document.getElementById("stroke-width"),
    strokeWidthValue: document.getElementById("stroke-width-value"),
    fillToggle: document.getElementById("fill-toggle"),
    fillToggleLabel: document.getElementById("fill-toggle-label"),
  };

  function currentStyle() {
    return {
      color: palette.formatRgb(state.rgb),
      opacity: palette.percentToAlpha(state.opacityPercent),
      strokeWidth: state.strokeWidth,
      filled: state.filled,
    };
  }

  function clientToArtboardPoint(clientX, clientY) {
    const ctm = dom.svg.getScreenCTM();
    if (ctm) {
      const pt = dom.svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const mapped = pt.matrixTransform(ctm.inverse());
      return { x: mapped.x, y: mapped.y };
    }

    const rect = dom.svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * sceneApi.ARTBOARD.width,
      y: ((clientY - rect.top) / rect.height) * sceneApi.ARTBOARD.height,
    };
  }

  function buildSwatches() {
    for (const swatch of palette.PRESET_SWATCHES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swatch-btn";
      btn.title = `${swatch.name} (rgb(${swatch.r}, ${swatch.g}, ${swatch.b}))`;
      btn.setAttribute("aria-label", swatch.name);
      btn.style.background = palette.formatRgb(swatch);
      btn.dataset.r = String(swatch.r);
      btn.dataset.g = String(swatch.g);
      btn.dataset.b = String(swatch.b);
      btn.addEventListener("click", () => {
        setRgb({ r: swatch.r, g: swatch.g, b: swatch.b });
      });
      dom.swatchGrid.appendChild(btn);
    }
  }

  function syncPaletteUi() {
    const alpha = palette.percentToAlpha(state.opacityPercent);
    dom.colorPreview.style.background = palette.formatRgba(state.rgb, alpha);
    dom.rgbReadout.textContent = `${palette.formatRgb(state.rgb)} · ${state.opacityPercent}%`;

    for (const key of ["r", "g", "b"]) {
      const val = String(state.rgb[key]);
      dom.channels[key].slider.value = val;
      dom.channels[key].input.value = val;
    }

    dom.opacitySlider.value = String(state.opacityPercent);
    dom.opacityInput.value = String(state.opacityPercent);

    for (const btn of dom.swatchGrid.children) {
      const matches =
        Number(btn.dataset.r) === state.rgb.r &&
        Number(btn.dataset.g) === state.rgb.g &&
        Number(btn.dataset.b) === state.rgb.b;
      btn.classList.toggle("is-selected", matches);
    }
  }

  function setRgb(nextRgb) {
    state.rgb = palette.normalizeRgb(nextRgb);
    syncPaletteUi();
  }

  function setOpacityPercent(nextPercent) {
    state.opacityPercent = palette.clampOpacityPercent(nextPercent);
    syncPaletteUi();
  }

  function setTool(toolName) {
    if (!TOOL_LABELS[toolName]) return;
    state.tool = toolName;
    dom.svg.dataset.activeTool = toolName;
    for (const btn of dom.toolButtons) {
      const active = btn.dataset.tool === toolName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
    dom.statusReadout.textContent = `Tool: ${TOOL_LABELS[toolName]}`;
  }

  function syncActionButtons() {
    dom.undoBtn.disabled = state.scene.undoStack.length === 0;
    dom.clearBtn.disabled = state.scene.items.length === 0 && !state.scene.background;
    dom.groupBtn.disabled = state.selectedIds.size < 2;

    const hasSelectedGroup = Array.from(state.selectedIds).some((id) => {
      const item = sceneApi.findItemById(state.scene, id);
      return item?.type === "group";
    });
    dom.ungroupBtn.disabled = !hasSelectedGroup;
    dom.mirrorHorizontalBtn.disabled = state.selectedIds.size === 0;
    dom.mirrorVerticalBtn.disabled = state.selectedIds.size === 0;
  }

  function render(draftItem = null) {
    renderer.renderScene(dom.svg, state.scene, draftItem, sceneApi, state.selectedIds);
    syncActionButtons();
  }

  function buildDraftItem() {
    if (!state.drawing) return null;
    const style = currentStyle();
    if (state.drawing.tool === "brush") {
      return sceneApi.createBrushItem(state.drawing.points, style);
    }
    return sceneApi.createShapeItem(
      state.drawing.tool,
      state.drawing.start,
      state.drawing.current,
      style,
    );
  }

  function handleSelectionPointerDown(event, point) {
    try {
      dom.svg.setPointerCapture(event.pointerId);
    } catch (_error) {
      // Synthetic pointer events may not own an active pointer; the scene can
      // still process their pointerdown/move/up sequence.
    }
    const target = sceneApi.findTopItemAt(state.scene, point, "eraser");

    if (!target) {
      if (!event.shiftKey) state.selectedIds.clear();
      render();
      return true;
    }

    if (event.shiftKey) {
      if (state.selectedIds.has(target.id)) {
        state.selectedIds.delete(target.id);
      } else {
        state.selectedIds.add(target.id);
      }
    } else if (!state.selectedIds.has(target.id)) {
      state.selectedIds.clear();
      state.selectedIds.add(target.id);
    }

    if (state.selectedIds.size > 0) {
      sceneApi.translateItems(state.scene, state.selectedIds, 0, 0, { recordUndo: true });
      state.moving = {
        pointerId: event.pointerId,
        lastPoint: point,
      };
    }
    render();
    return true;
  }

  function handlePointerDown(event) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const point = clientToArtboardPoint(event.clientX, event.clientY);

    if (state.tool === "select") {
      handleSelectionPointerDown(event, point);
      return;
    }

    if (state.tool === "bucket") {
      sceneApi.bucketFillAt(state.scene, point, currentStyle());
      render();
      return;
    }

    try {
      dom.svg.setPointerCapture(event.pointerId);
    } catch (_error) {
      // Synthetic pointer events may not own an active pointer.
    }

    if (state.tool === "eraser") {
      const erased = sceneApi.eraseAlongSegment(state.scene, point, point, {
        recordUndo: true,
      });
      state.drawing = {
        pointerId: event.pointerId,
        tool: "eraser",
        current: point,
        erasedAny: erased > 0,
      };
      render();
      return;
    }

    state.drawing = {
      pointerId: event.pointerId,
      tool: state.tool,
      start: point,
      current: point,
      points: [point],
    };

    render(buildDraftItem());
  }

  function handlePointerMove(event) {
    if (state.moving || state.drawing) event.preventDefault();
    if (state.moving && state.moving.pointerId === event.pointerId) {
      const point = clientToArtboardPoint(event.clientX, event.clientY);
      const dx = point.x - state.moving.lastPoint.x;
      const dy = point.y - state.moving.lastPoint.y;
      if (dx !== 0 || dy !== 0) {
        sceneApi.translateItems(state.scene, state.selectedIds, dx, dy);
        state.moving.lastPoint = point;
        render();
      }
      return;
    }
    if (!state.drawing || state.drawing.pointerId !== event.pointerId) return;
    const point = clientToArtboardPoint(event.clientX, event.clientY);

    if (state.drawing.tool === "eraser") {
      const erased = sceneApi.eraseAlongSegment(
        state.scene,
        state.drawing.current,
        point,
        { recordUndo: !state.drawing.erasedAny },
      );
      if (erased > 0) {
        state.drawing.erasedAny = true;
        render();
      }
      state.drawing.current = point;
      return;
    }

    state.drawing.current = point;

    if (state.drawing.tool === "brush") {
      const last = state.drawing.points[state.drawing.points.length - 1];
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 1.5) {
        state.drawing.points.push(point);
      }
    }

    render(buildDraftItem());
  }

  function finishStroke(event) {
    if (state.moving && state.moving.pointerId === event.pointerId) {
      state.moving = null;
      render();
      return;
    }
    if (!state.drawing || state.drawing.pointerId !== event.pointerId) return;
    if (state.drawing.tool === "eraser") {
      state.drawing = null;
      render();
      return;
    }

    const draft = buildDraftItem();
    state.drawing = null;
    if (draft) {
      sceneApi.addItem(state.scene, draft);
    }
    render(null);
  }

  function cancelStroke(event) {
    if (state.moving && state.moving.pointerId === event.pointerId) {
      state.moving = null;
      render();
      return;
    }
    if (!state.drawing || state.drawing.pointerId !== event.pointerId) return;
    state.drawing = null;
    render(null);
  }

  function bindEvents() {
    for (const btn of dom.toolButtons) {
      btn.addEventListener("click", () => setTool(btn.dataset.tool));
    }

    for (const key of ["r", "g", "b"]) {
      const { slider, input } = dom.channels[key];
      const onChange = (value) => setRgb({ ...state.rgb, [key]: value });
      slider.addEventListener("input", (e) => onChange(e.target.value));
      input.addEventListener("input", (e) => onChange(e.target.value));
    }

    dom.opacitySlider.addEventListener("input", (e) => setOpacityPercent(e.target.value));
    dom.opacityInput.addEventListener("input", (e) => setOpacityPercent(e.target.value));

    dom.strokeWidth.addEventListener("input", (e) => {
      state.strokeWidth = Number(e.target.value);
      dom.strokeWidthValue.textContent = `${state.strokeWidth} px`;
    });

    dom.fillToggle.addEventListener("click", () => {
      state.filled = !state.filled;
      dom.fillToggle.classList.toggle("is-active", state.filled);
      dom.fillToggle.setAttribute("aria-pressed", String(state.filled));
      dom.fillToggleLabel.textContent = state.filled ? "Filled Shape" : "Outline Only";
    });

    dom.undoBtn.addEventListener("click", () => {
      if (sceneApi.undo(state.scene)) {
        state.selectedIds.clear();
        render();
      }
    });

    dom.clearBtn.addEventListener("click", () => {
      if (sceneApi.clearScene(state.scene)) {
        state.selectedIds.clear();
        render();
      }
    });

    dom.groupBtn.addEventListener("click", () => {
      const group = sceneApi.groupItems(state.scene, state.selectedIds);
      if (group) {
        state.selectedIds.clear();
        state.selectedIds.add(group.id);
        render();
      }
    });

    dom.ungroupBtn.addEventListener("click", () => {
      if (sceneApi.ungroupItems(state.scene, state.selectedIds) > 0) {
        state.selectedIds.clear();
        render();
      }
    });

    dom.mirrorHorizontalBtn.addEventListener("click", () => {
      if (sceneApi.mirrorItems(state.scene, state.selectedIds, "horizontal")) render();
    });

    dom.mirrorVerticalBtn.addEventListener("click", () => {
      if (sceneApi.mirrorItems(state.scene, state.selectedIds, "vertical")) render();
    });

    dom.svg.addEventListener("pointerdown", handlePointerDown);
    dom.svg.addEventListener("pointermove", handlePointerMove);
    dom.svg.addEventListener("pointerup", finishStroke);
    dom.svg.addEventListener("pointercancel", cancelStroke);
    dom.svg.addEventListener("dragstart", (event) => event.preventDefault());
    dom.svg.addEventListener("selectstart", (event) => event.preventDefault());
    dom.svg.addEventListener("mousedown", (event) => {
      if (event.button === 0) {
        event.preventDefault();
        dom.svg.dataset.suppressSelection = "true";
        window.getSelection()?.removeAllRanges();
      }
    });
    dom.svg.addEventListener("mousemove", (event) => {
      if (event.buttons === 1) {
        event.preventDefault();
        if (dom.svg.dataset.suppressSelection === "true") {
          window.getSelection()?.removeAllRanges();
        }
      }
    });
    dom.svg.addEventListener("mouseup", (event) => {
      if (event.button === 0) {
        event.preventDefault();
        window.getSelection()?.removeAllRanges();
        delete dom.svg.dataset.suppressSelection;
      }
    });

    document.addEventListener("selectionchange", () => {
      if (dom.svg.dataset.suppressSelection !== "true") return;
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) selection.removeAllRanges();
    });

    document.addEventListener(
      "mousedown",
      (event) => {
        if (!dom.svg.contains(event.target)) return;
        event.preventDefault();
        dom.svg.dataset.suppressSelection = "true";
        window.getSelection()?.removeAllRanges();
      },
      true,
    );

    document.addEventListener(
      "mouseup",
      (event) => {
        if (!dom.svg.contains(event.target) && dom.svg.dataset.suppressSelection !== "true") return;
        window.getSelection()?.removeAllRanges();
        window.setTimeout(() => {
          window.getSelection()?.removeAllRanges();
          delete dom.svg.dataset.suppressSelection;
        }, 100);
      },
      true,
    );

    document.addEventListener("keydown", (event) => {
      if (event.target instanceof HTMLInputElement) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (sceneApi.undo(state.scene)) {
          state.selectedIds.clear();
          render();
        }
        return;
      }
      if (event.key === "Escape") {
        state.selectedIds.clear();
        render();
        return;
      }
      const keyMap = {
        s: "select",
        b: "brush",
        l: "line",
        r: "rect",
        c: "circle",
        f: "bucket",
        e: "eraser",
      };
      const mapped = keyMap[event.key.toLowerCase()];
      if (mapped) setTool(mapped);
    });
  }

  buildSwatches();
  syncPaletteUi();
  setTool("brush");
  bindEvents();
  render();
})(typeof globalThis !== "undefined" ? globalThis : window);
