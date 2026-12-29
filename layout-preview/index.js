/**
 * Host half of the DXF preview plugin.
 *
 * Responsibilities:
 *  - `dxf_preview` tool: resolves a DXF path, extracts a compact vector scene
 *    through `scripts/scene.py` (ezdxf), and reports the summary to the model.
 *  - HTTP route `/dxf-preview/*`: serves the scene JSON the Client renders on
 *    a canvas. Scenes are cached by path + size + mtime.
 *
 * The Client half (client.js) draws the card and the full-screen viewer.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SCENE_SCRIPT = join(HERE, 'scripts', 'scene.py');
const GDS_SCENE_SCRIPT = join(HERE, 'scripts', 'gds_scene.py');
const EXPORT_SCRIPT = join(HERE, 'scripts', 'export.py');

const SCENE_EXTENSIONS = new Set(['.dxf', '.gds', '.oas']);

/** Pick the extractor for one path: GDSII/OASIS go through gdstk. */
function sceneScriptFor(absPath) {
  const ext = extname(absPath).toLowerCase();
  if (ext === '.gds' || ext === '.oas') return GDS_SCENE_SCRIPT;
  return SCENE_SCRIPT;
}

/** mtime of the extractor, folded into the scene cache key. */
function scriptStamp(script) {
  try {
    return statSync(script).mtimeMs;
  } catch {
    return 0;
  }
}

const ROUTE_PREFIX = '/dxf-preview';
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_ENTITIES = 200_000;
const SCENE_TIMEOUT_MS = 120_000;
const EXPORT_TIMEOUT_MS = 120_000;
const CACHE_LIMIT = 8;
const EXPORT_CACHE_LIMIT = 8;
const EXPORT_CACHE_BYTES = 64 * 1024 * 1024;
const EXPORT_CONCURRENCY = 2;

const LOG_FILE = join(tmpdir(), 'dxf-preview.log');

function log(message) {
  try {
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${message}\n`);
  } catch {
    // Diagnostics must never break the tool or the route.
  }
}

/** Python interpreters to try, in order. The first that imports ezdxf wins. */
const PYTHON_CANDIDATES = [
  process.env.DXF_PREVIEW_PYTHON,
  'D:\\Program Files\\Python39\\python.exe',
  'D:\\Program Files\\Python310\\python.exe',
  'D:\\Program Files\\Python311\\python.exe',
  'python',
  'python3',
  'py',
].filter((value) => typeof value === 'string' && value !== '');

/** Cache key: absolute path (plus the selected cell for GDS); value carries the stat + extractor signature and the payload. */
const sceneCache = new Map();

function cacheGet(key, absPath) {
  const hit = sceneCache.get(key);
  if (hit === undefined) return undefined;
  try {
    const stat = statSync(absPath);
    const stamp = scriptStamp(sceneScriptFor(absPath));
    if (stat.size === hit.size && stat.mtimeMs === hit.mtimeMs && stamp === hit.stamp) return hit;
  } catch {
    // Fall through: missing or unreadable, drop the entry.
  }
  sceneCache.delete(key);
  return undefined;
}

function cachePut(key, absPath, stat, payload) {
  sceneCache.set(key, { size: stat.size, mtimeMs: stat.mtimeMs, stamp: scriptStamp(sceneScriptFor(absPath)), payload });
  while (sceneCache.size > CACHE_LIMIT) {
    const oldest = sceneCache.keys().next().value;
    if (oldest === undefined) break;
    sceneCache.delete(oldest);
  }
}

function run(command, args, timeoutMs) {
  return new Promise((resolvePromise) => {
    let child;
    try {
      child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolvePromise({ code: -1, stdout: '', stderr: String(error && error.message) });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(result);
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // already gone
      }
      finish({ code: -1, stdout, stderr: `${stderr}\ntimed out after ${timeoutMs} ms` });
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => finish({ code: -1, stdout, stderr: `${stderr}\n${error && error.message}` }));
    child.on('close', (code) => finish({ code: code ?? -1, stdout, stderr }));
  });
}

let pythonProbe = null;

/**
 * Locate a Python interpreter that can import ezdxf (DXF) and, optionally,
 * gdstk (GDSII/OASIS). Probed once per process.
 */
async function findPython() {
  if (pythonProbe !== null) return pythonProbe;
  for (const candidate of PYTHON_CANDIDATES) {
    const probe = await run(candidate, ['-c', 'import ezdxf;print(ezdxf.__version__)'], 20_000);
    if (probe.code === 0 && probe.stdout.trim() !== '') {
      const gdstkProbe = await run(candidate, ['-c', 'import gdstk;print(gdstk.__version__)'], 20_000);
      const gdstk = gdstkProbe.code === 0 && gdstkProbe.stdout.trim() !== '' ? gdstkProbe.stdout.trim() : null;
      pythonProbe = { python: candidate, ezdxf: probe.stdout.trim(), gdstk };
      log(`python=${candidate} ezdxf=${pythonProbe.ezdxf} gdstk=${pythonProbe.gdstk ?? 'missing'}`);
      return pythonProbe;
    }
  }
  pythonProbe = {
    python: null,
    ezdxf: null,
    gdstk: null,
    error: 'no Python interpreter with ezdxf was found (pip install ezdxf, or set DXF_PREVIEW_PYTHON)',
  };
  log(pythonProbe.error);
  return pythonProbe;
}

function resolveInputPath(input) {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('file must be a non-empty path to a .dxf file');
  }
  let value = input.trim().replace(/^"(.*)"$/, '$1');
  if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
    value = join(homedir(), value.slice(1));
  }
  if (!isAbsolute(value)) value = resolve(process.cwd(), value);
  return value;
}

/** Extract (or reuse) the scene for one absolute DXF/GDS path. */
async function sceneFor(absPath, cell = null) {
  const key = cell === null ? absPath : `${absPath}\u0000${cell}`;
  const cached = cacheGet(key, absPath);
  if (cached !== undefined) return { ok: true, payload: cached.payload, cached: true };

  const probe = await findPython();
  if (probe.python === null) {
    return { ok: false, error: { code: 'python-missing', message: probe.error } };
  }
  const script = sceneScriptFor(absPath);
  if (script === GDS_SCENE_SCRIPT && probe.gdstk === null) {
    return {
      ok: false,
      error: {
        code: 'missing-gdstk',
        message: 'reading GDSII/OASIS needs the gdstk Python package (pip install gdstk)',
      },
    };
  }
  const args = [script, absPath, `--max-entities=${MAX_ENTITIES}`];
  if (cell !== null) args.push(`--cell=${cell}`);
  const result = await run(probe.python, args, SCENE_TIMEOUT_MS);
  const stdout = result.stdout.trim();
  if (stdout === '') {
    return {
      ok: false,
      error: {
        code: 'render-failed',
        message: `the renderer produced no output (exit ${result.code}) ${result.stderr.trim().slice(0, 400)}`,
      },
    };
  }
  let payload;
  try {
    payload = JSON.parse(stdout);
  } catch (error) {
    return {
      ok: false,
      error: { code: 'render-failed', message: `the renderer returned invalid JSON: ${stdout.slice(0, 200)}` },
    };
  }
  if (payload === null || typeof payload !== 'object' || payload.ok !== true) {
    const failure = payload && typeof payload === 'object' ? payload.error : null;
    return {
      ok: false,
      error: {
        code: (failure && failure.code) || 'render-failed',
        message: (failure && failure.message) || 'the renderer refused this file',
      },
    };
  }
  cachePut(key, absPath, statSync(absPath), payload);
  return { ok: true, payload, cached: false };
}

/** A geometry-only signature, precise to 1 nm, per rendered item. */
function itemSignature(item) {
  if (!Array.isArray(item)) return '?';
  const layer = Number.isInteger(item[0]) ? item[0] : -1;
  const kind = typeof item[1] === 'string' ? item[1] : '?';
  const point = (value) => Math.round(Number(value) * 1000) / 1000;
  if (kind === 't') {
    const anchor = Array.isArray(item[3]) ? item[3] : [0, 0];
    const text = String(item[5] ?? '').replace(/\|/g, '\\|');
    return `t|${layer}|${point(anchor[0])}|${point(anchor[1])}|${point(item[2])}|${point(item[4])}|${text}`;
  }
  if (kind === 'p') {
    const anchor = Array.isArray(item[2]) ? item[2] : [0, 0];
    return `p|${layer}|${point(anchor[0])}|${point(anchor[1])}`;
  }
  const closed = item[2] === 1 ? 1 : 0;
  const points = Array.isArray(item[3]) ? item[3] : [];
  const coords = [];
  for (const vertex of points) {
    if (!Array.isArray(vertex)) continue;
    coords.push(point(vertex[0]), point(vertex[1]));
  }
  return `${kind}|${layer}|${closed}|${coords.join(',')}`;
}

/** Mark each item as unchanged (0), removed (1, only for `before`) or added (1, only for `after`). */
function diffItems(before, after) {
  const counts = new Map();
  for (const item of before) {
    const key = itemSignature(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const added = [];
  let addedCount = 0;
  for (const item of after) {
    const key = itemSignature(item);
    const left = counts.get(key) ?? 0;
    if (left > 0) {
      counts.set(key, left - 1);
      added.push(0);
    } else {
      added.push(1);
      addedCount += 1;
    }
  }
  const reverse = new Map();
  for (const item of after) {
    const key = itemSignature(item);
    reverse.set(key, (reverse.get(key) ?? 0) + 1);
  }
  const removed = [];
  let removedCount = 0;
  for (const item of before) {
    const key = itemSignature(item);
    const left = reverse.get(key) ?? 0;
    if (left > 0) {
      reverse.set(key, left - 1);
      removed.push(0);
    } else {
      removed.push(1);
      removedCount += 1;
    }
  }
  return {
    removed,
    added,
    stats: {
      added: addedCount,
      removed: removedCount,
      unchanged: after.length - addedCount,
      before: before.length,
      after: after.length,
    },
  };
}

/**
 * Export machinery: renders the drawing with ezdxf's drawing addon and serves
 * the resulting SVG/PDF. Results are cached by path + stat + options.
 */
const exportCache = new Map();
let exportCacheBytes = 0;

const EXPORT_FORMATS = new Set(['pdf', 'svg']);
const EXPORT_PAGES = new Set(['a4', 'a3', 'a2', 'a1', 'auto']);
const EXPORT_ORIENTS = new Set(['landscape', 'portrait']);
const EXPORT_MODES = new Set(['mono', 'color']);
const EXPORT_SCALES = new Set(['fit', '1:1']);
const EXPORT_QUEUE_LIMIT = 6;

let exportActive = 0;
const exportQueue = [];

function acquireExportSlot() {
  return new Promise((resolveSlot) => {
    const grant = () => {
      exportActive += 1;
      resolveSlot(() => {
        exportActive -= 1;
        const next = exportQueue.shift();
        if (next !== undefined) next();
      });
    };
    if (exportActive < EXPORT_CONCURRENCY) grant();
    else exportQueue.push(grant);
  });
}

class RouteError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function readExportOptions(url) {
  const get = (name, fallback) => {
    const value = url.searchParams.get(name);
    return value === null || value.trim() === '' ? fallback : value.trim();
  };
  const format = get('format', 'pdf').toLowerCase();
  if (!EXPORT_FORMATS.has(format)) throw new RouteError('bad-request', 'format must be pdf or svg');
  const page = get('page', 'a4').toLowerCase();
  if (!EXPORT_PAGES.has(page)) throw new RouteError('bad-request', 'page must be a4, a3, a2, a1 or auto');
  const orient = get('orient', 'landscape').toLowerCase();
  if (!EXPORT_ORIENTS.has(orient)) throw new RouteError('bad-request', 'orient must be landscape or portrait');
  const mode = get('mode', 'mono').toLowerCase();
  if (!EXPORT_MODES.has(mode)) throw new RouteError('bad-request', 'mode must be mono or color');
  const scale = get('scale', 'fit').toLowerCase();
  if (!EXPORT_SCALES.has(scale)) throw new RouteError('bad-request', 'scale must be fit or 1:1');
  const margin = Number(get('margin', '10'));
  if (!Number.isFinite(margin) || margin < 0 || margin > 50) throw new RouteError('bad-request', 'margin must be a number between 0 and 50');
  return { format, page, orient, mode, scale, margin };
}

function exportScriptStamp() {
  try {
    return Math.round(statSync(EXPORT_SCRIPT).mtimeMs);
  } catch {
    return 0;
  }
}

function exportCacheKey(absPath, stat, options) {
  return [
    absPath,
    stat.size,
    stat.mtimeMs,
    exportScriptStamp(),
    options.format,
    options.page,
    options.orient,
    options.margin,
    options.scale,
    options.mode,
  ].join('|');
}

function exportCachePut(key, entry) {
  exportCache.set(key, entry);
  exportCacheBytes += entry.bytes.length;
  while (exportCache.size > EXPORT_CACHE_LIMIT || exportCacheBytes > EXPORT_CACHE_BYTES) {
    const oldestKey = exportCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = exportCache.get(oldestKey);
    exportCache.delete(oldestKey);
    exportCacheBytes -= oldest ? oldest.bytes.length : 0;
  }
}

function fileNameFor(absPath, format) {
  const stem = absPath.replace(/^.*[\\/]/, '').replace(/\.dxf$/i, '');
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  return `${stem}-${stamp}.${format}`;
}

/** Render one export for an absolute path. Returns bytes or a structured error. */
async function exportFor(absPath, options) {
  const stat = statSync(absPath);
  const key = exportCacheKey(absPath, stat, options);
  const cached = exportCache.get(key);
  if (cached !== undefined) return { ok: true, ...cached, cached: true };

  const probe = await findPython();
  if (probe.python === null) return { ok: false, error: { code: 'python-missing', message: probe.error } };

  const tempPath = join(tmpdir(), `dxf-preview-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${options.format}`);
  const args = [
    EXPORT_SCRIPT,
    absPath,
    `--out=${tempPath}`,
    `--format=${options.format}`,
    `--page=${options.page}`,
    `--orient=${options.orient}`,
    `--margin=${options.margin}`,
    `--scale=${options.scale}`,
    `--mode=${options.mode}`,
  ];
  const result = await run(probe.python, args, EXPORT_TIMEOUT_MS);
  let meta = null;
  try {
    meta = JSON.parse(result.stdout.trim() === '' ? 'null' : result.stdout.trim());
  } catch {
    meta = null;
  }
  if (meta === null || meta.ok !== true) {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
    } catch {
      // ignore
    }
    const failure = meta !== null && typeof meta === 'object' && meta.error ? meta.error : null;
    const timedOut = result.code === -1 && /timed out/i.test(result.stderr);
    return {
      ok: false,
      error:
        failure ??
        {
          code: timedOut ? 'timeout' : 'export-failed',
          message: (result.stderr || '').trim().slice(0, 400) || `the exporter exited with code ${result.code}`,
        },
    };
  }

  let bytes;
  try {
    bytes = readFileSync(tempPath);
  } catch (error) {
    return { ok: false, error: { code: 'export-failed', message: `the exporter wrote no file: ${String(error && error.message)}` } };
  } finally {
    try {
      unlinkSync(tempPath);
    } catch {
      // ignore
    }
  }
  const entry = {
    bytes,
    meta,
    contentType: options.format === 'svg' ? 'image/svg+xml; charset=utf-8' : 'application/pdf',
  };
  exportCachePut(key, entry);
  return { ok: true, ...entry, cached: false };
}

function sendExport(req, res, absPath, options, exported) {
  const headers = {
    'content-type': exported.contentType,
    'content-disposition': `attachment; filename="${fileNameFor(absPath, options.format)}"`,
    'cache-control': 'no-store',
    'content-length': exported.bytes.length,
    'x-dxf-preview-cached': exported.cached === true ? '1' : '0',
  };
  const warnings = Array.isArray(exported.meta && exported.meta.warnings) ? exported.meta.warnings : [];
  if (warnings.length > 0) headers['x-dxf-preview-warnings'] = encodeURIComponent(warnings.join(' | ').slice(0, 600));
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : exported.bytes);
}

function layerNames(payload, limit) {
  const names = Array.isArray(payload.layers) ? payload.layers.map((layer) => layer.name) : [];
  if (names.length <= limit) return names.join(', ');
  return `${names.slice(0, limit).join(', ')} +${names.length - limit}`;
}

function fmtNumber(value) {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

function bboxText(payload) {
  const bbox = Array.isArray(payload.bbox) ? payload.bbox : [0, 0, 0, 0];
  const w = bbox[2] - bbox[0];
  const h = bbox[3] - bbox[1];
  return `${fmtNumber(w)} × ${fmtNumber(h)} ${payload.units || ''}`.trim();
}

async function execute(args) {
  const absPath = resolveInputPath(args && args.file);
  if (!existsSync(absPath)) {
    throw new Error(`layout file not found: ${absPath}`);
  }
  const stat = statSync(absPath);
  if (!stat.isFile()) throw new Error(`not a regular file: ${absPath}`);
  if (!SCENE_EXTENSIONS.has(extname(absPath).toLowerCase())) {
    throw new Error('only .dxf, .gds and .oas files are supported (DWG, PDF and GDSII-in-DXF are not)');
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(`the file is ${(stat.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB`);
  }

  const scene = await sceneFor(absPath);
  if (!scene.ok) throw new Error(`${scene.error.code}: ${scene.error.message}`);

  const payload = scene.payload;
  const counts = payload.counts || {};
  const text = [
    `Layout preview: ${absPath}`,
    `${bboxText(payload)} · ${counts.entities ?? 0} entities · ${counts.layers ?? 0} layers (${layerNames(payload, 8)}) · ${payload.version || 'DXF'}`,
    payload.cell && (payload.cellCount ?? 1) > 1
      ? `Showing top cell "${payload.cell}" — the file holds ${payload.cellCount} top-level cells; the rest are not drawn (pass cell=<name> to the scene route to switch).`
      : null,
    counts.truncated === true ? `Note: the scene was truncated at ${MAX_ENTITIES} entities.` : null,
    counts.curves > 0 ? `${counts.curves} curved entities were flattened to polylines.` : null,
    Object.keys(counts.unsupported || {}).length > 0
      ? `Skipped unsupported types: ${Object.entries(counts.unsupported)
          .filter(([name]) => name !== 'cells')
          .map(([name, n]) => `${name}×${n}`)
          .join(', ')}.`
      : null,
    'The tool row is collapsed under 运行详情 — to show the board at the outermost level of the reply, end the answer with a ```dxf-preview fence whose body is the absolute path (or {"file": "<absolute path>"}); the client renders it inline. The card in this tool row still works once expanded.',
  ]
    .filter((line) => line !== null && line !== undefined)
    .join('\n');

  return {
    path: absPath,
    name: absPath.replace(/^.*[\\/]/, ''),
    size: stat.size,
    units: payload.units || '',
    version: payload.version || '',
    bbox: {
      width: Number(((payload.bbox || [0, 0, 0, 0])[2] - (payload.bbox || [0, 0, 0, 0])[0]).toFixed(3)),
      height: Number(((payload.bbox || [0, 0, 0, 0])[3] - (payload.bbox || [0, 0, 0, 0])[1]).toFixed(3)),
    },
    entities: counts.entities ?? 0,
    layers: Array.isArray(payload.layers) ? payload.layers.map((layer) => layer.name) : [],
    truncated: counts.truncated === true,
    summary: text,
  };
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

async function handleRoute(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: { code: 'method', message: 'GET only' } });
    return;
  }
  if (url.pathname === `${ROUTE_PREFIX}/ping`) {
    const probe = await findPython();
    sendJson(res, 200, {
      ok: true,
      cwd: process.cwd(),
      python: probe.python,
      ezdxf: probe.ezdxf,
      gdstk: probe.gdstk ?? null,
      error: probe.error ?? null,
      sceneScripts: { dxf: SCENE_SCRIPT, gds: GDS_SCENE_SCRIPT },
      exportScript: EXPORT_SCRIPT,
      cached: sceneCache.size,
      exportCache: exportCache.size,
    });
    return;
  }
  if (url.pathname === `${ROUTE_PREFIX}/export`) {
    const raw = url.searchParams.get('path');
    if (raw === null || raw === '') {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: 'missing ?path=' } });
      return;
    }
    let absPath;
    try {
      absPath = resolveInputPath(raw);
    } catch (error) {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: String(error && error.message) } });
      return;
    }
    if (!existsSync(absPath)) {
      sendJson(res, 404, { ok: false, error: { code: 'not-found', message: `file not found: ${absPath}` } });
      return;
    }
    if (!absPath.toLowerCase().endsWith('.dxf')) {
      sendJson(res, 400, { ok: false, error: { code: 'unsupported-format', message: 'only .dxf files can be exported' } });
      return;
    }
    let stat;
    try {
      stat = statSync(absPath);
    } catch (error) {
      sendJson(res, 404, { ok: false, error: { code: 'not-found', message: String(error && error.message) } });
      return;
    }
    if (stat.size > MAX_FILE_BYTES) {
      sendJson(res, 413, { ok: false, error: { code: 'too-large', message: `the file is ${(stat.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB` } });
      return;
    }
    let options;
    try {
      options = readExportOptions(url);
    } catch (error) {
      const status = error instanceof RouteError ? error.status : 400;
      sendJson(res, status, { ok: false, error: { code: (error && error.code) || 'bad-request', message: String((error && error.message) || error) } });
      return;
    }
    if (exportQueue.length >= EXPORT_QUEUE_LIMIT) {
      sendJson(res, 503, { ok: false, error: { code: 'busy', message: 'too many exports in flight; retry shortly' } });
      return;
    }
    const release = await acquireExportSlot();
    try {
      const exported = await exportFor(absPath, options);
      if (!exported.ok) {
        const code = exported.error && exported.error.code;
        const status = code === 'not-found' ? 404 : code === 'page-too-small' ? 422 : code === 'bad-request' ? 400 : 500;
        sendJson(res, status, { ok: false, error: exported.error });
        return;
      }
      sendExport(req, res, absPath, options, exported);
    } finally {
      release();
    }
    return;
  }
  if (url.pathname === `${ROUTE_PREFIX}/scene`) {
    const raw = url.searchParams.get('path');
    if (raw === null || raw === '') {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: 'missing ?path=' } });
      return;
    }
    let absPath;
    try {
      absPath = resolveInputPath(raw);
    } catch (error) {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: String(error && error.message) } });
      return;
    }
    if (!existsSync(absPath)) {
      sendJson(res, 404, { ok: false, error: { code: 'not-found', message: `file not found: ${absPath}` } });
      return;
    }
    const cell = url.searchParams.get('cell');
    const scene = await sceneFor(absPath, cell === null || cell === '' ? null : cell);
    if (!scene.ok) {
      sendJson(res, 500, { ok: false, error: scene.error });
      return;
    }
    sendJson(res, 200, scene.payload);
    return;
  }
  if (url.pathname === `${ROUTE_PREFIX}/compare`) {
    const rawOld = url.searchParams.get('old');
    const rawNew = url.searchParams.get('new');
    if (rawOld === null || rawOld === '' || rawNew === null || rawNew === '') {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: 'missing ?old= and ?new=' } });
      return;
    }
    let oldPath;
    let newPath;
    try {
      oldPath = resolveInputPath(rawOld);
      newPath = resolveInputPath(rawNew);
    } catch (error) {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: String(error && error.message) } });
      return;
    }
    for (const [label, target] of [['old', oldPath], ['new', newPath]]) {
      if (!existsSync(target)) {
        sendJson(res, 404, { ok: false, error: { code: 'not-found', message: `${label} file not found: ${target}` } });
        return;
      }
      try {
        if (statSync(target).size > MAX_FILE_BYTES) {
          sendJson(res, 413, { ok: false, error: { code: 'too-large', message: `${label} file exceeds the ${MAX_FILE_BYTES / 1024 / 1024} MB limit` } });
          return;
        }
      } catch (error) {
        sendJson(res, 404, { ok: false, error: { code: 'not-found', message: String(error && error.message) } });
        return;
      }
    }
    const [oldScene, newScene] = await Promise.all([sceneFor(oldPath), sceneFor(newPath)]);
    if (!oldScene.ok) {
      sendJson(res, 500, { ok: false, error: { ...oldScene.error, side: 'old' } });
      return;
    }
    if (!newScene.ok) {
      sendJson(res, 500, { ok: false, error: { ...newScene.error, side: 'new' } });
      return;
    }
    const before = oldScene.payload;
    const after = newScene.payload;
    const diff = diffItems(Array.isArray(before.items) ? before.items : [], Array.isArray(after.items) ? after.items : []);
    sendJson(res, 200, {
      ok: true,
      old: before,
      new: after,
      removed: diff.removed,
      added: diff.added,
      stats: diff.stats,
    });
    return;
  }
  sendJson(res, 404, { ok: false, error: { code: 'not-found', message: `unknown endpoint ${url.pathname}` } });
}

const tool = {
  name: 'dxf_preview',
  description:
    'Preview a layout file (.dxf, .gds or .oas) in the conversation. Parses the drawing and renders it as an interactive card the user can zoom, pan, toggle layers on, and expand full screen. Use it when the user asks to see, check, or review a DXF or GDSII/OASIS layout. Returns the extents, entity and layer counts, and whether anything was truncated. Because tool rows stay collapsed under 运行详情, also end the reply with a ```dxf-preview fenced block containing the absolute path so the board renders inline at the outermost level.',
  parameters: {
    type: 'object',
    properties: {
      file: {
        type: 'string',
        description:
          'Absolute path to the .dxf, .gds or .oas file. A relative path resolves against the plugin host process directory, so pass an absolute path unless the user gave one.',
      },
    },
    required: ['file'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        name: { type: 'string' },
        size: { type: 'number' },
        units: { type: 'string' },
        version: { type: 'string' },
        bbox: {
          type: 'object',
          properties: { width: { type: 'number' }, height: { type: 'number' } },
        },
        entities: { type: 'number' },
        layers: { type: 'array', items: { type: 'string' } },
        truncated: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['path', 'name', 'entities', 'layers', 'summary'],
      additionalProperties: false,
    },
    render(_args, value) {
      const summary = value !== null && typeof value === 'object' && typeof value.summary === 'string' ? value.summary : 'DXF preview';
      return [{ type: 'text', text: summary }];
    },
    presentationMeta(_args, value) {
      if (value === null || typeof value !== 'object') return {};
      return {
        path: value.path,
        name: value.name,
        size: value.size,
        units: value.units,
        version: value.version,
        bbox: value.bbox,
        entities: value.entities,
        layers: value.layers,
        truncated: value.truncated,
      };
    },
  },
  execute,
};

export const inject = ['tools'];

export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(tool), 'dxf-preview: dxf_preview tool');
  ctx.inject(['webServer'], (scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'prefix',
          path: ROUTE_PREFIX,
          handler: (req, res) => {
            handleRoute(req, res).catch((error) => {
              log(`route error: ${(error && error.stack) || error}`);
              try {
                sendJson(res, 500, { ok: false, error: { code: 'internal', message: String((error && error.message) || error) } });
              } catch {
                // response already started
              }
            });
          },
        }),
      'dxf-preview: scene route',
    );
  });
}
