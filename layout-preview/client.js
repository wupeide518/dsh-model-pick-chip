/* DXF preview — Client half.
 *
 * Draws the vector scene served by the Host (`/dxf-preview/scene`) on a canvas:
 * an inline card in the conversation plus a full-screen viewer with layer
 * toggles, zoom/pan, hover inspection and a 2x white PNG export.
 *
 * The card is registered on `tool.call.toolview` under the `dxf_preview` key.
 */
window.__ModuleLoader__.load({
  id: 'dsh-layout-preview',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const NS = 'dxf-preview';

    /* ------------------------------------------------------------------ */
    /* Locale                                                              */
    /* ------------------------------------------------------------------ */

    const DICT_EN = {
      title: 'Layout preview',
      open: 'Open preview',
      fullscreen: 'Full screen',
      download: 'Download PNG',
      copyPath: 'Copy path',
      copied: 'Copied',
      retry: 'Retry',
      loading: 'Rendering drawing…',
      failed: 'Preview failed',
      layers: 'Layers',
      view: 'View',
      info: 'Drawing',
      fit: 'Fit',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      close: 'Close',
      entities: 'entities',
      layerCount: 'layers',
      extents: 'Extents',
      version: 'Version',
      fileSize: 'File size',
      unitsLabel: 'Units',
      truncated: 'Truncated at the entity limit',
      curves: 'curves flattened',
      noPath: 'No drawing path in this result',
      hoverHint: 'Hover the drawing to inspect an entity',
      unsupported: 'Skipped',
      light: 'Light',
      dark: 'Dark',
      copyFailed: 'Copy failed',
      export: 'Export',
      exportPng: 'PNG image',
      exportSvg: 'SVG vector',
      exportPdf: 'PDF (A4 landscape)',
      exportColor: 'Colour',
      exporting: 'Exporting…',
      exportFailed: 'Export failed',
      compare: 'Compare',
      compareHint: 'Overlay another version of the same drawing (absolute path).',
      comparePlaceholder: 'E:\\path\\newer-version.dxf',
      compareRun: 'Compare',
      compareExit: 'Exit comparison',
      compareLegend: 'Against',
      added: 'Added',
      removed: 'Removed',
      unchanged: 'Unchanged',
      measure: 'Measure',
      measureOn: 'Measuring: click two points (label/Alt+click selects)',
      measurePickHint: 'Click a measurement label to select it; Ctrl+click for multi-select, Alt+click its line',
      copyMeasure: 'Copy measurement',
      exportCsv: 'Export measurements as CSV',
      modeDist: 'Distance',
      modeGap: 'Gap',
      modeAngle: 'Angle',
      modeArea: 'Area',
      modeChain: 'Chain',
      gapLabel: 'Gap',
      areaLabel: 'Area',
      chainLabel: 'Total',
      gapHint: 'Click the first edge',
      gapPickSecond: 'Click the second edge',
      anglePickVertex: 'Click the vertex',
      anglePickArmA: 'Click the first arm',
      areaHint: 'Click vertices; double-click or Enter closes the polygon',
      chainHint: 'Click vertices; double-click or Enter ends the chain',
      clearMeasure: 'Clear',
      undoMeasure: 'Undo measurement (Ctrl+Z)',
      redoMeasure: 'Redo measurement (Ctrl+Shift+Z)',
      deleteMeasure: 'Delete selected measurement (Del)',
      measureSelected: 'Measurement selected',
      props: 'Entity',
      vertices: 'Vertices',
      closedLabel: 'Closed',
      openLabel: 'Open',
      position: 'Position',
      textLabel: 'Text',
      isolate: 'Only this layer',
      showAll: 'Show all',
      hideAll: 'Hide all',
      filterLayers: 'Filter layers',
      selectHint: 'Click an entity for its properties',
      copyProps: 'Copy properties',
      snapVertex: 'Vertex snap',
      snapEdge: 'Edge snap',
      panHint: 'Middle-drag to pan; click an entity to inspect it',
    };

    const DICT_ZH = {
      title: '版图预览',
      open: '打开预览',
      fullscreen: '全屏查看',
      download: '下载 PNG',
      copyPath: '复制路径',
      copied: '已复制',
      retry: '重试',
      loading: '正在渲染图纸…',
      failed: '预览失败',
      layers: '图层',
      view: '视图',
      info: '图纸',
      fit: '适配',
      zoomIn: '放大',
      zoomOut: '缩小',
      close: '关闭',
      entities: '实体',
      layerCount: '图层',
      extents: '范围',
      version: '版本',
      fileSize: '文件大小',
      unitsLabel: '单位',
      truncated: '已达实体上限，仅显示部分',
      curves: '条曲线已折线化',
      noPath: '本次结果没有图纸路径',
      hoverHint: '移动鼠标查看实体',
      unsupported: '跳过',
      light: '浅色',
      dark: '深色',
      copyFailed: '复制失败',
      export: '导出',
      exportPng: 'PNG 图片',
      exportSvg: 'SVG 矢量图',
      exportPdf: 'PDF（A4 横向）',
      exportColor: '彩色',
      exporting: '正在导出…',
      exportFailed: '导出失败',
      compare: '对比',
      compareHint: '叠加同图的另一个版本（绝对路径），新增红色、删除蓝色。',
      comparePlaceholder: 'E:\\路径\\新版本.dxf',
      compareRun: '开始对比',
      compareExit: '退出对比',
      compareLegend: '对比对象',
      added: '新增',
      removed: '删除',
      unchanged: '未变',
      measure: '测量',
      measureOn: '测量中：点击两点（点标签 / Alt+单击线可选中）',
      measurePickHint: '单击刻度尺标签选中（Ctrl+单击多选；Alt+单击线身也可）',
      copyMeasure: '复制测量值',
      exportCsv: '导出测量值 CSV',
      modeDist: '距离',
      modeGap: '间距',
      modeAngle: '角度',
      modeArea: '面积',
      modeChain: '链长',
      gapLabel: '间距',
      areaLabel: '面积',
      chainLabel: '总长',
      gapHint: '点击第一条边',
      gapPickSecond: '点击第二条边',
      anglePickVertex: '点击顶点',
      anglePickArmA: '点击第一条边',
      areaHint: '点击顶点，双击或 Enter 闭合多边形',
      chainHint: '点击顶点，双击或 Enter 结束折线',
      clearMeasure: '清空',
      undoMeasure: '撤销测量（Ctrl+Z）',
      redoMeasure: '重做测量（Ctrl+Shift+Z）',
      deleteMeasure: '删除选中测量线（Del）',
      measureSelected: '已选测量线',
      props: '实体属性',
      vertices: '顶点数',
      closedLabel: '闭合',
      openLabel: '开放',
      position: '坐标',
      textLabel: '文字',
      isolate: '仅此层',
      showAll: '全部显示',
      hideAll: '全部隐藏',
      filterLayers: '筛选图层',
      selectHint: '点击实体查看属性',
      copyProps: '复制属性',
      snapVertex: '吸附·端点',
      snapEdge: '吸附·边',
      panHint: '中键拖动平移；单击实体查看属性',
    };

    const moduleLocale = { t: (key) => key };

    /* ------------------------------------------------------------------ */
    /* Small helpers                                                       */
    /* ------------------------------------------------------------------ */

    /** Turn a tool argument into the absolute path the scene route needs. */
    function absolutePath(input, cwd) {
      if (typeof input !== 'string') return null;
      const value = input.trim().replace(/^"(.*)"$/, '$1');
      if (value === '') return null;
      if (/^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/') || value.startsWith('\\')) {
        return value;
      }
      if (typeof cwd !== 'string' || cwd === '') return null;
      const sep = cwd.includes('\\') ? '\\' : '/';
      const tail = value.replace(/^\.?[\\/]+/, '');
      return `${cwd.replace(/[\\/]+$/, '')}${sep}${tail}`;
    }

    function fmtNumber(value, digits) {
      if (!Number.isFinite(value)) return '0';
      const text = value.toFixed(digits === undefined ? 3 : digits);
      return text.replace(/\.?0+$/, '');
    }

    function fmtBytes(bytes) {
      if (!Number.isFinite(bytes)) return '';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }

    function distanceToSegment(px, py, ax, ay, bx, by) {
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSq = dx * dx + dy * dy;
      if (lengthSq === 0) return Math.hypot(px - ax, py - ay);
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }

    /** Signed area of a closed polygon (shoelace); the caller takes abs(). */
    function polygonArea(points) {
      let sum = 0;
      for (let i = 0; i < points.length; i += 1) {
        const current = points[i];
        const next = points[(i + 1) % points.length];
        sum += current.x * next.y - next.x * current.y;
      }
      return sum / 2;
    }

    /** Area centroid of a closed polygon. */
    function centroidOf(points) {
      const area = polygonArea(points);
      if (Math.abs(area) < 1e-12) {
        const average = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
        return { x: average.x / points.length, y: average.y / points.length };
      }
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < points.length; i += 1) {
        const current = points[i];
        const next = points[(i + 1) % points.length];
        const factor = current.x * next.y - next.x * current.y;
        cx += (current.x + next.x) * factor;
        cy += (current.y + next.y) * factor;
      }
      return { x: cx / (6 * area), y: cy / (6 * area) };
    }

    /** Distance from a point to the segment through edge.a/edge.b. */
    function distancePointToLine(point, edge) {
      if (edge === null || edge === undefined || edge.a === undefined) return 0;
      return distanceToSegment(point.x, point.y, edge.a.x, edge.a.y, edge.b.x, edge.b.y);
    }

    /** Closest pair between two segments (world units); falls back to the ends. */
    function closestPointsBetweenSegments(first, second) {
      const project = (point, edge) => {
        const dx = edge.b.x - edge.a.x;
        const dy = edge.b.y - edge.a.y;
        const lengthSq = dx * dx + dy * dy;
        if (lengthSq < 1e-12) return { x: edge.a.x, y: edge.a.y };
        let t = ((point.x - edge.a.x) * dx + (point.y - edge.a.y) * dy) / lengthSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return { x: edge.a.x + t * dx, y: edge.a.y + t * dy };
      };
      const candidates = [];
      const firstEnds = [first.a, first.b];
      const secondEnds = [second.a, second.b];
      for (const point of firstEnds) candidates.push({ p1: point, p2: project(point, second) });
      for (const point of secondEnds) candidates.push({ p1: project(point, first), p2: point });
      let best = candidates[0];
      let bestDistance = Infinity;
      for (const candidate of candidates) {
        const distance = Math.hypot(candidate.p1.x - candidate.p2.x, candidate.p1.y - candidate.p2.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = candidate;
        }
      }
      return { p1: best.p1, p2: best.p2, distance: bestDistance };
    }

    /** Angle in degrees between vertex→first and vertex→second, always ≤ 180°. */
    function angleBetween(vertex, first, second) {
      const a1 = Math.atan2(first.y - vertex.y, first.x - vertex.x);
      const a2 = Math.atan2(second.y - vertex.y, second.x - vertex.x);
      let delta = Math.abs(a2 - a1);
      if (delta > Math.PI) delta = Math.PI * 2 - delta;
      return (delta * 180) / Math.PI;
    }

    /** Save text through a transient object URL. */
    function saveTextFile(name, text) {
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    function plural(t, key) {
      return (count) => `${count} ${t(key)}`;
    }

    function prefersDark() {
      try {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      } catch {
        return true;
      }
    }

    function cssVar(name, fallback) {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name);
      const trimmed = value && value.trim();
      return trimmed === undefined || trimmed === '' ? fallback : trimmed;
    }

    function themeColors() {
      const bg = cssVar('--dsw-alias-bg-base', prefersDark() ? '#151517' : '#ffffff');
      const dark = luminance(bg) < 0.5;
      return {
        dark,
        bg,
        surface: cssVar('--dsw-alias-bg-layer-1', dark ? '#1b1b1c' : '#fbfbfc'),
        border: cssVar('--dsw-alias-border-l2', dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'),
        label: cssVar('--dsw-alias-label-primary', dark ? '#f2f4f7' : '#1b1b1c'),
        label2: cssVar('--dsw-alias-label-secondary', dark ? '#adb2b8' : '#5f6673'),
        brand: cssVar('--dsw-alias-brand-primary', '#5686fe'),
        error: cssVar('--dsw-alias-state-error-primary', '#f87171'),
        warn: cssVar('--dsw-alias-state-warn-primary', dark ? '#fbbf24' : '#b45309'),
      };
    }

    function parseColor(color) {
      if (typeof color !== 'string') return null;
      let value = color.trim();
      if (value.startsWith('#')) {
        if (value.length === 4) {
          value = `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
        }
        const num = parseInt(value.slice(1), 16);
        if (!Number.isFinite(num)) return null;
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      }
      const rgb = /^rgba?\(([^)]+)\)$/i.exec(value);
      if (rgb !== null) {
        const parts = rgb[1].split(',').map((part) => parseFloat(part));
        if (parts.length >= 3 && parts.every((part) => Number.isFinite(part))) return [parts[0], parts[1], parts[2]];
      }
      return null;
    }

    function luminance(color) {
      const rgb = parseColor(color);
      if (rgb === null) return 0.2;
      return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    }

    function mix(rgb, target, amount) {
      return [0, 1, 2].map((index) => Math.round(rgb[index] + (target - rgb[index]) * amount));
    }

    function toRgb(color) {
      return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
    }

    /** Keep the drawing readable against the current theme. */
    function layerInk(color, dark) {
      const rgb = parseColor(color) || [200, 200, 200];
      const lum = luminance(toRgb(rgb));
      if (dark) {
        if (lum > 0.85) return toRgb(mix(rgb, 235, 0.2));
        if (lum < 0.22) return toRgb(mix(rgb, 235, 0.62));
        return toRgb(mix(rgb, 255, 0.12));
      }
      if (lum > 0.9) return toRgb(mix(rgb, 30, 0.75));
      if (lum < 0.3) return toRgb(mix(rgb, 20, 0.35));
      return toRgb(rgb);
    }

    /* ------------------------------------------------------------------ */
    /* Scene store                                                         */
    /* ------------------------------------------------------------------ */

    const sceneEntries = new Map();
    const sceneListeners = new Map();

    function notifyScene(path) {
      const set = sceneListeners.get(path);
      if (set === undefined) return;
      for (const listener of Array.from(set)) listener();
    }

    function loadScene(path) {
      const entry = { path, status: 'loading', data: null, error: null };
      sceneEntries.set(path, entry);
      fetch(`/dxf-preview/scene?path=${encodeURIComponent(path)}`, { credentials: 'same-origin' })
        .then(async (response) => ({ status: response.status, body: await response.json().catch(() => null) }))
        .then(({ status, body }) => {
          if (status === 200 && body !== null && body.ok === true) {
            entry.status = 'ok';
            entry.data = body;
          } else {
            entry.status = 'error';
            entry.error = (body && body.error && body.error.message) || `HTTP ${status}`;
          }
        })
        .catch((error) => {
          entry.status = 'error';
          entry.error = String((error && error.message) || error);
        })
        .finally(() => notifyScene(path));
      return entry;
    }

    function getScene(path) {
      return sceneEntries.get(path) || loadScene(path);
    }

    function useScene(path) {
      const [version, setVersion] = useState(0);
      const entry = path === null ? null : getScene(path);
      useEffect(() => {
        if (path === null) return undefined;
        const listener = () => setVersion((value) => value + 1);
        let set = sceneListeners.get(path);
        if (set === undefined) {
          set = new Set();
          sceneListeners.set(path, set);
        }
        set.add(listener);
        return () => {
          set.delete(listener);
          if (set.size === 0) sceneListeners.delete(path);
        };
      }, [path]);
      // `version` participates so a settled fetch re-renders the consumer.
      // A fresh wrapper per version is deliberate: `entry` mutates `status` in
      // place, so returning the same reference would leave consumers' effects
      // (dependency `[entry]`) stale and the canvas stuck without a scene.
      return useMemo(
        () => (entry === null ? null : { path: entry.path, status: entry.status, data: entry.data, error: entry.error }),
        [entry, version],
      );
    }

    /* ------------------------------------------------------------------ */
    /* Geometry preparation                                                */
    /* ------------------------------------------------------------------ */

    function buildGeometry(scene) {
      const layerCount = Array.isArray(scene.layers) ? scene.layers.length : 0;
      const buckets = [];
      for (let index = 0; index < layerCount; index += 1) {
        buckets.push({ segs: [], items: [], texts: [], points: [] });
      }
      let totalSegments = 0;
      const items = Array.isArray(scene.items) ? scene.items : [];
      for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
        const item = items[itemIndex];
        if (!Array.isArray(item)) continue;
        const layer = item[0];
        const bucket = buckets[layer];
        if (bucket === undefined) continue;
        const kind = item[1];
        if (kind === 't') {
          const point = item[3];
          if (Array.isArray(point)) {
            bucket.texts.push({ x: point[0], y: point[1], height: item[4], rotation: item[2], text: item[5], item: itemIndex });
          }
          continue;
        }
        if (kind === 'p') {
          const point = item[2];
          if (Array.isArray(point)) bucket.points.push({ x: point[0], y: point[1], item: itemIndex });
          continue;
        }
        const closed = item[2] === 1;
        const points = Array.isArray(item[3]) ? item[3] : [];
        for (let index = 0; index < points.length - 1; index += 1) {
          bucket.segs.push(points[index][0], points[index][1], points[index + 1][0], points[index + 1][1]);
          bucket.items.push(itemIndex);
          totalSegments += 1;
        }
        if (closed && points.length > 2) {
          const first = points[0];
          const last = points[points.length - 1];
          bucket.segs.push(last[0], last[1], first[0], first[1]);
          bucket.items.push(itemIndex);
          totalSegments += 1;
        }
      }
      for (const bucket of buckets) {
        bucket.segs = new Float64Array(bucket.segs);
        bucket.items = new Uint32Array(bucket.items);
      }
      return { buckets, items, totalSegments };
    }

    const KIND_LABEL = {
      l: 'LINE',
      L: 'LWPOLYLINE',
      a: 'ARC',
      C: 'CIRCLE',
      s: 'SPLINE',
      h: 'HATCH',
      b: 'SOLID',
      t: 'TEXT',
      p: 'POINT',
    };

    /* ------------------------------------------------------------------ */
    /* Measure / selection helpers                                         */
    /* ------------------------------------------------------------------ */

    /** Direction of (dx, dy) in degrees, normalised to (-180, 180]. */
    function headingDegrees(dx, dy) {
      const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
      return Math.abs(degrees) < 1e-9 ? 0 : degrees;
    }

    function roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width / 2, height / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + width, y, x + width, y + height, r);
      ctx.arcTo(x + width, y + height, x, y + height, r);
      ctx.arcTo(x, y + height, x, y, r);
      ctx.arcTo(x, y, x + width, y, r);
      ctx.closePath();
    }

    /** Draw a small rounded label centred on (cx, cy). */
    function drawBadge(ctx, cx, cy, text, theme) {
      ctx.save();
      ctx.font = '11px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      const padX = 7;
      const height = 20;
      const width = ctx.measureText(text).width + padX * 2;
      const x = cx - width / 2;
      const y = cy - height / 2;
      ctx.fillStyle = theme.dark ? 'rgba(18,18,20,0.94)' : 'rgba(255,255,255,0.96)';
      ctx.strokeStyle = 'rgba(251,191,36,0.55)';
      ctx.lineWidth = 1;
      roundRect(ctx, x, y, width, height, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.warn;
      ctx.fillText(text, x + padX, cy + 0.5);
      ctx.restore();
      return { x, y, width, height };
    }


    /** Mark the snap target under the cursor: square for vertices, diamond for edges. */
    function drawSnapMarker(ctx, x, y, kind, theme) {
      if (kind !== 'vertex' && kind !== 'edge') return;
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.brand;
      ctx.fillStyle = theme.brand;
      if (kind === 'vertex') {
        ctx.strokeRect(x - 4.5, y - 4.5, 9, 9);
        ctx.beginPath();
        ctx.arc(x, y, 1.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x, y - 6.5);
        ctx.lineTo(x + 6.5, y);
        ctx.lineTo(x, y + 6.5);
        ctx.lineTo(x - 6.5, y);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
    /** Resolve a hit into the data the properties panel shows. */
    function describeHit(renderer, hit) {
      if (hit === null || hit === undefined) return null;
      const info = renderer.describe(hit.item);
      if (info === null) return null;
      const item = renderer.geo && renderer.geo.items ? renderer.geo.items[hit.item] : null;
      if (!Array.isArray(item)) return info;
      const out = Object.assign({}, info);
      if (item[1] === 't') {
        out.text = item[5];
        out.pos = Array.isArray(item[3]) ? { x: item[3][0], y: item[3][1] } : null;
        out.rotation = item[2];
        out.height = item[4];
      } else if (item[1] === 'p') {
        out.pos = Array.isArray(item[2]) ? { x: item[2][0], y: item[2][1] } : null;
      } else {
        const points = Array.isArray(item[3]) ? item[3] : [];
        out.vertices = points.length;
        out.closed = item[2] === 1;
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const point of points) {
          if (!Array.isArray(point)) continue;
          if (point[0] < x0) x0 = point[0];
          if (point[0] > x1) x1 = point[0];
          if (point[1] < y0) y0 = point[1];
          if (point[1] > y1) y1 = point[1];
        }
        if (Number.isFinite(x0)) out.extents = { width: x1 - x0, height: y1 - y0 };
        if (points.length > 0) out.pos = { x: points[0][0], y: points[0][1] };
      }
      return out;
    }

    /* ------------------------------------------------------------------ */
    /* Renderer                                                            */
    /* ------------------------------------------------------------------ */

    class SceneRenderer {
      constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
        this.width = 0;
        this.height = 0;
        this.scene = null;
        this.geo = null;
        this.visible = null;
        this.view = { scale: 1, cx: 0, cy: 0 };
        this.hovered = -1;
        this.selected = -1;
        this.hoverPos = null;
        this.mute = 1;
      }

      setScene(scene) {
        this.scene = scene;
        this.geo = buildGeometry(scene);
        this.visible = new Set((scene.layers || []).map((_layer, index) => index));
        this.selected = -1;
        this.fit();
        return this;
      }

      setVisible(set) {
        this.visible = set;
        return this;
      }

      resize(width, height) {
        this.width = Math.max(1, width);
        this.height = Math.max(1, height);
        this.canvas.width = Math.round(this.width * this.dpr);
        this.canvas.height = Math.round(this.height * this.dpr);
        this.canvas.style.width = `${this.width}px`;
        this.canvas.style.height = `${this.height}px`;
        return this;
      }

      bbox() {
        const bbox = this.scene && Array.isArray(this.scene.bbox) ? this.scene.bbox : [0, 0, 100, 100];
        const x0 = bbox[0];
        const y0 = bbox[1];
        const x1 = bbox[2];
        const y1 = bbox[3];
        if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) {
          return [x0 - 1, y0 - 1, x0 + 1, y0 + 1];
        }
        return [x0, y0, x1, y1];
      }

      fit() {
        if (this.scene === null || this.width === 0) return this;
        const [x0, y0, x1, y1] = this.bbox();
        const pad = 18;
        const scale = Math.min((this.width - pad * 2) / (x1 - x0), (this.height - pad * 2) / (y1 - y0));
        this.view.scale = Math.max(scale, 1e-6);
        this.view.cx = (x0 + x1) / 2;
        this.view.cy = (y0 + y1) / 2;
        return this;
      }

      zoomAt(factor, screenX, screenY) {
        const before = this.worldAt(screenX, screenY);
        const next = Math.min(Math.max(this.view.scale * factor, 1e-6), 1e7);
        this.view.scale = next;
        const after = this.worldAt(screenX, screenY);
        this.view.cx += before.x - after.x;
        this.view.cy += before.y - after.y;
        return this;
      }

      worldAt(screenX, screenY) {
        const scale = this.view.scale;
        return {
          x: (screenX - this.width / 2) / scale + this.view.cx,
          y: this.view.cy - (screenY - this.height / 2) / scale,
        };
      }

      screenX(x) {
        return (x - this.view.cx) * this.view.scale + this.width / 2;
      }

      screenY(y) {
        return this.height / 2 - (y - this.view.cy) * this.view.scale;
      }

      hitTest(screenX, screenY, tolerance) {
        if (this.geo === null || this.visible === null) return null;
        const limit = (tolerance || 7) ** 2;
        let best = null;
        let bestDistance = Infinity;
        const scale = this.view.scale;
        for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
          if (!this.visible.has(layerIndex)) continue;
          const bucket = this.geo.buckets[layerIndex];
          const segs = bucket.segs;
          for (let index = 0; index < segs.length; index += 4) {
            const x1 = this.screenX(segs[index]);
            const y1 = this.screenY(segs[index + 1]);
            const x2 = this.screenX(segs[index + 2]);
            const y2 = this.screenY(segs[index + 3]);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lengthSq = dx * dx + dy * dy;
            let t = lengthSq === 0 ? 0 : ((screenX - x1) * dx + (screenY - y1) * dy) / lengthSq;
            t = Math.max(0, Math.min(1, t));
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const dist = (screenX - px) ** 2 + (screenY - py) ** 2;
            if (dist <= limit && dist < bestDistance) {
              bestDistance = dist;
              best = { item: bucket.items[index / 4], layer: layerIndex };
            }
          }
        }
        if (best !== null) return best;
        // Text and point items are easier to hit by their anchor.
        for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
          if (!this.visible.has(layerIndex)) continue;
          const bucket = this.geo.buckets[layerIndex];
          for (const text of bucket.texts) {
            const sx = this.screenX(text.x);
            const sy = this.screenY(text.y);
            if (Math.abs(sx - screenX) < 40 && Math.abs(sy - screenY) < 16) return { item: text.item, layer: layerIndex };
          }
          for (const point of bucket.points) {
            const sx = this.screenX(point.x);
            const sy = this.screenY(point.y);
            if ((sx - screenX) ** 2 + (sy - screenY) ** 2 <= 64) return { item: point.item, layer: layerIndex };
          }
        }
        return null;
      }

      /** Nearest vertex (preferred) or nearest point on an edge, within tolerance world units. */
      snapPoint(world, tolerance) {
        if (this.geo === null || this.visible === null || !(tolerance > 0)) return null;
        const limit = tolerance * tolerance;
        let vertex = null;
        let vertexDistance = limit;
        let edge = null;
        let edgeDistance = limit;
        for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
          if (!this.visible.has(layerIndex)) continue;
          const segs = this.geo.buckets[layerIndex].segs;
          for (let index = 0; index < segs.length; index += 4) {
            const x1 = segs[index];
            const y1 = segs[index + 1];
            const x2 = segs[index + 2];
            const y2 = segs[index + 3];
            const d1 = (world.x - x1) ** 2 + (world.y - y1) ** 2;
            if (d1 < vertexDistance) {
              vertexDistance = d1;
              vertex = { x: x1, y: y1, kind: 'vertex' };
            }
            const d2 = (world.x - x2) ** 2 + (world.y - y2) ** 2;
            if (d2 < vertexDistance) {
              vertexDistance = d2;
              vertex = { x: x2, y: y2, kind: 'vertex' };
            }
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lengthSq = dx * dx + dy * dy;
            if (lengthSq < 1e-12) continue;
            let t = ((world.x - x1) * dx + (world.y - y1) * dy) / lengthSq;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const dd = (world.x - px) ** 2 + (world.y - py) ** 2;
            if (dd < edgeDistance) {
              edgeDistance = dd;
              edge = { x: px, y: py, kind: 'edge' };
            }
          }
        }
        // Nearest feature wins, corners stay sticky inside a 1.5x aperture.
        if (vertex !== null && (edge === null || vertexDistance <= edgeDistance * 2.25)) return vertex;
        return edge;
      }

      /** Nearest polyline segment (both endpoints in world units), used by the gap tool. */
      nearestEdge(world, tolerance) {
        if (this.geo === null || this.visible === null || !(tolerance > 0)) return null;
        const limit = tolerance * tolerance;
        let best = null;
        let bestDistance = limit;
        for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
          if (!this.visible.has(layerIndex)) continue;
          const segs = this.geo.buckets[layerIndex].segs;
          for (let index = 0; index < segs.length; index += 4) {
            const x1 = segs[index];
            const y1 = segs[index + 1];
            const x2 = segs[index + 2];
            const y2 = segs[index + 3];
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lengthSq = dx * dx + dy * dy;
            if (lengthSq < 1e-12) continue;
            let t = ((world.x - x1) * dx + (world.y - y1) * dy) / lengthSq;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const dd = (world.x - px) ** 2 + (world.y - py) ** 2;
            if (dd <= bestDistance) {
              bestDistance = dd;
              best = { a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, layer: layerIndex };
            }
          }
        }
        return best;
      }

      setHover(hit) {
        const next = hit === null ? -1 : hit.item;
        const changed = next !== this.hovered;
        this.hovered = next;
        return changed;
      }

      setSelected(itemIndex) {
        const changed = itemIndex !== this.selected;
        this.selected = itemIndex;
        return changed;
      }

      describe(itemIndex) {
        if (this.scene === null || itemIndex < 0) return null;
        const item = this.geo && this.geo.items[itemIndex];
        if (!Array.isArray(item)) return null;
        const layer = this.scene.layers && this.scene.layers[item[0]];
        const kind = KIND_LABEL[item[1]] || String(item[1]).toUpperCase();
        return {
          kind,
          layer: layer ? layer.name : '0',
          color: layer ? layer.color : '#ffffff',
          item: itemIndex,
          text: item[1] === 't' ? item[5] : null,
        };
      }

      draw() {
        if (this.ctx === null || this.width === 0) return this;
        const ctx = this.ctx;
        const theme = themeColors();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);
        ctx.fillStyle = theme.bg;
        ctx.fillRect(0, 0, this.width, this.height);
        this.drawGrid(theme);
        if (this.scene === null || this.geo === null || this.visible === null) return this;

        const scale = this.view.scale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
          if (!this.visible.has(layerIndex)) continue;
          const layer = this.scene.layers[layerIndex];
          const bucket = this.geo.buckets[layerIndex];
          const ink = layerInk(layer ? layer.color : '#dddddd', theme.dark);
          const segs = bucket.segs;

          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.05;
          ctx.globalAlpha = 0.95 * this.mute;
          ctx.beginPath();
          for (let index = 0; index < segs.length; index += 4) {
            ctx.moveTo(this.screenX(segs[index]), this.screenY(segs[index + 1]));
            ctx.lineTo(this.screenX(segs[index + 2]), this.screenY(segs[index + 3]));
          }
          ctx.stroke();

          for (const text of bucket.texts) {
            const size = Math.max(text.height * scale, 5);
            if (size > 200) continue;
            ctx.save();
            ctx.translate(this.screenX(text.x), this.screenY(text.y));
            const rotation = ((text.rotation || 0) * Math.PI) / 180;
            ctx.rotate(-rotation);
            ctx.fillStyle = ink;
            ctx.globalAlpha = 0.9 * this.mute;
            ctx.font = `${size.toFixed(2)}px "Segoe UI", system-ui, sans-serif`;
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(String(text.text || ''), 0, 0);
            ctx.restore();
          }

          if (bucket.points.length > 0) {
            ctx.fillStyle = ink;
            for (const point of bucket.points) {
              ctx.fillRect(this.screenX(point.x) - 1.5, this.screenY(point.y) - 1.5, 3, 3);
            }
          }
        }

        if (this.hovered >= 0) this.drawHighlight(theme, this.hovered, theme.brand, 2.2, null);
        if (this.selected >= 0 && this.selected !== this.hovered) {
          this.drawHighlight(theme, this.selected, theme.warn, 2.4, [7, 4]);
        }
        return this;
      }

      drawHighlight(theme, itemIndex, color, width, dash) {
        const item = this.geo.items[itemIndex];
        if (!Array.isArray(item)) return;
        const layerIndex = item[0];
        const bucket = this.geo.buckets[layerIndex];
        if (bucket === undefined) return;
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(Array.isArray(dash) ? dash : []);
        ctx.beginPath();
        const segs = bucket.segs;
        const items = bucket.items;
        let hasSegments = false;
        for (let index = 0; index < items.length; index += 1) {
          if (items[index] !== itemIndex) continue;
          const at = index * 4;
          ctx.moveTo(this.screenX(segs[at]), this.screenY(segs[at + 1]));
          ctx.lineTo(this.screenX(segs[at + 2]), this.screenY(segs[at + 3]));
          hasSegments = true;
        }
        ctx.stroke();
        if (!hasSegments) {
          const text = bucket.texts.find((entry) => entry.item === itemIndex);
          if (text !== undefined) {
            const size = Math.max(text.height * this.view.scale, 5);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.strokeRect(this.screenX(text.x) - 1, this.screenY(text.y) - size * 1.1, ctx.measureText(String(text.text)).width + 4, size * 1.35);
          }
          const point = bucket.points.find((entry) => entry.item === itemIndex);
          if (point !== undefined) {
            ctx.beginPath();
            ctx.arc(this.screenX(point.x), this.screenY(point.y), 5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      drawGrid(theme) {
        const ctx = this.ctx;
        const step = 24;
        ctx.save();
        ctx.strokeStyle = theme.dark ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.045)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= this.width; x += step) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, this.height);
        }
        for (let y = 0; y <= this.height; y += step) {
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(this.width, y + 0.5);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    /* ------------------------------------------------------------------ */
    /* Theme revision hook                                                 */
    /* ------------------------------------------------------------------ */

    function useThemeRevision() {
      const [revision, setRevision] = useState(0);
      useEffect(() => {
        const bump = () => setRevision((value) => value + 1);
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const observer = new MutationObserver(bump);
        const root = document.documentElement;
        observer.observe(root, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme'] });
        try {
          media.addEventListener('change', bump);
        } catch {
          // older Safari
          media.addListener(bump);
        }
        return () => {
          observer.disconnect();
          try {
            media.removeEventListener('change', bump);
          } catch {
            media.removeListener(bump);
          }
        };
      }, []);
      return revision;
    }

    /* ------------------------------------------------------------------ */
    /* Styles                                                              */
    /* ------------------------------------------------------------------ */

    const CSS = `
.dxfp-card{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));border-radius:12px;background:var(--dsw-alias-bg-layer-1,#1b1b1c);overflow:hidden;margin:6px 0;font-size:12px;color:var(--dsw-alias-label-primary,#f2f4f7);container-type:inline-size}
.dxfp-head{display:flex;align-items:center;gap:8px;padding:9px 12px;cursor:pointer;user-select:none}
.dxfp-head:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 4%,transparent)}
.dxfp-ico{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;flex:none;background:color-mix(in oklab,var(--dsw-alias-brand-primary,#5686fe) 16%,transparent);color:var(--dsw-alias-brand-primary,#5686fe)}
.dxfp-name{font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46%}
.dxfp-sub{color:var(--dsw-alias-label-secondary,#adb2b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.dxfp-spacer{flex:1}
.dxfp-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.24));background:transparent;color:var(--dsw-alias-label-primary,#f2f4f7);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dxfp-btn:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 7%,transparent)}
.dxfp-btn.primary{background:var(--dsw-alias-brand-primary,#5686fe);border-color:transparent;color:#fff}
.dxfp-btn.primary:hover{filter:brightness(1.06)}
.dxfp-btn:disabled{opacity:.5;cursor:default}
.dxfp-btn.on{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 9%,transparent)}
.dxfp-menu{position:relative;flex:none}
.dxfp-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:5;min-width:196px;padding:4px;display:flex;flex-direction:column;gap:1px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#232324);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.26));box-shadow:0 14px 32px rgba(0,0,0,.4)}
.dxfp-popitem{border:0;background:transparent;text-align:left;padding:7px 10px;border-radius:6px;color:var(--dsw-alias-label-primary,#f2f4f7);font:inherit;font-size:12px;cursor:pointer}
.dxfp-popitem:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 8%,transparent)}
.dxfp-popcheck{display:flex;align-items:center;gap:7px;padding:6px 10px 4px;border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.16));margin-top:2px;font-size:12px;color:var(--dsw-alias-label-secondary,#adb2b8);cursor:pointer}
.dxfp-popcheck input{margin:0;accent-color:var(--dsw-alias-brand-primary,#5686fe)}
.dxfp-note{display:flex;align-items:center;gap:8px;padding:6px 12px;font-size:11.5px;color:var(--dsw-alias-state-warn-primary,#fbbf24);background:color-mix(in oklab,var(--dsw-alias-state-warn-primary,#fbbf24) 8%,transparent);border-bottom:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.16))}
.dxfp-note span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dxfp-note-x{border:0;background:transparent;color:inherit;font-size:14px;line-height:1;cursor:pointer;padding:0 2px}
.dxfp-legend{display:flex;align-items:center;gap:10px;padding:6px 12px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#adb2b8);border-bottom:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.16));background:color-mix(in oklab,var(--dsw-alias-bg-layer-2,#232324) 60%,transparent)}
.dxfp-lg{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.dxfp-lg.added::before{content:'';width:16px;height:0;border-top:2px solid #ff6a5f}
.dxfp-lg.removed::before{content:'';width:16px;height:0;border-top:2px dashed #58a6ff}
.dxfp-lg.same::before{content:'';width:16px;height:0;border-top:2px solid #8a8f96}
.dxfp-lg.file{flex:1;overflow:hidden;text-overflow:ellipsis}
.dxfp-popnote{padding:4px 10px 6px;font-size:11px;color:var(--dsw-alias-label-secondary,#adb2b8);line-height:1.4}
.dxfp-popnote.err{color:var(--dsw-alias-state-error-primary,#f87171)}
.dxfp-compare-input{margin:0 10px 6px;padding:5px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-base,#151517);color:var(--dsw-alias-label-primary,#f2f4f7);font:inherit;font-size:12px;outline:none}
.dxfp-compare-input:focus{border-color:var(--dsw-alias-brand-primary,#5686fe)}
.dxfp-body{border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.16));position:relative;background:var(--dsw-alias-bg-base,#151517)}
.dxfp-foot{display:flex;align-items:center;gap:6px;padding:7px 10px;border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.16));flex-wrap:wrap}
.dxfp-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));color:var(--dsw-alias-label-secondary,#adb2b8);font-size:11px}
.dxfp-modes{position:absolute;right:10px;top:48px;display:flex;gap:2px;padding:3px;border-radius:9px;background:color-mix(in oklab,var(--dsw-alias-bg-layer-1,#1b1b1c) 86%,transparent);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));backdrop-filter:blur(6px)}
.dxfp-mode{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#adb2b8);font:inherit;font-size:11.5px;padding:4px 8px;border-radius:6px;cursor:pointer;white-space:nowrap}
.dxfp-mode:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 8%,transparent);color:var(--dsw-alias-label-primary,#f2f4f7)}
.dxfp-mode.on{background:color-mix(in oklab,var(--dsw-alias-brand-primary,#5686fe) 22%,transparent);color:var(--dsw-alias-brand-primary,#8fb2ff)}
.dxfp-dot{width:7px;height:7px;border-radius:2px;flex:none}
.dxfp-skel{position:absolute;inset:0;display:grid;place-items:center;color:var(--dsw-alias-label-secondary,#adb2b8);gap:8px}
.dxfp-spin{width:16px;height:16px;border-radius:50%;border:2px solid color-mix(in oklab,var(--dsw-alias-brand-primary,#5686fe) 25%,transparent);border-top-color:var(--dsw-alias-brand-primary,#5686fe);animation:dxfp-spin .8s linear infinite}
@keyframes dxfp-spin{to{transform:rotate(360deg)}}
.dxfp-err{padding:14px 16px;display:flex;gap:10px;align-items:flex-start;color:var(--dsw-alias-state-error-primary,#f87171);background:color-mix(in oklab,var(--dsw-alias-state-error-primary,#f87171) 7%,transparent)}
.dxfp-err pre{margin:4px 0 0;font-size:11px;white-space:pre-wrap;color:var(--dsw-alias-label-secondary,#adb2b8);max-height:120px;overflow:auto}
.dxfp-overlay{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(0,0,0,.55);backdrop-filter:blur(2px);padding:24px}
.dxfp-panel{width:min(1240px,94vw);height:min(840px,90vh);display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#1b1b1c);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.24));box-shadow:0 24px 64px rgba(0,0,0,.45)}
.dxfp-top{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18))}
.dxfp-top .dxfp-name{max-width:34%}
.dxfp-main{flex:1;display:flex;min-height:0}
.dxfp-side{width:216px;flex:none;border-right:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18));overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:14px}
.dxfp-sec{display:flex;flex-direction:column;gap:6px}
.dxfp-sec h4{margin:0;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-secondary,#adb2b8)}
.dxfp-layer{display:flex;align-items:center;gap:4px;padding:3px 4px;border-radius:6px}
.dxfp-layer-main{display:flex;align-items:center;gap:7px;flex:1;min-width:0;cursor:pointer}
.dxfp-layer:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 6%,transparent)}
.dxfp-layer input{margin:0;accent-color:var(--dsw-alias-brand-primary,#5686fe)}
.dxfp-layer span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dxfp-layer em{font-style:normal;color:var(--dsw-alias-label-secondary,#adb2b8);font-variant-numeric:tabular-nums;font-size:11px}
.dxfp-kv{display:flex;justify-content:space-between;gap:10px;font-size:11.5px}
.dxfp-kv b{font-weight:500;color:var(--dsw-alias-label-secondary,#adb2b8)}
.dxfp-kv span{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxfp-canvaswrap{position:relative;flex:1;min-width:0;overflow:hidden}
.dxfp-canvas{display:block;touch-action:none;cursor:default}
.dxfp-canvas.dxfp-measuring{cursor:crosshair}
.dxfp-canvas.dragging{cursor:grabbing}
.dxfp-tools{position:absolute;right:10px;top:10px;display:flex;gap:4px;padding:3px;border-radius:9px;background:color-mix(in oklab,var(--dsw-alias-bg-layer-1,#1b1b1c) 86%,transparent);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));backdrop-filter:blur(6px)}
.dxfp-tool{width:26px;height:24px;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary,#f2f4f7);cursor:pointer}
.dxfp-tool:hover{background:color-mix(in oklab,var(--dsw-alias-label-primary,#fff) 9%,transparent)}
.dxfp-zoom{min-width:38px;text-align:center;font-size:11px;color:var(--dsw-alias-label-secondary,#adb2b8);align-self:center;font-variant-numeric:tabular-nums}
.dxfp-read{position:absolute;left:10px;bottom:9px;display:flex;gap:8px;align-items:center;font-size:11px;color:var(--dsw-alias-label-secondary,#adb2b8);font-variant-numeric:tabular-nums;pointer-events:none}
.dxfp-read .dxfp-pick{color:var(--dsw-alias-brand-primary,#5686fe)}
.dxfp-read .dxfp-snap{color:var(--dsw-alias-state-success-primary,#4ade80)}
.dxfp-overlay-canvas{position:absolute;inset:0;pointer-events:none}
.dxfp-canvas.dxfp-measuring{cursor:crosshair}
.dxfp-tool.on{background:color-mix(in oklab,var(--dsw-alias-state-warn-primary,#fbbf24) 18%,transparent);color:var(--dsw-alias-state-warn-primary,#fbbf24)}
.dxfp-tool:disabled{opacity:.4;cursor:default}
.dxfp-tool.danger{color:var(--dsw-alias-state-error-primary,#f87171)}
.dxfp-canvas.dxfp-hover-seg{cursor:pointer}
.dxfp-hint{color:var(--dsw-alias-label-secondary,#8b93a1);opacity:.9}
.dxfp-props{position:absolute;left:10px;top:10px;z-index:3;min-width:190px;max-width:min(320px,72%);padding:8px 9px;border-radius:9px;display:flex;flex-direction:column;gap:4px;background:color-mix(in oklab,var(--dsw-alias-bg-layer-1,#1b1b1c) 94%,transparent);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.24));box-shadow:0 10px 28px rgba(0,0,0,.28);backdrop-filter:blur(6px);font-size:11.5px}
.dxfp-props-head{display:flex;align-items:center;gap:6px;padding-bottom:2px}
.dxfp-props-head b{font-weight:600}
.dxfp-props-head .dxfp-props-layer{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#adb2b8)}
.dxfp-props-x{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#adb2b8);font-size:14px;line-height:1;cursor:pointer;padding:0 2px}
.dxfp-props-foot{display:flex;gap:6px;padding-top:4px}
.dxfp-props-foot .dxfp-btn{height:22px;font-size:11px}
.dxfp-layer-actions{display:flex;gap:10px;font-size:11px;padding:2px 4px}
.dxfp-layer-actions button{border:0;background:transparent;padding:0;color:var(--dsw-alias-brand-primary,#5686fe);cursor:pointer;font:inherit;font-size:11px}
.dxfp-layer-actions button:hover{text-decoration:underline;text-underline-offset:2px}
.dxfp-layerfilter{width:100%;height:24px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.24));background:transparent;color:inherit;font:inherit;font-size:11.5px;padding:0 7px;box-sizing:border-box}
.dxfp-layerfilter:focus{outline:1px solid var(--dsw-alias-brand-primary,#5686fe);border-color:transparent}
.dxfp-isolate{border:0;background:transparent;color:var(--dsw-alias-brand-primary,#5686fe);font-size:10.5px;cursor:pointer;padding:0 3px;border-radius:4px;visibility:hidden;white-space:nowrap}
.dxfp-layer:hover .dxfp-isolate{visibility:visible}
.dxfp-isolate:hover{text-decoration:underline;text-underline-offset:2px}
.dxfp-empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--dsw-alias-label-secondary,#adb2b8);font-size:12px;padding:16px;text-align:center}
.dxfp-embed{margin:10px 0;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#1b1b1c);font-size:12px;color:var(--dsw-alias-label-primary,#f2f4f7)}
.dxfp-embed-head{display:flex;align-items:center;gap:8px;padding:9px 12px}
.dxfp-embed .dxfp-name{max-width:40%}
.dxfp-embed .dxfp-body{border-top:0}
`;

    /* ------------------------------------------------------------------ */
    /* Scene canvas                                                        */
    /* ------------------------------------------------------------------ */

    const SceneCanvas = React.forwardRef(function SceneCanvas(props, ref) {
      const { path, height, visible, showTools = true, onHover } = props;
      const t = props.t || moduleLocale.t;
      const compareRef = useRef(null);
      compareRef.current = props.compare === undefined ? null : props.compare;
      const wrapRef = useRef(null);
      const canvasRef = useRef(null);
      const overlayRef = useRef(null);
      const rendererRef = useRef(null);
      const segmentsRef = useRef([]);
      const pendingRef = useRef([]);
      const liveRef = useRef(null);
      const selectedSegRef = useRef([]);
      const hoverSegRef = useRef(null);
      const badgeRef = useRef([]);
      const undoRef = useRef([]);
      const redoRef = useRef([]);
      const measuringRef = useRef(false);
      const measureModeRef = useRef('dist');
      const pendingEdgeRef = useRef(null);
      const lastClickRef = useRef(0);
      const selectionRef = useRef(null);
      const pressRef = useRef(null);
      const [zoomLabel, setZoomLabel] = useState('100%');
      const [pick, setPick] = useState(null);
      const [cursor, setCursor] = useState(null);
      const [snapKind, setSnapKind] = useState(null);
      const [liveMeasure, setLiveMeasure] = useState(null);
      const [measuring, setMeasuring] = useState(false);
      const [measureMode, setMeasureMode] = useState('dist');
      const [measureCount, setMeasureCount] = useState(0);
      const [selectedSeg, setSelectedSeg] = useState([]);
      const [undoDepth, setUndoDepth] = useState(0);
      const [redoDepth, setRedoDepth] = useState(0);
      const [measureCopied, setMeasureCopied] = useState(false);
      const [selection, setSelection] = useState(null);
      const [copied, setCopied] = useState(false);
      const themeRevision = useThemeRevision();
      const entry = useScene(path);

      const syncZoomLabel = useCallback(() => {
        const renderer = rendererRef.current;
        if (renderer === null || renderer.scene === null) return;
        const bbox = renderer.bbox();
        const native = Math.min(
          (renderer.width - 36) / Math.max(bbox[2] - bbox[0], 1e-6),
          (renderer.height - 36) / Math.max(bbox[3] - bbox[1], 1e-6),
        );
        const ratio = native > 0 ? (renderer.view.scale / native) * 100 : 100;
        setZoomLabel(`${Math.round(ratio)}%`);
      }, []);

      /** Measurement overlay lives on its own canvas above the drawing. */
      const drawOverlay = useCallback(() => {
        const renderer = rendererRef.current;
        const overlay = overlayRef.current;
        if (renderer === null || overlay === null || renderer.width === 0) return;
        const ctx = overlay.getContext('2d');
        const theme = themeColors();
        ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
        ctx.clearRect(0, 0, renderer.width, renderer.height);
        const segments = segmentsRef.current;
        const pending = Array.isArray(pendingRef.current) ? pendingRef.current : [];
        const live = liveRef.current;
        badgeRef.current = [];
        if (segments.length === 0 && pending.length === 0 && liveRef.current === null) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const SX = (p) => renderer.screenX(p.x);
        const SY = (p) => renderer.screenY(p.y);
        const strokePath = (points, close) => {
          if (!Array.isArray(points) || points.length === 0) return;
          ctx.beginPath();
          ctx.moveTo(SX(points[0]), SY(points[0]));
          for (let i = 1; i < points.length; i += 1) ctx.lineTo(SX(points[i]), SY(points[i]));
          if (close) ctx.closePath();
          ctx.stroke();
        };
        const fillDots = (points, radius) => {
          for (const point of points) {
            ctx.beginPath();
            ctx.arc(SX(point), SY(point), radius, 0, Math.PI * 2);
            ctx.fill();
          }
        };
        for (let index = 0; index < segments.length; index += 1) {
          const entry = segments[index];
          const isSelected = selectedSegRef.current.indexOf(index) !== -1;
          const isHovered = !isSelected && index === hoverSegRef.current;
          ctx.setLineDash(isSelected || isHovered ? [] : [6, 4]);
          ctx.strokeStyle = isSelected ? theme.error : theme.warn;
          ctx.lineWidth = isSelected ? 2.4 : isHovered ? 2.2 : 1.5;
          ctx.fillStyle = isSelected ? theme.error : theme.warn;
          const kind = entry.kind || 'dist';
          let label = entry.label || '';
          let bx = SX(entry.a);
          let by = SY(entry.a);
          let cx = SX(entry.b);
          let cy = SY(entry.b);
          if (kind === 'dist') {
            strokePath([entry.a, entry.b], false);
            ctx.setLineDash([]);
            fillDots([entry.a, entry.b], 3.5);
            label = label || `Δx ${fmtNumber(entry.dx)}  Δy ${fmtNumber(entry.dy)}  d ${fmtNumber(entry.d)}  ∠ ${fmtNumber(entry.angle, 1)}°`;
            bx = (bx + cx) / 2;
            by = (by + cy) / 2 - 14;
          } else if (kind === 'gap') {
            ctx.lineWidth = isSelected ? 2 : 1.2;
            strokePath([entry.s1.a, entry.s1.b], false);
            strokePath([entry.s2.a, entry.s2.b], false);
            ctx.setLineDash([3, 3]);
            strokePath([entry.a, entry.b], false);
            ctx.setLineDash([]);
            fillDots([entry.a, entry.b], 3);
            label = label || `间距 ${fmtNumber(entry.d)}`;
            bx = (bx + cx) / 2;
            by = (by + cy) / 2 - 14;
          } else if (kind === 'angle') {
            const vertex = entry.pts[0];
            const armA = entry.pts[1];
            const armB = entry.pts[2];
            ctx.setLineDash([5, 4]);
            strokePath([vertex, armA], false);
            strokePath([vertex, armB], false);
            ctx.setLineDash([]);
            fillDots([vertex, armA, armB], 3);
            const radius = 20;
            const start = Math.atan2(SY(armA) - SY(vertex), SX(armA) - SX(vertex));
            const end = Math.atan2(SY(armB) - SY(vertex), SX(armB) - SX(vertex));
            ctx.beginPath();
            const sweep = (end - start + Math.PI * 2) % (Math.PI * 2);
            ctx.arc(SX(vertex), SY(vertex), radius, start, start + sweep, sweep > Math.PI * 2 - 0.02 ? true : false);
            ctx.stroke();
            label = label || `∠ ${fmtNumber(entry.d, 1)}°`;
            const midAngle = start + sweep / 2;
            bx = SX(vertex) + Math.cos(midAngle) * (radius + 16);
            by = SY(vertex) + Math.sin(midAngle) * (radius + 16);
          } else if (kind === 'area') {
            strokePath(entry.pts, true);
            ctx.save();
            ctx.globalAlpha = 0.08;
            ctx.beginPath();
            ctx.moveTo(SX(entry.pts[0]), SY(entry.pts[0]));
            for (let i = 1; i < entry.pts.length; i += 1) ctx.lineTo(SX(entry.pts[i]), SY(entry.pts[i]));
            ctx.closePath();
            ctx.fillStyle = isSelected ? theme.error : theme.warn;
            ctx.fill();
            ctx.restore();
            fillDots(entry.pts, 3);
            label = label || `面积 ${fmtNumber(entry.d)}`;
            const centroid = centroidOf(entry.pts);
            bx = SX(centroid);
            by = SY(centroid) - 12;
          } else if (kind === 'chain') {
            strokePath(entry.pts, false);
            fillDots(entry.pts, 3);
            label = label || `总长 ${fmtNumber(entry.d)}`;
            const last = entry.pts[entry.pts.length - 1];
            bx = SX(last);
            by = SY(last) - 14;
          }
          const box = drawBadge(ctx, bx, by, label, theme);
          badgeRef.current.push({ x: box.x, y: box.y, width: box.width, height: box.height, index });
        }
        const mode = measureModeRef.current;
        if (pending.length > 0) {
          ctx.save();
          ctx.strokeStyle = theme.warn;
          ctx.lineWidth = 1.4;
          for (const point of pending) {
            const px = SX(point);
            const py = SY(point);
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(px - 8, py);
            ctx.lineTo(px + 8, py);
            ctx.moveTo(px, py - 8);
            ctx.lineTo(px, py + 8);
            ctx.stroke();
          }
          ctx.restore();
          if (mode === 'area' && pending.length > 1) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = theme.warn;
            ctx.lineWidth = 1.2;
            strokePath(pending, pending.length > 2);
            ctx.restore();
          } else if (mode === 'chain' && pending.length > 1) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = theme.warn;
            ctx.lineWidth = 1.2;
            strokePath(pending, false);
            ctx.restore();
          }
        }
        if (!measuringRef.current || live === null) {
          ctx.restore();
          return;
        }
        const liveX = SX(live);
        const liveY = SY(live);
        drawSnapMarker(ctx, liveX, liveY, live.kind, theme);
        if (mode === 'dist' && pending.length === 1) {
          const start = pending[0];
          const dx = live.x - start.x;
          const dy = live.y - start.y;
          const distance = Math.hypot(dx, dy);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = theme.warn;
          ctx.lineWidth = 1.2;
          strokePath([start, live], false);
          ctx.restore();
          const label = 'd ' + fmtNumber(distance) + '  ∠ ' + fmtNumber(headingDegrees(dx, dy), 1) + '°  Δx ' + fmtNumber(dx) + '  Δy ' + fmtNumber(dy);
          drawBadge(ctx, liveX, liveY - 26, label, theme);
        } else if (mode === 'gap' && pending.length === 1) {
          const edge = pendingEdgeRef.current;
          if (edge !== null) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = theme.warn;
            ctx.lineWidth = 2;
            strokePath([edge.a, edge.b], false);
            ctx.restore();
          }
          const distance = distancePointToLine(live, edge || pending[0]);
          drawBadge(ctx, liveX, liveY - 26, '间距 ' + fmtNumber(distance));
        } else if (mode === 'angle' && pending.length === 1) {
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = theme.warn;
          ctx.lineWidth = 1.2;
          strokePath([pending[0], live], false);
          ctx.restore();
          drawBadge(ctx, liveX, liveY - 26, t('anglePickFirstArm'));
        } else if (mode === 'angle' && pending.length === 2) {
          const a0 = Math.atan2(SY(pending[1]) - SY(pending[0]), SX(pending[1]) - SX(pending[0]));
          const a1 = Math.atan2(liveY - SY(pending[0]), liveX - SX(pending[0]));
          let delta = (a1 - a0) % (Math.PI * 2);
          if (delta < 0) delta += Math.PI * 2;
          if (delta > Math.PI) delta = Math.PI * 2 - delta;
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = theme.warn;
          ctx.lineWidth = 1.2;
          strokePath([pending[0], pending[1]], false);
          strokePath([pending[0], live], false);
          ctx.restore();
          drawBadge(ctx, liveX, liveY - 26, `∠ ${fmtNumber((delta * 180) / Math.PI, 1)}°`);
        } else if (mode === 'area' && pending.length >= 2) {
          const polygon = pending.concat([live]);
          const area = Math.abs(polygonArea(polygon));
          drawBadge(ctx, liveX, liveY - 26, `面积 ${fmtNumber(area)}`);
        } else if (mode === 'chain' && pending.length >= 1) {
          const polyline = pending.concat([live]);
          let total = 0;
          for (let i = 1; i < polyline.length; i += 1) total += Math.hypot(polyline[i].x - polyline[i - 1].x, polyline[i].y - polyline[i - 1].y);
          drawBadge(ctx, liveX, liveY - 26, `总长 ${fmtNumber(total)}`);
        }
        ctx.restore();
        const compare = compareRef.current;
        if (compare !== null) {
          const paintDiff = (scene, flags, color, dash) => {
            if (scene === null || !Array.isArray(scene.items) || !Array.isArray(flags)) return;
            ctx.save();
            ctx.setLineDash(dash);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let index = 0; index < scene.items.length; index += 1) {
              if (flags[index] !== 1) continue;
              const item = scene.items[index];
              if (!Array.isArray(item)) continue;
              const kind = item[1];
              if (kind === 't' || kind === 'p') continue;
              const points = Array.isArray(item[3]) ? item[3] : [];
              if (points.length < 2) continue;
              ctx.moveTo(renderer.screenX(points[0][0]), renderer.screenY(points[0][1]));
              for (let at = 1; at < points.length; at += 1) {
                ctx.lineTo(renderer.screenX(points[at][0]), renderer.screenY(points[at][1]));
              }
              if (item[2] === 1) ctx.closePath();
            }
            ctx.stroke();
            ctx.restore();
          };
          paintDiff(compare.old, compare.removed, '#58a6ff', [5, 4]);
          paintDiff(compare.new, compare.added, '#ff6a5f', []);
        }
      }, []);

      const redraw = useCallback(() => {
        const renderer = rendererRef.current;
        if (renderer === null) return;
        renderer.draw();
        syncZoomLabel();
        drawOverlay();
      }, [syncZoomLabel, drawOverlay]);

      // Create the renderer once, keep it sized through a ResizeObserver.
      useEffect(() => {
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (canvas === null || wrap === null) return undefined;
        const renderer = new SceneRenderer(canvas);
        rendererRef.current = renderer;
        const observer = new ResizeObserver(() => {
          const rect = wrap.getBoundingClientRect();
          renderer.resize(rect.width, rect.height);
          const overlay = overlayRef.current;
          if (overlay !== null) {
            overlay.width = Math.round(renderer.width * renderer.dpr);
            overlay.height = Math.round(renderer.height * renderer.dpr);
            overlay.style.width = `${renderer.width}px`;
            overlay.style.height = `${renderer.height}px`;
          }
          if (renderer.scene !== null) renderer.fit();
          renderer.draw();
          syncZoomLabel();
          drawOverlay();
        });
        observer.observe(wrap);
        return () => {
          observer.disconnect();
          rendererRef.current = null;
        };
      }, [syncZoomLabel, drawOverlay]);

      // Feed the scene in when it arrives.
      useEffect(() => {
        const renderer = rendererRef.current;
        if (renderer === null) return;
        if (entry !== null && entry.status === 'ok') {
          renderer.setScene(entry.data);
          renderer.setSelected(-1);
          selectionRef.current = null;
          setSelection(null);
          segmentsRef.current = [];
          pendingRef.current = [];
          setMeasureCount(0);
          renderer.draw();
          syncZoomLabel();
          drawOverlay();
        }
      }, [entry, syncZoomLabel, drawOverlay]);

      useEffect(() => {
        const renderer = rendererRef.current;
        if (renderer === null || entry === null || entry.status !== 'ok') return;
        renderer.setVisible(visible === null || visible === undefined ? new Set(renderer.scene.layers.map((_l, index) => index)) : visible);
        renderer.draw();
      }, [visible, entry]);

      useEffect(() => {
        const renderer = rendererRef.current;
        if (renderer === null) return;
        renderer.draw();
        drawOverlay();
      }, [themeRevision]);

      useEffect(() => {
        const renderer = rendererRef.current;
        if (renderer === null) return;
        renderer.mute = props.compare === undefined || props.compare === null ? 1 : 0.22;
        renderer.draw();
        drawOverlay();
      }, [props.compare, drawOverlay]);

      React.useImperativeHandle(ref, () => ({
        zoom(factor) {
          const renderer = rendererRef.current;
          if (renderer === null) return;
          renderer.zoomAt(factor, renderer.width / 2, renderer.height / 2);
          redraw();
        },
        fit() {
          const renderer = rendererRef.current;
          if (renderer === null) return;
          renderer.fit();
          redraw();
        },
        renderer: () => rendererRef.current,
      }), [redraw]);

      // React attaches wheel listeners passively at the root, so preventDefault()
      // from an onWheel handler cannot stop the conversation from scrolling.
      // Attach a native non-passive listener instead: over the canvas, zoom wins.
      useEffect(() => {
        const el = canvasRef.current;
        if (el === null) return undefined;
        const onNativeWheel = (event) => {
          const renderer = rendererRef.current;
          if (renderer === null || renderer.scene === null) return;
          event.preventDefault();
          event.stopPropagation();
          const rect = el.getBoundingClientRect();
          const factor = Math.exp(-event.deltaY * 0.0016);
          renderer.zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top);
          redraw();
        };
        el.addEventListener('wheel', onNativeWheel, { passive: false });
        return () => el.removeEventListener('wheel', onNativeWheel);
      }, [redraw]);

      const shorten = (value, max) => {
        const text = String(value);
        return text.length > max ? `${text.slice(0, max - 1)}…` : text;
      };

      const applySelection = useCallback((next) => {
        selectionRef.current = next;
        setSelection(next);
      }, []);

      const clearSelection = useCallback(() => {
        selectionRef.current = null;
        setSelection(null);
        const renderer = rendererRef.current;
        if (renderer !== null && renderer.scene !== null) {
          renderer.setSelected(-1);
          renderer.draw();
        }
      }, []);

      const recordHistory = useCallback(() => {
        undoRef.current.push(segmentsRef.current);
        if (undoRef.current.length > 100) undoRef.current.shift();
        redoRef.current = [];
        setUndoDepth(undoRef.current.length);
        setRedoDepth(0);
      }, []);

      const selectMeasureSegment = useCallback((index, additive) => {
        const current = selectedSegRef.current;
        const next = additive
          ? (current.indexOf(index) === -1
            ? current.concat([index])
            : current.filter((item) => item !== index))
          : [index];
        selectedSegRef.current = next;
        setSelectedSeg(next);
        drawOverlay();
      }, [drawOverlay]);

      const toggleMeasure = useCallback(() => {
        const next = !measuringRef.current;
        measuringRef.current = next;
        setMeasuring(next);
        selectedSegRef.current = [];
        hoverSegRef.current = null;
        if (canvasRef.current !== null) canvasRef.current.classList.remove('dxfp-hover-seg');
        setSelectedSeg([]);
        if (next) {
          pendingRef.current = [];
          pendingEdgeRef.current = null;
          liveRef.current = null;
          setSnapKind(null);
          setLiveMeasure(null);
          applySelection(null);
          const renderer = rendererRef.current;
          if (renderer !== null && renderer.scene !== null) {
            renderer.setSelected(-1);
            renderer.draw();
          }
        }
        drawOverlay();
      }, [drawOverlay, applySelection]);

      const clearMeasure = useCallback(() => {
        if (segmentsRef.current.length === 0 && pendingRef.current.length === 0) return;
        recordHistory();
        segmentsRef.current = [];
        pendingRef.current = [];
        pendingEdgeRef.current = null;
        liveRef.current = null;
        hoverSegRef.current = null;
        setSnapKind(null);
        setLiveMeasure(null);
        selectedSegRef.current = [];
        setSelectedSeg([]);
        setMeasureCount(0);
        drawOverlay();
      }, [drawOverlay, recordHistory]);

      const copyMeasurements = useCallback(() => {
        const all = segmentsRef.current;
        const chosen = selectedSegRef.current;
        const segments = chosen.length === 0
          ? all
          : chosen.slice().sort((a, b) => a - b).map((index) => all[index]).filter((segment) => segment !== undefined);
        if (segments.length === 0) return;
        const lines = segments.map((segment) => segment.label || `Δx ${fmtNumber(segment.dx)}  Δy ${fmtNumber(segment.dy)}  d ${fmtNumber(segment.d)}  ∠ ${fmtNumber(segment.angle, 1)}°`);
        const write = navigator.clipboard && navigator.clipboard.writeText
          ? navigator.clipboard.writeText(lines.join('\n'))
          : Promise.reject(new Error('unavailable'));
        write
          .then(() => {
            setMeasureCopied(true);
            setTimeout(() => setMeasureCopied(false), 1600);
          })
          .catch(() => setMeasureCopied(false));
      }, []);

      const exportCsv = useCallback(() => {
        const all = segmentsRef.current;
        const chosen = selectedSegRef.current;
        const segments = chosen.length === 0
          ? all
          : chosen.slice().sort((a, b) => a - b).map((index) => all[index]).filter((segment) => segment !== undefined);
        if (segments.length === 0) return;
        const rows = ['kind,x1,y1,x2,y2,value,unit'];
        for (const segment of segments) {
          const unit = segment.kind === 'area' ? 'um2' : segment.kind === 'angle' ? 'deg' : 'um';
          rows.push([
            segment.kind,
            fmtNumber(segment.a.x),
            fmtNumber(segment.a.y),
            fmtNumber(segment.b.x),
            fmtNumber(segment.b.y),
            fmtNumber(segment.d, 4),
            unit,
          ].join(','));
        }
        saveTextFile('measurements.csv', rows.join('\r\n'));
      }, []);

      const undoMeasure = useCallback(() => {
        if (pendingRef.current.length > 0) {
          pendingRef.current = [];
          pendingEdgeRef.current = null;
          drawOverlay();
          return;
        }
        const stack = undoRef.current;
        if (stack.length === 0) return;
        redoRef.current.push(segmentsRef.current);
        const next = stack.pop();
        segmentsRef.current = next;
        setMeasureCount(next.length);
        setUndoDepth(stack.length);
        setRedoDepth(redoRef.current.length);
        hoverSegRef.current = null;
        selectedSegRef.current = [];
        setSelectedSeg([]);
        drawOverlay();
      }, [drawOverlay]);

      const redoMeasure = useCallback(() => {
        const stack = redoRef.current;
        if (stack.length === 0) return;
        undoRef.current.push(segmentsRef.current);
        const next = stack.pop();
        segmentsRef.current = next;
        setMeasureCount(next.length);
        setUndoDepth(undoRef.current.length);
        setRedoDepth(stack.length);
        hoverSegRef.current = null;
        selectedSegRef.current = [];
        setSelectedSeg([]);
        drawOverlay();
      }, [drawOverlay]);

      const deleteSelectedSegment = useCallback(() => {
        const chosen = selectedSegRef.current;
        if (chosen.length === 0) return;
        recordHistory();
        const next = segmentsRef.current.filter((_segment, position) => chosen.indexOf(position) === -1);
        segmentsRef.current = next;
        setMeasureCount(next.length);
        selectedSegRef.current = [];
        hoverSegRef.current = null;
        if (canvasRef.current !== null) canvasRef.current.classList.remove('dxfp-hover-seg');
        setSelectedSeg([]);
        drawOverlay();
      }, [drawOverlay, recordHistory]);

      const copySelection = useCallback(() => {
        const value = selectionRef.current;
        if (value === null) return;
        const parts = [`${value.kind} · ${value.layer}`];
        if (value.pos) parts.push(`X ${fmtNumber(value.pos.x)} Y ${fmtNumber(value.pos.y)}`);
        if (value.vertices !== undefined) parts.push(`${t('vertices')} ${value.vertices}`);
        if (value.closed !== undefined) parts.push(value.closed ? t('closedLabel') : t('openLabel'));
        if (value.extents !== undefined) parts.push(`${fmtNumber(value.extents.width)} × ${fmtNumber(value.extents.height)}`);
        if (value.text) parts.push(`"${value.text}"`);
        const write = navigator.clipboard && navigator.clipboard.writeText
          ? navigator.clipboard.writeText(parts.join(' · '))
          : Promise.reject(new Error('unavailable'));
        write
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          })
          .catch(() => setCopied(false));
      }, [t]);

      const commitEntry = useCallback((entry) => {
        recordHistory();
        segmentsRef.current = segmentsRef.current.concat([entry]);
        setMeasureCount(segmentsRef.current.length);
        selectedSegRef.current = [];
        setSelectedSeg([]);
      }, [recordHistory]);

      const finishMulti = useCallback((points, mode) => {
        const pts = points.slice();
        if (mode === 'area') {
          if (pts.length < 3) return;
          const area = Math.abs(polygonArea(pts));
          const centroid = centroidOf(pts);
          commitEntry({ kind: 'area', a: pts[0], b: centroid, pts, d: area, label: `${t('areaLabel')} ${fmtNumber(area)}` });
        } else if (mode === 'chain') {
          if (pts.length < 2) return;
          let total = 0;
          for (let i = 1; i < pts.length; i += 1) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          commitEntry({ kind: 'chain', a: pts[0], b: pts[pts.length - 1], pts, d: total, label: `${t('chainLabel')} ${fmtNumber(total)}` });
        }
        pendingRef.current = [];
        pendingEdgeRef.current = null;
        drawOverlay();
      }, [commitEntry, drawOverlay, t]);

      const selectMeasureMode = useCallback((mode) => {
        measureModeRef.current = mode;
        setMeasureMode(mode);
        pendingRef.current = [];
        pendingEdgeRef.current = null;
        selectedSegRef.current = [];
        setSelectedSeg([]);
        setSnapKind(null);
        setLiveMeasure(null);
        drawOverlay();
      }, [drawOverlay]);

      const selectOrMeasure = useCallback((event) => {
        const renderer = rendererRef.current;
        const canvas = canvasRef.current;
        if (renderer === null || canvas === null || renderer.scene === null) return;
        const rect = canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        if (measuringRef.current) {
          const probe = renderer.worldAt(sx, sy);
          const scale = renderer.view.scale;
          const pickTolerance = 7 / scale;
          const badgeHit = badgeRef.current.find(
            (box) => sx >= box.x && sx <= box.x + box.width && sy >= box.y && sy <= box.y + box.height,
          );
          if (badgeHit !== undefined) {
            selectMeasureSegment(badgeHit.index, event.ctrlKey || event.metaKey);
            return;
          }
          if (event.altKey) {
            let picked = null;
            for (let index = 0; index < segmentsRef.current.length; index += 1) {
              const segment = segmentsRef.current[index];
              const distance = distanceToSegment(probe.x, probe.y, segment.a.x, segment.a.y, segment.b.x, segment.b.y);
              if (distance <= pickTolerance && (picked === null || distance < picked.distance)) {
                picked = { index, distance };
              }
            }
            if (picked !== null) {
              selectMeasureSegment(picked.index, event.ctrlKey || event.metaKey);
              return;
            }
          }
          const mode = measureModeRef.current;
          const snap = renderer.snapPoint(probe, 9 / scale);
          const world = snap === null ? probe : { x: snap.x, y: snap.y };
          const now = Date.now();
          const doubleClick = now - lastClickRef.current < 350;
          lastClickRef.current = now;
          liveRef.current = null;
          setSnapKind(null);
          setLiveMeasure(null);
          const pending = pendingRef.current;

          if (mode === 'gap') {
            const edge = renderer.nearestEdge(probe, 10 / scale);
            if (pending.length === 0) {
              if (edge !== null) {
                pendingEdgeRef.current = edge;
                pendingRef.current = [{ x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 }];
              }
            } else if (edge !== null && pendingEdgeRef.current !== null) {
              const pair = closestPointsBetweenSegments(pendingEdgeRef.current, edge);
              commitEntry({
                kind: 'gap',
                s1: pendingEdgeRef.current,
                s2: edge,
                a: pair.p1,
                b: pair.p2,
                d: pair.distance,
                label: `${t('gapLabel')} ${fmtNumber(pair.distance)}`,
              });
              pendingRef.current = [];
              pendingEdgeRef.current = null;
            }
            drawOverlay();
            return;
          }

          if (mode === 'angle') {
            if (pending.length === 0) {
              pendingRef.current = [world];
            } else if (pending.length === 1) {
              pendingRef.current = [pending[0], world];
            } else {
              const vertex = pending[0];
              const armA = pending[1];
              const armB = world;
              const a1 = Math.atan2(armA.y - vertex.y, armA.x - vertex.x);
              const a2 = Math.atan2(armB.y - vertex.y, armB.x - vertex.x);
              let delta = Math.abs(a2 - a1);
              if (delta > Math.PI) delta = Math.PI * 2 - delta;
              const degrees = (delta * 180) / Math.PI;
              commitEntry({ kind: 'angle', pts: [vertex, armA, armB], a: armA, b: armB, d: degrees, label: `∠ ${fmtNumber(degrees, 1)}°` });
              pendingRef.current = [];
            }
            drawOverlay();
            return;
          }

          if (mode === 'area' || mode === 'chain') {
            if (mode === 'area' && pending.length >= 3) {
              const firstX = renderer.screenX(pending[0].x);
              const firstY = renderer.screenY(pending[0].y);
              if (Math.hypot(sx - firstX, sy - firstY) <= 12) {
                finishMulti(pending, mode);
                return;
              }
            }
            const next = pending.concat([world]);
            pendingRef.current = next;
            if (doubleClick && next.length >= (mode === 'area' ? 3 : 2)) {
              finishMulti(next, mode);
              return;
            }
            drawOverlay();
            return;
          }

          // Distance tool: two clicks.
          if (pending.length === 0) {
            selectedSegRef.current = [];
            setSelectedSeg([]);
            pendingRef.current = [world];
          } else {
            const a = pending[0];
            const dx = world.x - a.x;
            const dy = world.y - a.y;
            commitEntry({
              kind: 'dist',
              a,
              b: world,
              dx,
              dy,
              d: Math.hypot(dx, dy),
              angle: headingDegrees(dx, dy),
            });
            pendingRef.current = [];
          }
          drawOverlay();
          return;
        }
        const hit = renderer.hitTest(sx, sy, 7);
        renderer.setSelected(hit === null ? -1 : hit.item);
        applySelection(hit === null ? null : describeHit(renderer, hit));
        renderer.draw();
      }, [drawOverlay, applySelection, recordHistory, selectMeasureSegment, commitEntry, finishMulti, t]);

      useEffect(() => {
        const onKey = (event) => {
          if (!measuringRef.current) return;
          const target = event.target;
          if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
          const mod = event.ctrlKey || event.metaKey;
          if (mod && (event.key === 'z' || event.key === 'Z')) {
            event.preventDefault();
            event.stopPropagation();
            if (event.shiftKey) redoMeasure();
            else undoMeasure();
            return;
          }
          if (mod && (event.key === 'y' || event.key === 'Y')) {
            event.preventDefault();
            event.stopPropagation();
            redoMeasure();
            return;
          }
          if ((event.key === 'Delete' || event.key === 'Backspace') && selectedSegRef.current.length > 0) {
            event.preventDefault();
            event.stopPropagation();
            deleteSelectedSegment();
            return;
          }
          if (event.key === 'Enter') {
            const mode = measureModeRef.current;
            if ((mode === 'area' || mode === 'chain') && pendingRef.current.length > 1) {
              event.preventDefault();
              event.stopPropagation();
              finishMulti(pendingRef.current, mode);
            }
          }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, [undoMeasure, redoMeasure, deleteSelectedSegment, finishMulti]);

      useEffect(() => {
        const onKey = (event) => {
          if (event.key !== 'Escape') return;
          if (document.querySelector('.dxfp-overlay') !== null) return;
          if (measuringRef.current) {
            if (selectedSegRef.current.length > 0) {
              selectedSegRef.current = [];
              setSelectedSeg([]);
              drawOverlay();
              event.stopPropagation();
              return;
            }
            measuringRef.current = false;
            setMeasuring(false);
            pendingRef.current = [];
            pendingEdgeRef.current = null;
            liveRef.current = null;
            setSnapKind(null);
            setLiveMeasure(null);
            drawOverlay();
            event.stopPropagation();
            return;
          }
          if (selectionRef.current !== null) clearSelection();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, [drawOverlay, clearSelection]);

      const drag = useRef(null);

      const onPointerDown = useCallback((event) => {
        if (event.button === 1) {
          // Middle button pans; the left button is reserved for picking and
          // measuring, so a click never moves the drawing by accident.
          event.preventDefault();
          const renderer = rendererRef.current;
          if (renderer === null) return;
          pressRef.current = null;
          drag.current = { x: event.clientX, y: event.clientY, cx: renderer.view.cx, cy: renderer.view.cy };
          canvasRef.current.classList.add('dragging');
          canvasRef.current.setPointerCapture(event.pointerId);
          renderer.draw();
          return;
        }
        if (event.button !== 0) return;
        pressRef.current = { x: event.clientX, y: event.clientY };
      }, []);

      const onPointerMove = useCallback((event) => {
        const renderer = rendererRef.current;
        if (renderer === null || renderer.scene === null) return;
        const rect = canvasRef.current.getBoundingClientRect();
        if (drag.current !== null) {
          renderer.view.cx = drag.current.cx - (event.clientX - drag.current.x) / renderer.view.scale;
          renderer.view.cy = drag.current.cy + (event.clientY - drag.current.y) / renderer.view.scale;
          renderer.draw();
          drawOverlay();
          return;
        }
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        if (measuringRef.current) {
          const raw = renderer.worldAt(sx, sy);
          const pickTolerance = 7 / renderer.view.scale;
          let hoverIndex = null;
          const badgeHit = badgeRef.current.find(
            (box) => sx >= box.x && sx <= box.x + box.width && sy >= box.y && sy <= box.y + box.height,
          );
          if (badgeHit !== undefined) {
            hoverIndex = badgeHit.index;
          } else if (event.altKey) {
            for (let index = 0; index < segmentsRef.current.length; index += 1) {
              const segment = segmentsRef.current[index];
              const distance = distanceToSegment(raw.x, raw.y, segment.a.x, segment.a.y, segment.b.x, segment.b.y);
              if (distance <= pickTolerance) {
                hoverIndex = index;
                break;
              }
            }
          }
          hoverSegRef.current = hoverIndex;
          if (canvasRef.current !== null) canvasRef.current.classList.toggle('dxfp-hover-seg', hoverIndex !== null);
          const snap = renderer.snapPoint(raw, 9 / renderer.view.scale);
          const world = snap === null ? { x: raw.x, y: raw.y } : { x: snap.x, y: snap.y };
          liveRef.current = { x: world.x, y: world.y, kind: snap === null ? null : snap.kind };
          setSnapKind(snap === null ? null : snap.kind);
          setCursor({ x: world.x, y: world.y });
          setPick(null);
          renderer.setHover(null);
          const start = pendingRef.current;
          const mode = measureModeRef.current;
          if (mode === 'dist') {
            if (start.length === 0) {
              setLiveMeasure(null);
            } else {
              const dx = world.x - start[0].x;
              const dy = world.y - start[0].y;
              const d = Math.hypot(dx, dy);
              const angle = headingDegrees(dx, dy);
              setLiveMeasure({ d, angle, text: `d ${fmtNumber(d)}  ∠ ${fmtNumber(angle, 1)}°` });
            }
          } else if (mode === 'angle') {
            if (start.length === 0) setLiveMeasure({ text: t('anglePickVertex') });
            else if (start.length === 1) setLiveMeasure({ text: t('anglePickArmA') });
            else setLiveMeasure({ text: `∠ ${fmtNumber(angleBetween(start[0], start[1], world), 1)}°` });
          } else if (mode === 'gap') {
            setLiveMeasure({ text: start.length === 0 ? t('gapHint') : t('gapPickSecond') });
          } else if (mode === 'area') {
            if (start.length >= 2) setLiveMeasure({ text: `${t('areaLabel')} ${fmtNumber(polygonArea(start.concat([world])))}` });
            else setLiveMeasure({ text: t('areaHint') });
          } else if (mode === 'chain') {
            if (start.length === 0) {
              setLiveMeasure({ text: t('chainHint') });
            } else {
              let total = 0;
              for (let index = 1; index < start.length; index += 1) {
                total += Math.hypot(start[index].x - start[index - 1].x, start[index].y - start[index - 1].y);
              }
              total += Math.hypot(world.x - start[start.length - 1].x, world.y - start[start.length - 1].y);
              setLiveMeasure({ text: `${t('chainLabel')} ${fmtNumber(total)}` });
            }
          }
          renderer.draw();
          drawOverlay();
          return;
        }
        const world = renderer.worldAt(sx, sy);
        setCursor({ x: world.x, y: world.y });
        const hit = renderer.hitTest(sx, sy, 7);
        renderer.setHover(hit);
        renderer.draw();
        setPick(hit === null ? null : renderer.describe(hit.item));
      }, [drawOverlay]);

      const onPointerUp = useCallback((event) => {
        const start = pressRef.current;
        const wasDragging = drag.current !== null;
        pressRef.current = null;
        drag.current = null;
        if (canvasRef.current !== null) {
          canvasRef.current.classList.remove('dragging');
          try {
            canvasRef.current.releasePointerCapture(event.pointerId);
          } catch {
            // pointer already released
          }
        }
        if (wasDragging || start === null) return;
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4;
        if (!moved) selectOrMeasure(event);
      }, [selectOrMeasure]);

      const onPointerLeave = useCallback(() => {
        const renderer = rendererRef.current;
        setCursor(null);
        setSnapKind(null);
        setLiveMeasure(null);
        liveRef.current = null;
        hoverSegRef.current = null;
        if (canvasRef.current !== null) canvasRef.current.classList.remove('dxfp-hover-seg');
        if (renderer !== null) {
          renderer.setHover(null);
          renderer.draw();
        }
        setPick(null);
        drawOverlay();
      }, [drawOverlay]);

      const noPath = path === null || path === undefined;
      const failed = entry !== null && entry.status === 'error';
      const loading = !noPath && (entry === null || entry.status === 'loading');

      return h('div', { className: 'dxfp-canvaswrap', style: { height: `${height}px` } },
        h('div', { ref: wrapRef, style: { position: 'absolute', inset: 0 } },
          h('canvas', {
            ref: canvasRef,
            className: `dxfp-canvas${measuring ? ' dxfp-measuring' : ''}`,
            title: t('panHint'),
            onPointerDown,
            onMouseDown: (event) => { if (event.button === 1) event.preventDefault(); },
            onAuxClick: (event) => { if (event.button === 1) event.preventDefault(); },
            onPointerUp,
            onPointerMove,
            onPointerLeave,
          }),
          h('canvas', { ref: overlayRef, className: 'dxfp-overlay-canvas' }),
          loading ? h('div', { className: 'dxfp-skel' }, h('div', { className: 'dxfp-spin' }), h('div', null, t('loading'))) : null,
          failed ? h('div', { className: 'dxfp-empty' }, h('div', null, `${t('failed')}: ${entry.error}`)) : null,
          noPath ? h('div', { className: 'dxfp-empty' }, t('noPath')) : null,
          showTools && !loading && !failed && !noPath
            ? h('div', { className: 'dxfp-tools' },
                h('button', { type: 'button', className: 'dxfp-tool', title: t('zoomOut'), onClick: () => { const r = rendererRef.current; if (r) { r.zoomAt(1 / 1.35, r.width / 2, r.height / 2); redraw(); } } }, '\u2212'),
                h('span', { className: 'dxfp-zoom' }, zoomLabel),
                h('button', { type: 'button', className: 'dxfp-tool', title: t('zoomIn'), onClick: () => { const r = rendererRef.current; if (r) { r.zoomAt(1.35, r.width / 2, r.height / 2); redraw(); } } }, '+'),
                h('button', { type: 'button', className: 'dxfp-tool', title: t('fit'), onClick: () => { const r = rendererRef.current; if (r) { r.fit(); redraw(); } } }, '\u26f6'),
                h('button', { type: 'button', className: `dxfp-tool${measuring ? ' on' : ''}`, title: measuring ? t('measureOn') : t('measure'), onClick: toggleMeasure }, iconRuler()),
                h('button', { type: 'button', className: 'dxfp-tool', title: t('undoMeasure'), disabled: undoDepth === 0, onClick: undoMeasure }, '\u21b6'),
                h('button', { type: 'button', className: 'dxfp-tool', title: t('redoMeasure'), disabled: redoDepth === 0, onClick: redoMeasure }, '\u21b7'),
                selectedSeg.length > 0
                  ? h('button', { type: 'button', className: 'dxfp-tool danger', title: t('deleteMeasure'), onClick: deleteSelectedSegment }, '\u2715')
                  : null,
                h('button', { type: 'button', className: 'dxfp-tool', title: t('copyMeasure'), disabled: measureCount === 0, onClick: copyMeasurements }, measureCopied ? '\u2713' : iconCopy()),
                h('button', { type: 'button', className: 'dxfp-tool', title: t('exportCsv'), disabled: measureCount === 0, onClick: exportCsv }, 'CSV'),
                measureCount > 0
                  ? h('button', { type: 'button', className: 'dxfp-tool', title: t('clearMeasure'), onClick: clearMeasure }, '\u00d7')
                  : null,
              )
            : null,
          showTools && measuring && !loading && !failed && !noPath
            ? h('div', { className: 'dxfp-modes' },
                [['dist', t('modeDist')], ['gap', t('modeGap')], ['angle', t('modeAngle')], ['area', t('modeArea')], ['chain', t('modeChain')]].map(([mode, label]) =>
                  h('button', {
                    key: mode,
                    type: 'button',
                    className: `dxfp-mode${measureMode === mode ? ' on' : ''}`,
                    onClick: () => selectMeasureMode(mode),
                  }, label),
                ),
              )
            : null,
          selection !== null
            ? h('div', { className: 'dxfp-props' },
                h('div', { className: 'dxfp-props-head' },
                  h('i', { className: 'dxfp-dot', style: { background: selection.color } }),
                  h('b', null, selection.kind),
                  h('span', { className: 'dxfp-props-layer', title: selection.layer }, selection.layer),
                  h('button', { type: 'button', className: 'dxfp-props-x', title: t('close'), onClick: clearSelection }, '\u00d7'),
                ),
                selection.pos !== null && selection.pos !== undefined
                  ? row(t('position'), `X ${fmtNumber(selection.pos.x)}  Y ${fmtNumber(selection.pos.y)}`)
                  : null,
                selection.vertices !== undefined ? row(t('vertices'), String(selection.vertices)) : null,
                selection.closed !== undefined ? row(t('closedLabel'), selection.closed ? t('closedLabel') : t('openLabel')) : null,
                selection.extents !== undefined
                  ? row(t('extents'), `${fmtNumber(selection.extents.width)} \u00d7 ${fmtNumber(selection.extents.height)}`)
                  : null,
                selection.text ? row(t('textLabel'), shorten(selection.text, 26)) : null,
                h('div', { className: 'dxfp-props-foot' },
                  h('button', { type: 'button', className: 'dxfp-btn', onClick: copySelection }, copied ? t('copied') : t('copyProps')),
                ),
              )
            : null,
          !loading && !failed && !noPath
            ? h('div', { className: 'dxfp-read' },
                cursor === null ? h('span', null, t('hoverHint')) : h('span', null, `X ${fmtNumber(cursor.x)}  Y ${fmtNumber(cursor.y)}`),
                snapKind !== null ? h('span', { className: 'dxfp-snap' }, t(snapKind === 'vertex' ? 'snapVertex' : 'snapEdge')) : null,
                selectedSeg.length > 0 ? h('span', { className: 'dxfp-snap', title: t('deleteMeasure') }, `${t('measureSelected')} ${selectedSeg.length}`) : null,
                measuring && measureCount > 0 && selectedSeg.length === 0
                  ? h('span', { className: 'dxfp-hint' }, t('measurePickHint'))
                  : null,
                liveMeasure !== null ? h('span', { className: 'dxfp-snap' }, liveMeasure.text || (liveMeasure.d !== undefined ? 'd ' + fmtNumber(liveMeasure.d) + '  ∠ ' + fmtNumber(liveMeasure.angle, 1) + '°' : '')) : null,
                pick !== null ? h('span', { className: 'dxfp-pick' }, `${pick.kind} \u00b7 ${pick.layer}`) : null,
              )
            : null,
        ),
      );
    });

    /* ------------------------------------------------------------------ */
    /* Full-screen viewer                                                  */
    /* ------------------------------------------------------------------ */

    function Viewer(props) {
      const { path, meta, onClose } = props;
      const t = props.t || moduleLocale.t;
      const canvasRef = useRef(null);
      const entry = useScene(path);
      const [visible, setVisible] = useState(null);
      const [exportOpen, setExportOpen] = useState(false);
      const [exporting, setExporting] = useState(false);
      const [exportNote, setExportNote] = useState(null);
      const [colorMode, setColorMode] = useState(false);
      const [compareOpen, setCompareOpen] = useState(false);
      const [compareInput, setCompareInput] = useState('');
      const [compareName, setCompareName] = useState('');
      const [compareData, setCompareData] = useState(null);
      const [compareBusy, setCompareBusy] = useState(false);
      const [compareError, setCompareError] = useState(null);
      const [layerFilter, setLayerFilter] = useState('');
      const layers = entry !== null && entry.status === 'ok' && Array.isArray(entry.data.layers) ? entry.data.layers : [];

      useEffect(() => {
        if (visible !== null) return;
        if (layers.length > 0) setVisible(new Set(layers.map((_layer, index) => index)));
      }, [layers, visible]);

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, [onClose]);

      const toggleLayer = (index) => {
        setVisible((current) => {
          const next = new Set(current === null ? layers.map((_l, at) => at) : current);
          if (next.has(index)) next.delete(index);
          else next.add(index);
          return next;
        });
      };

      const download = () => {
        const renderer = canvasRef.current && canvasRef.current.renderer();
        const scene = entry && entry.data;
        if (!renderer || !scene) return;
        const scale = 2;
        const width = Math.max(renderer.width, 600);
        const height = Math.max(renderer.height, 400);
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = Math.round(width * scale);
        exportCanvas.height = Math.round(height * scale);
        const exportRenderer = new SceneRenderer(exportCanvas);
        exportRenderer.dpr = scale;
        exportRenderer.resize(width, height);
        exportRenderer.setScene(scene);
        exportRenderer.setVisible(visible === null ? new Set(layers.map((_l, index) => index)) : visible);
        exportRenderer.fit();
        // White sheet, drawing inks that read on paper.
        const ctx = exportCanvas.getContext('2d');
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
        const originalTheme = themeColors;
        void originalTheme;
        exportRenderer.draw = function drawOnPaper() {
          const context = exportCanvas.getContext('2d');
          context.setTransform(scale, 0, 0, scale, 0, 0);
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, width, height);
          if (this.scene === null || this.geo === null) return;
          context.lineCap = 'round';
          for (let layerIndex = 0; layerIndex < this.geo.buckets.length; layerIndex += 1) {
            if (!this.visible.has(layerIndex)) continue;
            const layer = this.scene.layers[layerIndex];
            const bucket = this.geo.buckets[layerIndex];
            const rgb = parseColor(layer ? layer.color : '#cccccc') || [90, 90, 90];
            let ink = toRgb(mix(rgb, 25, 0.55));
            if (luminance(ink) > 0.86) ink = 'rgb(70, 70, 74)';
            context.strokeStyle = ink;
            context.lineWidth = 1.1;
            context.beginPath();
            const segs = bucket.segs;
            for (let index = 0; index < segs.length; index += 4) {
              context.moveTo(this.screenX(segs[index]), this.screenY(segs[index + 1]));
              context.lineTo(this.screenX(segs[index + 2]), this.screenY(segs[index + 3]));
            }
            context.stroke();
            for (const text of bucket.texts) {
              const size = Math.max(text.height * this.view.scale, 5);
              context.save();
              context.translate(this.screenX(text.x), this.screenY(text.y));
              context.rotate((-(text.rotation || 0) * Math.PI) / 180);
              context.fillStyle = ink;
              context.font = `${size.toFixed(2)}px "Segoe UI", system-ui, sans-serif`;
              context.fillText(String(text.text || ''), 0, 0);
              context.restore();
            }
          }
        };
        exportRenderer.draw();
        const link = document.createElement('a');
        const name = (meta && meta.name ? meta.name : 'dxf-preview').replace(/\.dxf$/i, '');
        link.download = `${name}.png`;
        link.href = exportCanvas.toDataURL('image/png');
        link.click();
      };

      useEffect(() => {
        if (!exportOpen) return undefined;
        const onDown = (event) => {
          const node = event.target;
          if (node && typeof node.closest === 'function' && node.closest('.dxfp-menu')) return;
          setExportOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
      }, [exportOpen]);

      /** Vector / paper export through the host route (SVG or PDF). */
      const exportFile = (format) => {
        if (path === null) return;
        setExportOpen(false);
        setExporting(true);
        setExportNote(null);
        const query = new URLSearchParams({
          path,
          format,
          page: 'a4',
          orient: 'landscape',
          mode: colorMode ? 'color' : 'mono',
          margin: '10',
        });
        fetch(`/dxf-preview/export?${query.toString()}`, { credentials: 'same-origin' })
          .then(async (response) => {
            if (!response.ok) {
              let message = `HTTP ${response.status}`;
              try {
                const data = await response.json();
                if (data && data.error) message = `${data.error.code}: ${data.error.message}`;
              } catch (error) {
                void error;
              }
              throw new Error(message);
            }
            const blob = await response.blob();
            const disposition = response.headers.get('content-disposition') || '';
            const match = /filename="([^"]+)"/.exec(disposition);
            const anchor = document.createElement('a');
            anchor.href = URL.createObjectURL(blob);
            anchor.download = match ? match[1] : `${name}.${format}`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(anchor.href), 5000);
            const warning = response.headers.get('x-dxf-preview-warnings');
            if (warning) setExportNote(decodeURIComponent(warning));
          })
          .catch((error) => setExportNote(String((error && error.message) || error)))
          .finally(() => setExporting(false));
      };

      const runCompare = () => {
        if (path === null) return;
        const other = compareInput.trim();
        if (other === '') return;
        setCompareBusy(true);
        setCompareError(null);
        const query = new URLSearchParams({ old: path, new: other });
        fetch(`/dxf-preview/compare?${query.toString()}`, { credentials: 'same-origin' })
          .then(async (response) => {
            const body = await response.json().catch(() => null);
            if (!response.ok || body === null || body.ok !== true) {
              const detail = body && body.error ? `${body.error.code}: ${body.error.message}` : `HTTP ${response.status}`;
              throw new Error(detail);
            }
            setCompareData(body);
            setCompareName(other.replace(/^.*[\\/]/, ''));
            setCompareOpen(false);
          })
          .catch((error) => setCompareError(String((error && error.message) || error)))
          .finally(() => setCompareBusy(false));
      };

      const exitCompare = () => {
        setCompareData(null);
        setCompareError(null);
      };

      const info = meta || (entry && entry.status === 'ok' ? entry.data : null);
      const name = info && info.name ? info.name : path ? path.replace(/^.*[\\/]/, '') : '';

      return h('div', { className: 'dxfp-overlay', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose(); } },
        h('div', { className: 'dxfp-panel' },
          h('div', { className: 'dxfp-top' },
            h('div', { className: 'dxfp-ico' }, iconDocument()),
            h('div', { className: 'dxfp-name', title: path || '' }, name),
            h('div', { className: 'dxfp-sub' },
              info && info.bbox ? `${fmtNumber(info.bbox.width)} \u00d7 ${fmtNumber(info.bbox.height)} ${info.units || ''}` : '',
            ),
            h('div', { className: 'dxfp-spacer' }),
            h('div', { className: 'dxfp-menu' },
              h('button', {
                type: 'button',
                className: `dxfp-btn${exportOpen ? ' on' : ''}`,
                onClick: () => setExportOpen((value) => !value),
                disabled: exporting,
                title: t('export'),
              }, iconDownload(), exporting ? t('exporting') : t('export'), iconChevron(exportOpen)),
              exportOpen
                ? h('div', { className: 'dxfp-pop' },
                    h('button', { type: 'button', className: 'dxfp-popitem', onClick: () => { setExportOpen(false); download(); } }, t('exportPng')),
                    h('button', { type: 'button', className: 'dxfp-popitem', onClick: () => exportFile('svg') }, t('exportSvg')),
                    h('button', { type: 'button', className: 'dxfp-popitem', onClick: () => exportFile('pdf') }, t('exportPdf')),
                    h('label', { className: 'dxfp-popcheck' },
                      h('input', { type: 'checkbox', checked: colorMode, onChange: (event) => setColorMode(event.target.checked) }),
                      t('exportColor'),
                    ),
                  )
                : null,
            ),
            h('div', { className: 'dxfp-menu' },
              h('button', {
                type: 'button',
                className: `dxfp-btn${compareOpen || compareData !== null ? ' on' : ''}`,
                title: t('compare'),
                onClick: () => {
                  setCompareOpen((value) => !value);
                  setCompareError(null);
                },
              }, t('compare'), iconChevron(compareOpen)),
              compareOpen
                ? h('div', { className: 'dxfp-pop', style: { minWidth: '300px' } },
                    h('div', { className: 'dxfp-popnote' }, t('compareHint')),
                    h('input', {
                      className: 'dxfp-compare-input',
                      type: 'text',
                      value: compareInput,
                      placeholder: t('comparePlaceholder'),
                      onChange: (event) => setCompareInput(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') runCompare();
                      },
                    }),
                    compareError !== null ? h('div', { className: 'dxfp-popnote err' }, compareError) : null,
                    h('button', { type: 'button', className: 'dxfp-popitem', disabled: compareBusy, onClick: runCompare }, compareBusy ? t('loading') : t('compareRun')),
                  )
                : null,
            ),
            h('button', { type: 'button', className: 'dxfp-btn', onClick: onClose, title: t('close') }, iconClose()),
          ),
          exportNote !== null
            ? h('div', { className: 'dxfp-note' },
                h('span', { title: exportNote }, exportNote),
                h('button', { type: 'button', className: 'dxfp-note-x', onClick: () => setExportNote(null) }, '\u00d7'),
              )
            : null,
          compareData !== null
            ? h('div', { className: 'dxfp-legend' },
                h('span', { className: 'dxfp-lg added' }, `${t('added')} ${fmtNumber(compareData.stats.added, 0)}`),
                h('span', { className: 'dxfp-lg removed' }, `${t('removed')} ${fmtNumber(compareData.stats.removed, 0)}`),
                h('span', { className: 'dxfp-lg same' }, `${t('unchanged')} ${fmtNumber(compareData.stats.unchanged, 0)}`),
                h('span', { className: 'dxfp-lg file', title: compareName }, `${t('compareLegend')} ${compareName}`),
                h('button', { type: 'button', className: 'dxfp-note-x', onClick: exitCompare, title: t('compareExit') }, '\u00d7'),
              )
            : null,
          h('div', { className: 'dxfp-main' },
            h('div', { className: 'dxfp-side' },
              h('div', { className: 'dxfp-sec' },
                h('h4', null, t('layers')),
                layers.length > 0
                  ? h('input', {
                      className: 'dxfp-layerfilter',
                      type: 'search',
                      value: layerFilter,
                      placeholder: t('filterLayers'),
                      onChange: (event) => setLayerFilter(event.target.value),
                    })
                  : null,
                layers.length > 0
                  ? h('div', { className: 'dxfp-layer-actions' },
                      h('button', { type: 'button', onClick: () => setVisible(new Set(layers.map((_layer, index) => index))) }, t('showAll')),
                      h('button', { type: 'button', onClick: () => setVisible(new Set()) }, t('hideAll')),
                    )
                  : null,
                layers.length === 0 ? h('div', { className: 'dxfp-kv' }, h('b', null, t('loading'))) : null,
                layers
                  .map((layer, index) => ({ layer, index }))
                  .filter(({ layer }) => layer.name.toLowerCase().includes(layerFilter.trim().toLowerCase()))
                  .map(({ layer, index }) => h('div', { key: `${layer.name}-${index}`, className: 'dxfp-layer' },
                    h('label', { className: 'dxfp-layer-main' },
                      h('input', {
                        type: 'checkbox',
                        checked: visible === null ? true : visible.has(index),
                        onChange: () => toggleLayer(index),
                      }),
                      h('i', { className: 'dxfp-dot', style: { background: layer.color } }),
                      h('span', { title: layer.name }, layer.name),
                      h('em', null, String(layer.count)),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'dxfp-isolate',
                      title: t('isolate'),
                      onClick: () => setVisible(new Set([index])),
                    }, t('isolate')),
                  )),
              ),
              info !== null
                ? h('div', { className: 'dxfp-sec' },
                    h('h4', null, t('info')),
                    row(t('extents'), info.bbox ? `${fmtNumber(info.bbox.width)} \u00d7 ${fmtNumber(info.bbox.height)}` : '-'),
                    row(t('unitsLabel'), info.units || '-'),
                    row(t('entities'), fmtNumber(info.entities, 0)),
                    row(t('layerCount'), String(layers.length)),
                    row(t('version'), info.version || '-'),
                    row(t('fileSize'), fmtBytes(info.size)),
                  )
                : null,
            ),
            h(SceneCanvas, {
              ref: canvasRef,
              path,
              height: '100%',
              visible,
              compare: compareData === null ? null : { old: compareData.old, new: compareData.new, removed: compareData.removed, added: compareData.added },
              t,
            }),
          ),
        ),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Inline board (markdown fence)                                       */
    /* ------------------------------------------------------------------ */

    /** Accept `{"file": "..."}`, `{"path": "..."}` or a bare path line. */
    function parseFenceTarget(code) {
      const text = String(code || '').trim();
      if (text === '') return null;
      try {
        const parsed = JSON.parse(text);
        if (parsed !== null && typeof parsed === 'object') {
          const value = typeof parsed.file === 'string' ? parsed.file : typeof parsed.path === 'string' ? parsed.path : null;
          if (value !== null && value.trim() !== '') return value.trim();
        }
      } catch {
        // Not JSON: a bare path is the common case.
      }
      const line = text.split(/\r?\n/).map((part) => part.trim()).filter(Boolean)[0] || '';
      const unquoted = line.replace(/^["'](.*)["']$/, '$1');
      return unquoted !== '' ? unquoted : null;
    }

    /**
     * Markdown fence layer: a ```dxf-preview block carrying a DXF path renders
     * the board inline in the chat flow, at the outermost level of the reply.
     */
    function DxfFence(props) {
      const t = props.t || moduleLocale.t;
      const target = parseFenceTarget(props.code);
      const srcPath = target === null ? null : absolutePath(target, props.cwd);
      const [viewerOpen, setViewerOpen] = useState(false);
      const [copied, setCopied] = useState(false);
      const entry = useScene(srcPath);
      const scene = entry !== null && entry.status === 'ok' ? entry.data : null;
      const failure = entry !== null && entry.status === 'error' ? entry.error : null;

      if (target === null) return props.children === undefined ? null : props.children;

      const name = srcPath === null ? '' : srcPath.replace(/^.*[\\/]/, '');
      const meta = srcPath === null ? null : { path: srcPath, name };
      const summary = scene !== null && Array.isArray(scene.bbox) && Array.isArray(scene.layers)
        ? `${fmtNumber(scene.bbox[2] - scene.bbox[0])} \u00d7 ${fmtNumber(scene.bbox[3] - scene.bbox[1])} ${scene.units || ''} \u00b7 ${(scene.items || []).length} ${t('entities')} \u00b7 ${scene.layers.length} ${t('layerCount')}`
        : '';

      const copy = async () => {
        if (srcPath === null) return;
        try {
          await navigator.clipboard.writeText(srcPath);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      };

      return h('div', { className: 'dxfp-embed' },
        h('style', null, CSS),
        h('div', { className: 'dxfp-embed-head' },
          h('div', { className: 'dxfp-ico' }, iconDocument()),
          h('div', { className: 'dxfp-name', title: srcPath || '' }, name || t('title')),
          h('div', { className: 'dxfp-sub' }, failure !== null ? t('failed') : summary),
          h('div', { className: 'dxfp-spacer' }),
          h('button', { type: 'button', className: 'dxfp-btn', onClick: copy, title: srcPath || '' }, copied ? t('copied') : t('copyPath')),
          h('button', { type: 'button', className: 'dxfp-btn primary', onClick: () => setViewerOpen(true), disabled: srcPath === null }, iconExpand(), t('fullscreen')),
        ),
        h('div', { className: 'dxfp-body' },
          failure !== null
            ? h('div', { className: 'dxfp-err' },
                h('div', null,
                  iconClose(),
                  h('strong', { style: { marginLeft: 6 } }, t('failed')),
                  h('pre', null, String(failure)),
                  h('div', { style: { marginTop: 8 } },
                    h('button', { type: 'button', className: 'dxfp-btn', onClick: () => { if (srcPath !== null) { sceneEntries.delete(srcPath); notifyScene(srcPath); loadScene(srcPath); } } }, t('retry')),
                  ),
                ),
              )
            : h(SceneCanvas, { path: srcPath, height: 380 }),
        ),
        viewerOpen && srcPath !== null ? h(Viewer, { path: srcPath, meta, t, onClose: () => setViewerOpen(false) }) : null,
      );
    }

    function row(label, value) {
      return h('div', { className: 'dxfp-kv', key: label }, h('b', null, label), h('span', { title: String(value) }, String(value)));
    }

    function iconDocument() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' },
        h('path', { d: 'M4 1.75h5.3L13 5.6v8.65H4z' }),
        h('path', { d: 'M9.3 1.75V5.6H13' }),
        h('path', { d: 'M6 9h5M6 11.2h3.6' }),
      );
    }

    function iconDownload() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M8 2v7.2M5.2 6.6 8 9.4l2.8-2.8M3 12.4v1.6h10v-1.6' }),
      );
    }

    function iconClose() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' },
        h('path', { d: 'M4 4l8 8M12 4l-8 8' }),
      );
    }

    function iconExpand() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M9.5 3h3.5v3.5M6.5 13H3v-3.5M13 3 9 7M3 13l4-4' }),
      );
    }

    function iconChevron(open) {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', style: { transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .16s ease' } },
        h('path', { d: 'M4 6l4 4 4-4' }),
      );
    }

    function iconRuler() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M2.2 10.2l8-8 3.6 3.6-8 8z' }),
        h('path', { d: 'M5 7.4l1.4 1.4M7.2 5.2l1.4 1.4M9.4 3l1.4 1.4' }),
      );
    }

    function iconCopy() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('rect', { x: 5.2, y: 5.2, width: 8, height: 8, rx: 1.6 }),
        h('path', { d: 'M3.2 10.4V3.6A1.4 1.4 0 0 1 4.6 2.2h6.8' }),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Tool result extraction                                              */
    /* ------------------------------------------------------------------ */

    function readArg(block, key) {
      try {
        const args = block && block.args;
        if (args && typeof args.text === 'function') {
          const value = args.text(key);
          if (typeof value === 'string' && value !== '') return value;
        }
      } catch {
        // preparing arguments may be incomplete
      }
      const raw = (block && block.call && block.call.argsRaw) || (block && block.argsRaw) || '';
      if (typeof raw !== 'string' || raw === '') return null;
      try {
        const parsed = JSON.parse(raw);
        return parsed !== null && typeof parsed === 'object' && typeof parsed[key] === 'string' ? parsed[key] : null;
      } catch {
        return null;
      }
    }

    function resultText(block) {
      const content = block && Array.isArray(block.content) ? block.content : [];
      return content
        .filter((part) => part !== null && typeof part === 'object' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n')
        .trim();
    }

    function metaOf(block) {
      const meta = block && block.meta;
      return meta !== null && typeof meta === 'object' && typeof meta.path === 'string' ? meta : null;
    }

    /* ------------------------------------------------------------------ */
    /* Conversation card                                                   */
    /* ------------------------------------------------------------------ */

    function DxfPreviewRow(props) {
      const { block, phase } = props;
      const t = props.t || moduleLocale.t;
      const meta = metaOf(block);
      const argPath = readArg(block, 'file');
      const [open, setOpen] = useState(true);
      const [viewerOpen, setViewerOpen] = useState(false);
      const [copied, setCopied] = useState(false);
      const sourcePath = meta ? meta.path : argPath;
      const path = sourcePath === null ? null : absolutePath(sourcePath, props.cwd);

      const copyPath = useCallback(async () => {
        const value = meta ? meta.path : argPath;
        if (!value) return;
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }, [meta, argPath]);

      if (phase === 'preparing') {
        return h('div', { className: 'dxfp-card' },
          h('style', null, CSS),
          h('div', { className: 'dxfp-head', style: { cursor: 'default' } },
            h('div', { className: 'dxfp-ico' }, iconDocument()),
            h('div', { className: 'dxfp-name' }, t('title')),
            h('div', { className: 'dxfp-sub' }, ''),
            h('div', { className: 'dxfp-spacer' }),
            h('div', { className: 'dxfp-spin' }),
          ),
        );
      }

      const failed = block && block.isError === true;
      const text = failed ? resultText(block) : '';
      const summary = meta;

      return h('div', { className: 'dxfp-card' },
        h('style', null, CSS),
        h('div', { className: 'dxfp-head', onClick: () => setOpen((value) => !value) },
          h('div', { className: 'dxfp-ico' }, iconDocument()),
          h('div', { className: 'dxfp-name', title: path || '' }, meta && meta.name ? meta.name : path ? path.replace(/^.*[\\/]/, '') : t('title')),
          h('div', { className: 'dxfp-sub' },
            summary && summary.bbox
              ? `${fmtNumber(summary.bbox.width)} \u00d7 ${fmtNumber(summary.bbox.height)} ${summary.units || ''} \u00b7 ${summary.entities} ${t('entities')} \u00b7 ${(summary.layers || []).length} ${t('layerCount')}`
              : failed ? t('failed') : phase === 'start' ? t('loading') : '',
          ),
          h('div', { className: 'dxfp-spacer' }),
          h('div', { className: 'dxfp-chevron', style: { color: 'var(--dsw-alias-label-secondary,#adb2b8)', display: 'flex' } }, iconChevron(open)),
        ),
        !open ? null : failed
          ? h('div', { className: 'dxfp-err' },
              h('div', null,
                iconClose(),
                h('strong', { style: { marginLeft: 6 } }, t('failed')),
                text !== '' ? h('pre', null, text) : null,
                h('div', { style: { marginTop: 8 } },
                  h('button', { type: 'button', className: 'dxfp-btn', onClick: () => { if (path) { sceneEntries.delete(path); notifyScene(path); loadScene(path); } } }, t('retry')),
                ),
              ),
            )
          : h('div', null,
              h('div', { className: 'dxfp-body' }, h(SceneCanvas, { path, height: 288, t, showTools: true })),
              h('div', { className: 'dxfp-foot' },
                (summary && Array.isArray(summary.layers) ? summary.layers.slice(0, 6) : []).map((name, index) => h('span', { key: `${name}-${index}`, className: 'dxfp-chip' },
                  h('i', { className: 'dxfp-dot', style: { background: chipColor(meta, index) } }),
                  name,
                )),
                summary && summary.layers && summary.layers.length > 6
                  ? h('span', { className: 'dxfp-chip' }, `+${summary.layers.length - 6}`)
                  : null,
                h('div', { className: 'dxfp-spacer' }),
                h('button', { type: 'button', className: 'dxfp-btn', onClick: copyPath, title: path || '' }, copied ? t('copied') : t('copyPath')),
                h('button', { type: 'button', className: 'dxfp-btn primary', onClick: () => setViewerOpen(true), disabled: path === null }, iconExpand(), t('fullscreen')),
              ),
            ),
        viewerOpen && path !== null ? h(Viewer, { path, meta, t, onClose: () => setViewerOpen(false) }) : null,
      );
    }

    function chipColor(meta, index) {
      const entry = meta && Array.isArray(meta.layers) ? meta.layers[index] : null;
      const palette = ['#d9dde3', '#f97316', '#5d6470', '#6b7280', '#5686fe', '#22c55e'];
      return palette[index % palette.length];
    }

    /* ------------------------------------------------------------------ */
    /* Registration                                                        */
    /* ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          const tr = ctx.locale.bind(NS);
          moduleLocale.t = tr;
          ctx.effect(() => ctx.locale.register(NS, 'en', DICT_EN), 'dxf-preview: locale en');
          ctx.effect(() => ctx.locale.register(NS, 'zh', DICT_ZH), 'dxf-preview: locale zh');
        } catch (error) {
          // A missing locale service must not take the card down.
          console.warn('[dxf-preview] locale registration failed', error);
        }
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'dxf_preview',
          locale: NS,
        }, DxfPreviewRow));
        try {
          ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
            name: 'conversation.chat.markdown.fence',
            id: 'dxf-preview/fence',
            key: 'dxf-preview',
            locale: NS,
          }, DxfFence));
        } catch (error) {
          // The tool card must keep working even if the fence slot is absent.
          console.warn('[dxf-preview] fence registration failed', error);
        }
      },
    };
  },
});
