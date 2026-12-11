// Burstpoint Analytics — Analytics Engine
// Joins AnalyticsRecord[] with data/history.jsonl and ConceptSpec metadata,
// computes dynamic channel medians (never hardcoded thresholds), evaluates 48h/7d windows,
// and flags correlation vs causation honestly.
// UMD compatible for Node.js and browser (index.html).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AnalyticsEngine = factory().AnalyticsEngine;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const METRIC_KEYS = [
    'shownInFeed',
    'stayedToWatch',
    'views',
    'avgViewDurationSec',
    'avgPercentageViewed',
    'subscribersGained',
    'comments',
    'shares',
    'likes'
  ];

  const FACTOR_CANDIDATES = ['mode', 'series', 'hookStyle', 'durationProfile', 'experience', 'presentation', 'musicPolicy'];

  function computeMedian(values) {
    const nums = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
    if (nums.length === 0) return null;
    const mid = Math.floor(nums.length / 2);
    if (nums.length % 2 === 1) return nums[mid];
    return (nums[mid - 1] + nums[mid]) / 2;
  }

  function roundMetric(val, decimals = 4) {
    if (val === null || val === undefined || !Number.isFinite(val)) return null;
    const factor = Math.pow(10, decimals);
    return Math.round(val * factor) / factor;
  }

  function safeReadJsonl(filePath) {
    if (typeof require === 'undefined') {
      throw new Error('Loading history.jsonl from disk is only available in Node.js.');
    }
    const fs = require('fs');
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const out = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line));
      } catch (_) {
        // Skip torn or partially written JSONL lines
      }
    }
    return out;
  }

  class AnalyticsEngine {
    constructor(options = {}) {
      this.historyRecords = Array.isArray(options.history) ? options.history : [];
      this.conceptSpecs = Array.isArray(options.concepts) ? options.concepts : [];
    }

    /**
     * Loads history.jsonl from disk (Node.js only) and stores it on this engine instance.
     */
    loadHistory(historyPath) {
      this.historyRecords = safeReadJsonl(historyPath);
      return this.historyRecords;
    }

    /**
     * Registers ConceptSpec[] metadata for joining.
     */
    setConcepts(concepts) {
      this.conceptSpecs = Array.isArray(concepts) ? concepts : [];
      return this.conceptSpecs;
    }

    /**
     * Joins AnalyticsRecord[] with history.jsonl entries and ConceptSpec metadata.
     * Matching priority: videoId -> conceptId -> seed.
     */
    joinRecords(analyticsRecords, historyRecords = this.historyRecords, conceptSpecs = this.conceptSpecs) {
      const historyByVideoId = new Map();
      const historyById = new Map();
      const historyBySeed = new Map();

      for (const h of historyRecords || []) {
        if (!h || typeof h !== 'object') continue;
        const vid = h.platformVideoId || h.youtubeVideoId || h.videoId;
        if (vid) historyByVideoId.set(String(vid), h);
        if (h.id) historyById.set(String(h.id), h);
        if (h.conceptId) historyById.set(String(h.conceptId), h);
        if (Number.isFinite(Number(h.seed)) && Number(h.seed) !== 0) {
          historyBySeed.set(Number(h.seed), h);
        }
      }

      const conceptById = new Map();
      const conceptBySeed = new Map();
      for (const c of conceptSpecs || []) {
        if (!c || typeof c !== 'object') continue;
        if (c.id) conceptById.set(String(c.id), c);
        if (Number.isFinite(Number(c.seed)) && Number(c.seed) !== 0) {
          conceptBySeed.set(Number(c.seed), c);
        }
      }

      return (analyticsRecords || []).map(rec => {
        let matchedHistory = null;
        let matchedConcept = null;
        let matchedBy = null;

        if (rec.videoId && historyByVideoId.has(rec.videoId)) {
          matchedHistory = historyByVideoId.get(rec.videoId);
          matchedBy = 'videoId';
        } else if (rec.conceptId && historyById.has(rec.conceptId)) {
          matchedHistory = historyById.get(rec.conceptId);
          matchedBy = 'conceptId';
        } else if (rec.seed && historyBySeed.has(Number(rec.seed)) &&
            (historyRecords || []).filter(h=>Number(h?.seed)===Number(rec.seed)).length===1) {
          matchedHistory = historyBySeed.get(Number(rec.seed));
          matchedBy = 'seed';
        }

        const resolvedConceptId = rec.conceptId || matchedHistory?.conceptId || matchedHistory?.id || '';
        if (resolvedConceptId && conceptById.has(resolvedConceptId)) {
          matchedConcept = conceptById.get(resolvedConceptId);
          if (!matchedBy) matchedBy = 'conceptId';
        } else if (rec.seed && conceptBySeed.has(Number(rec.seed)) &&
            (conceptSpecs || []).filter(c=>Number(c?.seed)===Number(rec.seed)).length===1) {
          matchedConcept = conceptBySeed.get(Number(rec.seed));
          if (!matchedBy) matchedBy = 'seed';
        } else if (matchedHistory?.seed && conceptBySeed.has(Number(matchedHistory.seed)) &&
            (conceptSpecs || []).filter(c=>Number(c?.seed)===Number(matchedHistory.seed)).length===1) {
          matchedConcept = conceptBySeed.get(Number(matchedHistory.seed));
        }

        // Same-seed presentation variants must join via explicit video or
        // concept identity, not silently inherit the last seed's metadata.
        const enriched = {
          ...rec,
          conceptId: rec.conceptId || matchedConcept?.id || matchedHistory?.conceptId || matchedHistory?.id || '',
          series: rec.series || matchedConcept?.series || matchedHistory?.series || '',
          mode: rec.mode || matchedConcept?.mode || matchedHistory?.game || '',
          hookStyle: rec.hookStyle || matchedConcept?.openingHook?.style || matchedHistory?.intro || '',
          seed: rec.seed || matchedConcept?.seed || matchedHistory?.seed || 0,
          publishedAt: rec.publishedAt || matchedHistory?.createdAt || '',
          durationProfile: rec.durationProfile || matchedConcept?.rules?.durationProfile || '',
          experience: rec.experience || matchedHistory?.experience || matchedConcept?.rules?.courseLayout || '',
          presentation: rec.presentation || matchedHistory?.presentation || '',
          musicPolicy: rec.musicPolicy || matchedHistory?.musicPolicy || '',
          joined: {
            matched: Boolean(matchedHistory || matchedConcept),
            matchedBy,
            historyId: matchedHistory?.id || null,
            watchScore: matchedHistory?.watchScore ?? null,
            closeness: matchedHistory?.closeness ?? null,
            leadChanges: matchedHistory?.leadChanges ?? null,
            conceptTitle: matchedConcept?.openingHook?.headline || matchedHistory?.title || null
          }
        };

        return enriched;
      });
    }

    /**
     * Computes dynamic channel medians across all metric keys.
     * Never uses hardcoded arbitrary thresholds.
     */
    computeChannelMedians(records, options = {}) {
      const filtered = options.window
        ? (records || []).filter(r => r.window === options.window)
        : (records || []);

      const medians = {};
      for (const key of METRIC_KEYS) {
        const vals = filtered.map(r => r.metrics?.[key]).filter(v => typeof v === 'number' && Number.isFinite(v));
        medians[key] = roundMetric(computeMedian(vals), 4);
      }

      const engagementRates = filtered
        .filter(r => r.metrics && r.metrics.views > 0)
        .map(r => (r.metrics.likes + r.metrics.comments + r.metrics.shares) / r.metrics.views);

      const subRates = filtered
        .filter(r => r.metrics && r.metrics.views > 0)
        .map(r => r.metrics.subscribersGained / r.metrics.views);

      return {
        sampleSize: filtered.length,
        window: options.window || 'all',
        medians,
        derivedMedians: {
          engagementRate: roundMetric(computeMedian(engagementRates), 6),
          subscriberConversionRate: roundMetric(computeMedian(subRates), 6)
        }
      };
    }

    /**
     * Compares a single AnalyticsRecord against computed channel medians.
     */
    compareToMedian(record, channelMedians) {
      const medians = channelMedians?.medians || channelMedians || {};
      const comparison = {};

      for (const key of METRIC_KEYS) {
        const value = record.metrics?.[key];
        const median = medians[key];
        if (typeof value !== 'number' || typeof median !== 'number' || !Number.isFinite(median)) {
          comparison[key] = { value: value ?? null, median: median ?? null, status: 'no_baseline', delta: null, ratio: null };
          continue;
        }
        const delta = roundMetric(value - median, 4);
        const ratio = median !== 0 ? roundMetric(value / median, 4) : null;
        let status = 'at_median';
        if (delta > 0) status = 'above_median';
        else if (delta < 0) status = 'below_median';

        comparison[key] = { value, median, status, delta, ratio };
      }

      return comparison;
    }

    /**
     * Evaluates 48h and 7d performance windows against their respective window medians,
     * and computes 48h -> 7d progression for videos present in both windows.
     */
    evaluateWindows(records) {
      const byWindow = {
        '48h': [],
        '7d': [],
        lifetime: []
      };

      for (const r of records || []) {
        const w = byWindow[r.window] ? r.window : 'lifetime';
        byWindow[w].push(r);
      }

      const summary = {};
      for (const w of ['48h', '7d', 'lifetime']) {
        const stats = this.computeChannelMedians(byWindow[w], { window: w });
        summary[w] = {
          ...stats,
          records: byWindow[w].map(r => ({
            videoId: r.videoId,
            conceptId: r.conceptId,
            vsMedian: this.compareToMedian(r, stats)
          }))
        };
      }

      // Compute 48h -> 7d progression by videoId (or conceptId fallback)
      const map48 = new Map();
      for (const r of byWindow['48h']) {
        const key = r.videoId || r.conceptId;
        if (key) map48.set(key, r);
      }

      const progression = [];
      for (const r7 of byWindow['7d']) {
        const key = r7.videoId || r7.conceptId;
        const r48 = key ? map48.get(key) : null;
        if (!r48) continue;

        const views48 = r48.metrics?.views || 0;
        const views7 = r7.metrics?.views || 0;
        progression.push({
          key,
          videoId: r7.videoId,
          conceptId: r7.conceptId,
          views48h: views48,
          views7d: views7,
          viewGrowthRatio: views48 > 0 ? roundMetric(views7 / views48, 4) : null,
          stayedToWatchDelta: roundMetric((r7.metrics?.stayedToWatch || 0) - (r48.metrics?.stayedToWatch || 0), 4),
          avgPercentageViewedDelta: roundMetric((r7.metrics?.avgPercentageViewed || 0) - (r48.metrics?.avgPercentageViewed || 0), 4)
        });
      }

      return {
        windows: summary,
        progression48hTo7d: progression
      };
    }

    /**
     * Analyzes performance grouped by a factor (e.g., hookStyle, mode, series)
     * and explicitly flags correlation vs causation, sample size, and confounders.
     */
    analyzeFactor(records, factorKey, options = {}) {
      const minGroupSize = options.minGroupSize ?? 3;
      const baseline = this.computeChannelMedians(records);
      const groups = new Map();

      for (const r of records || []) {
        const val = r[factorKey] || 'unknown';
        if (!groups.has(val)) groups.set(val, []);
        groups.get(val).push(r);
      }

      // Detect potential confounders: other factor candidates that vary across the dataset
      const confounders = [];
      for (const candidate of FACTOR_CANDIDATES) {
        if (candidate === factorKey) continue;
        const distinct = new Set((records || []).map(r => r[candidate]).filter(Boolean));
        if (distinct.size > 1) {
          confounders.push(candidate);
        }
      }

      const groupResults = {};
      let hasSmallGroup = false;
      for (const [val, items] of groups.entries()) {
        if (items.length < minGroupSize) hasSmallGroup = true;
        const groupStats = this.computeChannelMedians(items);
        groupResults[val] = {
          sampleSize: items.length,
          sufficientSample: items.length >= minGroupSize,
          medians: groupStats.medians,
          stayedToWatchDeltaFromChannel:
            groupStats.medians.stayedToWatch !== null && baseline.medians.stayedToWatch !== null
              ? roundMetric(groupStats.medians.stayedToWatch - baseline.medians.stayedToWatch, 4)
              : null,
          avgPercentageViewedDeltaFromChannel:
            groupStats.medians.avgPercentageViewed !== null && baseline.medians.avgPercentageViewed !== null
              ? roundMetric(groupStats.medians.avgPercentageViewed - baseline.medians.avgPercentageViewed, 4)
              : null
        };
      }

      const warnings = [
        'Observational grouping shows correlation only, not proven causation.'
      ];
      if (hasSmallGroup) {
        warnings.push(`One or more groups have fewer than ${minGroupSize} samples (low statistical power).`);
      }
      if (confounders.length > 0) {
        warnings.push(`Confounding variables also vary in this dataset: ${confounders.join(', ')}. Isolate one variable at a time in ExperimentTracker.`);
      }

      let confidence = 'moderate';
      if ((records || []).length < minGroupSize * 2 || hasSmallGroup) {
        confidence = 'insufficient_data';
      } else if (confounders.length > 0) {
        confidence = 'low';
      }

      return {
        factor: factorKey,
        totalRecords: (records || []).length,
        channelMedians: baseline.medians,
        groups: groupResults,
        correlationVsCausation: {
          epistemicStatus: 'correlational_only',
          isCausal: false,
          confidence,
          confounders,
          warnings
        }
      };
    }
  }

  return { AnalyticsEngine, METRIC_KEYS, computeMedian };
}));
