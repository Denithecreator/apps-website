(function (root) {
  "use strict";

  const ARTBOARD = Object.freeze({ width: 900, height: 620 });
  const MIN_SHAPE_SIZE = 1.5;

  function roundCoord(value) {
    return Math.round(value * 100) / 100;
  }

  function defaultTransform() {
    return { scaleX: 1, scaleY: 1, tx: 0, ty: 0 };
  }

  function cloneValue(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function composeTransforms(parent, child) {
    const outer = parent || defaultTransform();
    const inner = child || defaultTransform();
    return {
      scaleX: outer.scaleX * inner.scaleX,
      scaleY: outer.scaleY * inner.scaleY,
      tx: roundCoord(outer.tx + outer.scaleX * inner.tx),
      ty: roundCoord(outer.ty + outer.scaleY * inner.ty),
    };
  }

  function applyTransform(point, transform) {
    const t = transform || defaultTransform();
    return {
      x: roundCoord(t.scaleX * point.x + t.tx),
      y: roundCoord(t.scaleY * point.y + t.ty),
    };
  }

  function inverseTransformPoint(point, transform) {
    const t = transform || defaultTransform();
    const scaleX = t.scaleX || 1;
    const scaleY = t.scaleY || 1;
    return {
      x: roundCoord((point.x - t.tx) / scaleX),
      y: roundCoord((point.y - t.ty) / scaleY),
    };
  }

  function createSnapshot(scene) {
    return {
      items: cloneValue(scene.items),
      background: cloneValue(scene.background),
    };
  }

  function pushSnapshot(scene) {
    scene.undoStack.push(createSnapshot(scene));
  }

  function normalizeOpacity(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 1;
    return Math.max(0, Math.min(1, Math.round(num * 100) / 100));
  }

  /** Create an empty vector scene state with undo history. */
  function createScene() {
    return {
      items: [],
      background: null,
      undoStack: [],
      nextId: 1,
    };
  }

  /** Normalize two corner points into a positive-dimension rectangle. */
  function normalizeRect(x1, y1, x2, y2) {
    return {
      x: roundCoord(Math.min(x1, x2)),
      y: roundCoord(Math.min(y1, y2)),
      width: roundCoord(Math.abs(x2 - x1)),
      height: roundCoord(Math.abs(y2 - y1)),
    };
  }

  /** Build circle geometry using start point as center and drag distance as radius. */
  function circleFromPoints(x1, y1, x2, y2) {
    return {
      cx: roundCoord(x1),
      cy: roundCoord(y1),
      r: roundCoord(Math.hypot(x2 - x1, y2 - y1)),
    };
  }

  /** Convert brush points into a smooth quadratic Bezier SVG path string. */
  function pointsToSmoothPath(points) {
    if (!points || points.length === 0) return "";
    const first = points[0];
    if (points.length === 1) {
      return `M ${roundCoord(first.x)} ${roundCoord(first.y)} L ${roundCoord(first.x)} ${roundCoord(first.y)}`;
    }
    if (points.length === 2) {
      const second = points[1];
      return `M ${roundCoord(first.x)} ${roundCoord(first.y)} L ${roundCoord(second.x)} ${roundCoord(second.y)}`;
    }

    let d = `M ${roundCoord(first.x)} ${roundCoord(first.y)}`;
    for (let i = 1; i < points.length - 1; i += 1) {
      const curr = points[i];
      const next = points[i + 1];
      const midX = roundCoord((curr.x + next.x) / 2);
      const midY = roundCoord((curr.y + next.y) / 2);
      d += ` Q ${roundCoord(curr.x)} ${roundCoord(curr.y)} ${midX} ${midY}`;
    }
    const last = points[points.length - 1];
    d += ` L ${roundCoord(last.x)} ${roundCoord(last.y)}`;
    return d;
  }

  function resolveFill(style) {
    return style?.filled ? style.color : "none";
  }

  /** Build a brush stroke node from collected pointer coordinates. */
  function createBrushItem(points, style) {
    if (!points || points.length === 0) return null;
    const opacity = normalizeOpacity(style?.opacity);
    return {
      id: null,
      type: "brush",
      points: points.map((p) => ({ x: roundCoord(p.x), y: roundCoord(p.y) })),
      stroke: style.color,
      fill: "none",
      opacity,
      fillOpacity: opacity,
      strokeWidth: style.strokeWidth,
      transform: defaultTransform(),
    };
  }

  const SHAPE_BUILDERS = {
    line(start, end) {
      if (Math.hypot(end.x - start.x, end.y - start.y) < MIN_SHAPE_SIZE) {
        return null;
      }
      return {
        type: "line",
        x1: roundCoord(start.x),
        y1: roundCoord(start.y),
        x2: roundCoord(end.x),
        y2: roundCoord(end.y),
        fill: "none",
      };
    },
    rect(start, end, style) {
      const rect = normalizeRect(start.x, start.y, end.x, end.y);
      if (rect.width < MIN_SHAPE_SIZE && rect.height < MIN_SHAPE_SIZE) {
        return null;
      }
      return {
        type: "rect",
        ...rect,
        fill: resolveFill(style),
      };
    },
    circle(start, end, style) {
      const circle = circleFromPoints(start.x, start.y, end.x, end.y);
      if (circle.r < MIN_SHAPE_SIZE) {
        return null;
      }
      return {
        type: "circle",
        ...circle,
        fill: resolveFill(style),
      };
    },
  };

  /** Build a geometric shape node (line, rect, circle) from start/end points. */
  function createShapeItem(tool, start, end, style) {
    const build = SHAPE_BUILDERS[tool];
    if (!build) return null;
    const geometry = build(start, end, style);
    if (!geometry) return null;
    const opacity = normalizeOpacity(style?.opacity);
    return {
      id: null,
      stroke: style.color,
      opacity,
      fillOpacity: opacity,
      strokeWidth: style.strokeWidth,
      transform: defaultTransform(),
      ...geometry,
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function pointInPolygon(px, py, points) {
    if (!points || points.length < 3) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].x;
      const yi = points[i].y;
      const xj = points[j].x;
      const yj = points[j].y;
      const intersects =
        yi > py !== yj > py &&
        px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function hitTolerance(item) {
    return Math.max(8, (item.strokeWidth || 4) / 2 + 4);
  }

  const HIT_TESTERS = {
    rect(item, point, mode) {
      const pad = mode === "eraser" ? hitTolerance(item) : 0;
      const inside =
        point.x >= item.x - pad &&
        point.x <= item.x + item.width + pad &&
        point.y >= item.y - pad &&
        point.y <= item.y + item.height + pad;
      if (!inside) return false;
      if (mode === "bucket" || (item.fill && item.fill !== "none")) return true;

      const edges = [
        [item.x, item.y, item.x + item.width, item.y],
        [item.x + item.width, item.y, item.x + item.width, item.y + item.height],
        [item.x + item.width, item.y + item.height, item.x, item.y + item.height],
        [item.x, item.y + item.height, item.x, item.y],
      ];
      return edges.some(([x1, y1, x2, y2]) => distToSegment(point.x, point.y, x1, y1, x2, y2) <= pad);
    },
    circle(item, point, mode) {
      const dist = Math.hypot(point.x - item.cx, point.y - item.cy);
      const pad = mode === "eraser" ? hitTolerance(item) : 0;
      if (mode === "bucket" || (item.fill && item.fill !== "none")) {
        return dist <= item.r + pad;
      }
      return Math.abs(dist - item.r) <= pad;
    },
    line(item, point) {
      return distToSegment(point.x, point.y, item.x1, item.y1, item.x2, item.y2) <= hitTolerance(item);
    },
    brush(item, point, mode) {
      const pts = item.points || [];
      if (pts.length === 0) return false;
      const pad = hitTolerance(item);
      if (pts.length === 1) {
        return Math.hypot(point.x - pts[0].x, point.y - pts[0].y) <= pad;
      }
      for (let i = 0; i < pts.length - 1; i += 1) {
        if (distToSegment(point.x, point.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= pad) {
          return true;
        }
      }
      if (mode === "bucket" || (item.fill && item.fill !== "none")) {
        return pointInPolygon(point.x, point.y, pts);
      }
      return false;
    },
  };

  /** Check whether a point hits an item for eraser or bucket interaction. */
  function hitTestItem(item, point, mode = "eraser") {
    if (item.type === "group") {
      const local = inverseTransformPoint(point, item.transform);
      return (item.children || []).some((child) => hitTestItem(child, local, mode));
    }
    const local = inverseTransformPoint(point, item.transform);
    const tester = HIT_TESTERS[item.type];
    return tester ? tester(item, local, mode) : false;
  }

  function getRawItemBounds(item) {
    if (item.type === "rect") {
      return { x: item.x, y: item.y, width: item.width, height: item.height };
    }
    if (item.type === "circle") {
      return {
        x: item.cx - item.r,
        y: item.cy - item.r,
        width: item.r * 2,
        height: item.r * 2,
      };
    }
    if (item.type === "line") {
      return {
        x: Math.min(item.x1, item.x2),
        y: Math.min(item.y1, item.y2),
        width: Math.abs(item.x2 - item.x1),
        height: Math.abs(item.y2 - item.y1),
      };
    }
    if (item.type === "brush") {
      const points = item.points || [];
      if (points.length === 0) return null;
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    }
    return null;
  }

  function boundsToCorners(bounds) {
    return [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y },
      { x: bounds.x, y: bounds.y + bounds.height },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    ];
  }

  function combineBounds(boundsList) {
    if (boundsList.length === 0) return null;
    const xs = boundsList.flatMap((bounds) => [bounds.x, bounds.x + bounds.width]);
    const ys = boundsList.flatMap((bounds) => [bounds.y, bounds.y + bounds.height]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function getItemBounds(item) {
    let localBounds = null;
    if (item.type === "group") {
      const childBounds = (item.children || [])
        .map((child) => {
          const raw = getRawItemBounds(child);
          if (raw) {
            return combineBounds(
              boundsToCorners(raw).map((point) =>
                applyTransform(point, child.transform),
              ).map((point) => ({ x: point.x, y: point.y, width: 0, height: 0 })),
            );
          }
          if (child.type === "group") {
            return getItemBounds(child);
          }
          return null;
        })
        .filter(Boolean);
      localBounds = combineBounds(childBounds);
    } else {
      localBounds = getRawItemBounds(item);
    }
    if (!localBounds) return null;

    const transform = item.transform || defaultTransform();
    const corners = boundsToCorners(localBounds).map((point) =>
      applyTransform(point, transform),
    );
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /** Return the topmost scene item hit by point, or null. */
  function findTopItemAt(scene, point, mode = "eraser") {
    for (let i = scene.items.length - 1; i >= 0; i -= 1) {
      if (hitTestItem(scene.items[i], point, mode)) {
        return scene.items[i];
      }
    }
    return null;
  }

  /** Erase any objects intersected along the segment [start, end]. */
  function eraseAlongSegment(scene, start, end, options = {}) {
    const { recordUndo = true } = options;
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const steps = Math.max(1, Math.ceil(distance / 6));
    const hitIds = new Set();

    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const sample = {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      };
      const match = findTopItemAt(scene, sample, "eraser");
      if (match) hitIds.add(match.id);
    }

    if (hitIds.size === 0) return 0;
    if (recordUndo) pushSnapshot(scene);
    scene.items = scene.items.filter((item) => !hitIds.has(item.id));
    return hitIds.size;
  }

  /** Fill the topmost hit shape, or fill the artboard background if empty space is clicked. */
  function bucketFillAt(scene, point, style) {
    const opacity = normalizeOpacity(style?.opacity);
    const target = findTopItemAt(scene, point, "bucket");
    pushSnapshot(scene);

    if (target) {
      if (target.type === "group") {
        for (const child of target.children || []) {
          if (child.type === "line") {
            child.stroke = style.color;
            child.opacity = opacity;
          } else {
            child.fill = style.color;
            child.fillOpacity = opacity;
          }
        }
        return { target: target.id, type: "group" };
      }
      if (target.type === "line") {
        target.stroke = style.color;
        target.opacity = opacity;
      } else {
        target.fill = style.color;
        target.fillOpacity = opacity;
      }
      return { target: target.id, type: "item" };
    }

    scene.background = { color: style.color, opacity };
    return { target: "background", type: "background" };
  }

  /** Append an item to the scene and push the prior state onto the undo stack. */
  function addItem(scene, item) {
    if (!item) return null;
    pushSnapshot(scene);
    const stored = {
      ...cloneValue(item),
      id: `node-${scene.nextId++}`,
    };
    scene.items.push(stored);
    return stored;
  }

  /** Revert the scene to its previous state from the undo stack. */
  function undo(scene) {
    if (scene.undoStack.length === 0) return false;
    const prev = scene.undoStack.pop();
    scene.items = prev.items;
    scene.background = prev.background;
    return true;
  }

  /** Clear all items and background fill while preserving undo ability. */
  function clearScene(scene) {
    if (scene.items.length === 0 && !scene.background) return false;
    pushSnapshot(scene);
    scene.items = [];
    scene.background = null;
    return true;
  }

  function findItemById(scene, id) {
    return scene.items.find((item) => item.id === id) || null;
  }

  /** Combine selected top-level items into a single editable group. */
  function groupItems(scene, ids) {
    const selected = new Set(ids);
    const children = scene.items.filter((item) => selected.has(item.id));
    if (children.length < 2) return null;
    pushSnapshot(scene);
    const remaining = scene.items.filter((item) => !selected.has(item.id));
    const group = {
      id: `node-${scene.nextId++}`,
      type: "group",
      children: cloneValue(children),
      transform: defaultTransform(),
    };
    scene.items = [...remaining, group];
    return group;
  }

  /** Expand selected groups while preserving the current visual transforms. */
  function ungroupItems(scene, ids) {
    const selected = new Set(ids);
    const selectedGroups = scene.items.filter(
      (item) => item.type === "group" && selected.has(item.id),
    );
    if (selectedGroups.length === 0) return 0;
    pushSnapshot(scene);

    const expanded = [];
    for (const item of scene.items) {
      if (item.type !== "group" || !selected.has(item.id)) {
        expanded.push(item);
        continue;
      }
      for (const child of item.children || []) {
        expanded.push({
          ...cloneValue(child),
          transform: composeTransforms(item.transform, child.transform),
        });
      }
    }
    scene.items = expanded;
    return selectedGroups.length;
  }

  /** Translate selected top-level items together. */
  function translateItems(scene, ids, dx, dy, options = {}) {
    const { recordUndo = false } = options;
    const selected = new Set(ids);
    if (selected.size === 0) return 0;
    if (recordUndo) pushSnapshot(scene);
    let moved = 0;
    for (const item of scene.items) {
      if (!selected.has(item.id)) continue;
      const transform = item.transform || defaultTransform();
      item.transform = {
        ...transform,
        tx: roundCoord(transform.tx + dx),
        ty: roundCoord(transform.ty + dy),
      };
      moved += 1;
    }
    return moved;
  }

  /** Mirror selected top-level items around the artboard horizontal or vertical axis. */
  function mirrorItems(scene, ids, axis) {
    const selected = new Set(ids);
    if (selected.size === 0 || (axis !== "horizontal" && axis !== "vertical")) return 0;
    pushSnapshot(scene);
    let mirrored = 0;
    for (const item of scene.items) {
      if (!selected.has(item.id)) continue;
      const transform = item.transform || defaultTransform();
      if (axis === "horizontal") {
        item.transform = {
          ...transform,
          scaleX: -transform.scaleX,
          tx: roundCoord(ARTBOARD.width - transform.tx),
        };
      } else {
        item.transform = {
          ...transform,
          scaleY: -transform.scaleY,
          ty: roundCoord(ARTBOARD.height - transform.ty),
        };
      }
      mirrored += 1;
    }
    return mirrored;
  }

  const api = {
    ARTBOARD,
    createScene,
    normalizeRect,
    circleFromPoints,
    pointsToSmoothPath,
    createBrushItem,
    createShapeItem,
    hitTestItem,
    findTopItemAt,
    getItemBounds,
    findItemById,
    eraseAlongSegment,
    bucketFillAt,
    addItem,
    undo,
    clearScene,
    groupItems,
    ungroupItems,
    translateItems,
    mirrorItems,
  };

  root.DenevaDraw = root.DenevaDraw || {};
  root.DenevaDraw.scene = api;

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
