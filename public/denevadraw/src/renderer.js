(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function setAttrs(el, attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== undefined && value !== null) {
        el.setAttribute(key, String(value));
      }
    }
  }

  function applyCommonStrokeAndTransform(el, item) {
    const strokeOpacity = item.opacity ?? 1;
    const hasFill = item.fill && item.fill !== "none";
    const fillOpacity = hasFill ? (item.fillOpacity ?? strokeOpacity) : undefined;

    setAttrs(el, {
      stroke: item.stroke,
      fill: item.fill ?? "none",
      "stroke-width": item.strokeWidth,
      "stroke-opacity": strokeOpacity,
      "fill-opacity": fillOpacity,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });

    const t = item.transform;
    if (t && (t.tx !== 0 || t.ty !== 0 || t.scaleX !== 1 || t.scaleY !== 1)) {
      el.setAttribute(
        "transform",
        `translate(${t.tx} ${t.ty}) scale(${t.scaleX} ${t.scaleY})`,
      );
    }
  }

  const ELEMENT_FACTORIES = {
    brush(item, sceneApi) {
      const path = document.createElementNS(SVG_NS, "path");
      setAttrs(path, { d: sceneApi.pointsToSmoothPath(item.points) });
      applyCommonStrokeAndTransform(path, item);
      return path;
    },
    line(item) {
      const line = document.createElementNS(SVG_NS, "line");
      setAttrs(line, { x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2 });
      applyCommonStrokeAndTransform(line, item);
      return line;
    },
    rect(item) {
      const rect = document.createElementNS(SVG_NS, "rect");
      setAttrs(rect, {
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        rx: 2,
      });
      applyCommonStrokeAndTransform(rect, item);
      return rect;
    },
    circle(item) {
      const circle = document.createElementNS(SVG_NS, "circle");
      setAttrs(circle, { cx: item.cx, cy: item.cy, r: item.r });
      applyCommonStrokeAndTransform(circle, item);
      return circle;
    },
    group(item, sceneApi) {
      const g = document.createElementNS(SVG_NS, "g");
      applyCommonStrokeAndTransform(g, {
        stroke: "none",
        fill: "none",
        strokeWidth: 0,
        transform: item.transform,
      });
      for (const child of item.children || []) {
        const childEl = createSvgNode(child, sceneApi);
        if (childEl) g.appendChild(childEl);
      }
      return g;
    },
  };

  function createSvgNode(item, sceneApi) {
    const factory = ELEMENT_FACTORIES[item.type];
    if (!factory) return null;
    const el = factory(item, sceneApi);
    if (item.id) el.dataset.nodeId = item.id;
    return el;
  }

  /** Render background fill, committed scene items, and optional draft preview. */
  function renderScene(svgEl, scene, draftItem, sceneApi, selectedIds = new Set()) {
    svgEl.replaceChildren();

    if (scene.background) {
      const bgRect = document.createElementNS(SVG_NS, "rect");
      setAttrs(bgRect, {
        x: 0,
        y: 0,
        width: sceneApi.ARTBOARD.width,
        height: sceneApi.ARTBOARD.height,
        fill: scene.background.color,
        "fill-opacity": scene.background.opacity ?? 1,
      });
      bgRect.dataset.background = "true";
      svgEl.appendChild(bgRect);
    }

    for (const item of scene.items) {
      const el = createSvgNode(item, sceneApi);
      if (el) svgEl.appendChild(el);
    }

    if (draftItem) {
      const draftEl = createSvgNode(draftItem, sceneApi);
      if (draftEl) {
        draftEl.setAttribute("opacity", "0.85");
        svgEl.appendChild(draftEl);
      }
    }

    for (const id of selectedIds) {
      const item = sceneApi.findItemById(scene, id);
      if (!item) continue;
      const bounds = sceneApi.getItemBounds(item);
      if (!bounds) continue;
      const pad = 5;
      const outline = document.createElementNS(SVG_NS, "rect");
      setAttrs(outline, {
        x: bounds.x - pad,
        y: bounds.y - pad,
        width: bounds.width + pad * 2,
        height: bounds.height + pad * 2,
        rx: 3,
        fill: "none",
        stroke: "#0284c7",
        "stroke-width": 2,
        "stroke-dasharray": "8 5",
        "vector-effect": "non-scaling-stroke",
        "pointer-events": "none",
      });
      outline.dataset.selection = "true";
      svgEl.appendChild(outline);
    }
  }

  const api = {
    createSvgNode,
    renderScene,
  };

  root.DenevaDraw = root.DenevaDraw || {};
  root.DenevaDraw.renderer = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
