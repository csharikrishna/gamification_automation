// Burstpoint Analytics — YouTube Studio CSV & JSON Importer
// Parses YouTube Studio CSV/JSON exports into normalized AnalyticsRecord objects.
// UMD compatible for Node.js and browser (index.html).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YouTubeCSVImporter = factory().YouTubeCSVImporter;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VALID_WINDOWS = new Set(['48h', '7d', 'lifetime']);

  // Canonical field aliases (normalized lowercase, stripped of punctuation/extra spaces)
  const HEADER_ALIASES = {
    videoId: ['content', 'video id', 'videoid', 'video_id', 'video'],
    title: ['video title', 'title'],
    publishedAt: ['video publish time', 'publish time', 'published at', 'publishedat', 'published_at'],
    conceptId: ['concept id', 'conceptid', 'concept_id'],
    series: ['series'],
    mode: ['mode', 'game mode', 'mechanic'],
    hookStyle: ['hook style', 'hookstyle', 'hook_style', 'intro'],
    seed: ['seed'],
    window: ['window', 'time window', 'eval window'],
    shownInFeed: ['shown in feed', 'showninfeed', 'shown_in_feed', 'impressions'],
    stayedToWatch: ['stayed to watch (%)', 'stayed to watch', 'viewed (%)', 'stayedtowatch', 'stayed_to_watch'],
    views: ['views', 'engaged views'],
    avgViewDurationSec: ['average view duration', 'avg. view duration', 'avg view duration', 'avgviewdurationsec', 'avg_view_duration_sec'],
    avgPercentageViewed: ['average percentage viewed (%)', 'average percentage viewed', 'avg. percentage viewed (%)', 'avg percentage viewed', 'avgpercentageviewed', 'avg_percentage_viewed'],
    subscribersGained: ['subscribers', 'subscribers gained', 'subscribersgained', 'subscribers_gained'],
    comments: ['comments added', 'comments'],
    shares: ['shares'],
    likes: ['likes']
  };

  function normalizeHeader(header) {
    return String(header || '')
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function buildHeaderMap(headers) {
    const map = {};
    const normalized = headers.map(normalizeHeader);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      for (let i = 0; i < normalized.length; i++) {
        if (aliases.includes(normalized[i])) {
          map[field] = { index: i, rawHeader: headers[i], normHeader: normalized[i] };
          break;
        }
      }
    }
    return map;
  }

  // RFC-4180 compliant CSV parser supporting quotes, escaped quotes, CRLF/LF, and embedded newlines
  function parseCsvRows(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    if (!clean.trim()) return [];

    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }

    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }

    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  }

  function parseNumber(val, fallback = 0) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
    if (val === null || val === undefined) return fallback;
    const cleaned = String(val).trim().replace(/,/g, '').replace(/%$/, '');
    if (cleaned === '' || cleaned === '-' || cleaned === '--') return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }

  function parsePercentRatio(val, headerHint = '', clamp01 = false) {
    if (val === null || val === undefined || val === '') return 0;
    const rawStr = String(val).trim();
    const hasPercentSign = rawStr.endsWith('%') || String(headerHint).includes('%');
    let num = parseNumber(rawStr, 0);

    if (hasPercentSign) {
      num = num / 100;
    } else if (typeof val === 'number' || !hasPercentSign) {
      // Heuristic when exported without % header: values > 2.5 (or > 1 for 0..1 bounded stayedToWatch)
      if (clamp01 && num > 1) {
        num = num / 100;
      } else if (!clamp01 && num > 5) {
        num = num / 100;
      }
    }

    if (!Number.isFinite(num) || num < 0) return 0;
    return clamp01 ? Math.min(1, num) : num;
  }

  function parseDurationSec(val) {
    if (typeof val === 'number') return Number.isFinite(val) && val >= 0 ? val : 0;
    if (val === null || val === undefined) return 0;
    const s = String(val).trim();
    if (!s || s === '-' || s === '--') return 0;
    if (s.includes(':')) {
      const parts = s.split(':').map(p => Number(p.trim()));
      if (parts.some(p => !Number.isFinite(p) || p < 0)) return 0;
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    const n = parseNumber(s, 0);
    return n >= 0 ? n : 0;
  }

  class YouTubeCSVImporter {
    constructor(defaultOptions = {}) {
      this.defaultOptions = { ...defaultOptions };
    }

    /**
     * Normalizes a raw CSV/JSON row into the frozen AnalyticsRecord contract.
     */
    normalizeRecord(raw, options = {}) {
      const opts = { ...this.defaultOptions, ...options };
      const srcMetrics = (raw && typeof raw.metrics === 'object' && raw.metrics !== null) ? raw.metrics : raw || {};

      const winCandidate = String(raw?.window || opts.window || 'lifetime').trim();
      const windowVal = VALID_WINDOWS.has(winCandidate) ? winCandidate : 'lifetime';

      const seedRaw = raw?.seed ?? opts.seed ?? 0;
      const seed = Number.isFinite(Number(seedRaw)) ? Number(seedRaw) : 0;

      const record = {
        videoId: String(raw?.videoId || raw?.id || '').trim(),
        conceptId: String(raw?.conceptId || opts.conceptId || '').trim(),
        series: String(raw?.series || opts.series || '').trim(),
        mode: String(raw?.mode || opts.mode || '').trim(),
        hookStyle: String(raw?.hookStyle || opts.hookStyle || '').trim(),
        seed,
        publishedAt: String(raw?.publishedAt || opts.publishedAt || '').trim(),
        window: windowVal,
        metrics: {
          shownInFeed: Math.max(0, Math.round(parseNumber(srcMetrics.shownInFeed, 0))),
          stayedToWatch: parsePercentRatio(srcMetrics.stayedToWatch, raw?._stayedHeader || '', true),
          views: Math.max(0, Math.round(parseNumber(srcMetrics.views, 0))),
          avgViewDurationSec: Math.round(parseDurationSec(srcMetrics.avgViewDurationSec) * 100) / 100,
          avgPercentageViewed: Math.round(parsePercentRatio(srcMetrics.avgPercentageViewed, raw?._avgPctHeader || '', false) * 10000) / 10000,
          subscribersGained: Math.round(parseNumber(srcMetrics.subscribersGained, 0)),
          comments: Math.max(0, Math.round(parseNumber(srcMetrics.comments, 0))),
          shares: Math.max(0, Math.round(parseNumber(srcMetrics.shares, 0))),
          likes: Math.max(0, Math.round(parseNumber(srcMetrics.likes, 0)))
        }
      };

      if (raw?.title && !record.title) {
        record.title = String(raw.title).trim();
      }

      return record;
    }

    /**
     * Parses YouTube Studio CSV export text into AnalyticsRecord[].
     */
    parseCSV(csvText, options = {}) {
      const rows = parseCsvRows(csvText);
      if (rows.length < 2) return [];

      const headers = rows[0];
      const headerMap = buildHeaderMap(headers);
      const records = [];

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        const getVal = (field) => {
          const entry = headerMap[field];
          return entry && entry.index < row.length ? row[entry.index] : undefined;
        };

        const videoId = String(getVal('videoId') || '').trim();
        // Skip YouTube Studio's summary "Total" row or blank rows
        if (!videoId || videoId.toLowerCase() === 'total') continue;

        const raw = {
          videoId,
          title: getVal('title'),
          publishedAt: getVal('publishedAt'),
          conceptId: getVal('conceptId'),
          series: getVal('series'),
          mode: getVal('mode'),
          hookStyle: getVal('hookStyle'),
          seed: getVal('seed'),
          window: getVal('window'),
          shownInFeed: getVal('shownInFeed'),
          stayedToWatch: getVal('stayedToWatch'),
          views: getVal('views'),
          avgViewDurationSec: getVal('avgViewDurationSec'),
          avgPercentageViewed: getVal('avgPercentageViewed'),
          subscribersGained: getVal('subscribersGained'),
          comments: getVal('comments'),
          shares: getVal('shares'),
          likes: getVal('likes'),
          _stayedHeader: headerMap.stayedToWatch ? headerMap.stayedToWatch.normHeader : '',
          _avgPctHeader: headerMap.avgPercentageViewed ? headerMap.avgPercentageViewed.normHeader : ''
        };

        records.push(this.normalizeRecord(raw, options));
      }

      return records;
    }

    /**
     * Parses JSON string or object/array into AnalyticsRecord[].
     */
    parseJSON(input, options = {}) {
      const data = typeof input === 'string' ? JSON.parse(input) : input;
      if (!data) return [];

      let items = [];
      if (Array.isArray(data)) {
        items = data;
      } else if (Array.isArray(data.rows)) {
        items = data.rows;
      } else if (Array.isArray(data.items)) {
        items = data.items;
      } else if (Array.isArray(data.records)) {
        items = data.records;
      } else if (typeof data === 'object') {
        items = [data];
      }

      const records = [];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        // Support raw YouTube-style keys if someone exported a JSON table
        const mapped = this._mapFlexibleObjectKeys(item);
        if (!mapped.videoId && !mapped.conceptId) continue;
        if (String(mapped.videoId).toLowerCase() === 'total') continue;
        records.push(this.normalizeRecord(mapped, options));
      }
      return records;
    }

    _mapFlexibleObjectKeys(item) {
      if (item.metrics && typeof item.metrics === 'object') {
        return item;
      }
      const out = { ...item };
      for (const [k, v] of Object.entries(item)) {
        const nk = normalizeHeader(k);
        for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
          if (aliases.includes(nk) && out[field] === undefined) {
            out[field] = v;
            if (field === 'stayedToWatch') out._stayedHeader = nk;
            if (field === 'avgPercentageViewed') out._avgPctHeader = nk;
          }
        }
      }
      return out;
    }

    /**
     * Auto-detects CSV vs JSON input and parses into AnalyticsRecord[].
     */
    parse(input, options = {}) {
      if (typeof input === 'string') {
        const trimmed = input.replace(/^\uFEFF/, '').trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          return this.parseJSON(trimmed, options);
        }
        return this.parseCSV(trimmed, options);
      }
      if (Array.isArray(input) || (input && typeof input === 'object')) {
        return this.parseJSON(input, options);
      }
      return [];
    }

    /**
     * Reads and parses a CSV or JSON file from disk (Node.js only).
     */
    importFile(filePath, options = {}) {
      if (typeof require === 'undefined') {
        throw new Error('importFile() is only available in Node.js environments.');
      }
      const fs = require('fs');
      const path = require('path');
      const abs = path.resolve(filePath);
      const content = fs.readFileSync(abs, 'utf8');
      if (abs.toLowerCase().endsWith('.json')) {
        return this.parseJSON(content, options);
      }
      return this.parse(content, options);
    }
  }

  return { YouTubeCSVImporter };
}));
