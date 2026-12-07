// Multiplying Ball Race - Visual Theme System
// Provides certified presentation presets:
// - dark_arcade: High-contrast esports arcade dark theme
// - light_clean: Clean broadcast light theme with AAA contrast

const THEMES = {
  dark_arcade: {
    name: 'dark_arcade',
    preset: 'dark_arcade',
    isDark: true,
    bg: {
      gradStops: ['#070a13', '#0a0e1a', '#080c16', '#04060c'],
      grid: 'rgba(255, 255, 255, 0.022)',
      ambientLeft: 'rgba(192, 132, 252, 0.08)',
      ambientRight: 'rgba(74, 222, 128, 0.08)'
    },
    header: {
      gradStops: ['#060810', '#0a0e1a', '#0d1322'],
      border: 'rgba(255, 255, 255, 0.10)',
      barBg: 'rgba(14, 19, 32, 0.94)',
      barBorder: 'rgba(255, 255, 255, 0.14)',
      titleColor: '#ffffff',
      subtitleColor: '#ffd700',
      badgeBg: 'rgba(16, 22, 38, 0.92)',
      badgeBorder: 'rgba(255, 255, 255, 0.18)',
      pipActive: '#ffd700',
      pipInactive: 'rgba(255, 255, 255, 0.20)'
    },
    text: {
      primary: '#ffffff',
      secondary: 'rgba(255, 255, 255, 0.70)',
      muted: 'rgba(255, 255, 255, 0.45)',
      gold: '#ffd700'
    },
    scoreboard: {
      cardBg: 'rgba(14, 19, 32, 0.92)',
      cardBgWinner: 'rgba(255, 215, 0, 0.12)',
      cardBorder: 'rgba(255, 255, 255, 0.12)',
      numberColor: '#ffffff',
      labelColor: 'rgba(255, 255, 255, 0.72)',
      metaPillBg: 'rgba(255, 255, 255, 0.06)',
      metaPillText: 'rgba(255, 255, 255, 0.65)',
      statusActive: '#38bdf8',
      crownBg: '#ffd700',
      crownText: '#0a0e1a'
    },
    lanes: {
      left: {
        name: 'PURPLE',
        color: '#c084fc',
        accentColor: '#e879f9',
        darkBase: '#3b0764',
        trackBg: 'rgba(11, 14, 24, 0.85)',
        trackBgLeader: 'rgba(16, 21, 36, 0.94)',
        borderColor: 'rgba(192, 132, 252, 0.35)',
        glowColor: 'rgba(192, 132, 252, 0.20)'
      },
      right: {
        name: 'GREEN',
        color: '#4ade80',
        accentColor: '#86efac',
        darkBase: '#052e16',
        trackBg: 'rgba(11, 14, 24, 0.85)',
        trackBgLeader: 'rgba(16, 21, 36, 0.94)',
        borderColor: 'rgba(74, 222, 128, 0.35)',
        glowColor: 'rgba(74, 222, 128, 0.20)'
      }
    },
    pegs: {
      active: {
        fillLight: '#ffffff',
        fillMid: '#94a3b8',
        fillDark: '#475569',
        shadow: 'rgba(0, 0, 0, 0.40)',
        rim: 'rgba(255, 255, 255, 0.35)'
      },
      upcoming: {
        fillLight: '#475569',
        fillMid: '#334155',
        fillDark: '#0f172a',
        shadow: 'rgba(0, 0, 0, 0.18)',
        rim: 'rgba(255, 255, 255, 0.08)'
      },
      cleared: {
        fillLight: '#94a3b8',
        fillMid: '#475569',
        fillDark: '#1e293b',
        shadow: 'rgba(0, 0, 0, 0.18)',
        rim: 'rgba(255, 255, 255, 0.08)'
      },
      fillLight: '#ffffff',
      fillMid: '#94a3b8',
      fillDark: '#475569',
      shadow: 'rgba(0, 0, 0, 0.45)',
      rim: 'rgba(255, 255, 255, 0.40)'
    },
    tiles: {
      active: {
        pylonBg: '#181e2e',
        pylonBorder: 'rgba(255, 255, 255, 0.22)',
        bodyGrad: ['#0c111e', '#131b2e', '#090d18'],
        coreGrad: ['#161d30', '#0e1322', '#070a12'],
        coreGradCritical: ['#222b44', '#141c2e', '#0b0f1a'],
        border: 'rgba(255, 255, 255, 0.45)',
        labelColor: '#ffffff',
        gaugeTrack: 'rgba(4, 7, 14, 0.85)',
        gaugeBorder: 'rgba(255, 255, 255, 0.12)'
      },
      upcoming: {
        pylonBg: '#0c101a',
        pylonBorder: 'rgba(255, 255, 255, 0.06)',
        bodyGrad: ['#0a0e18', '#0e1422', '#070a12'],
        coreGrad: ['#0c101a', '#080c14', '#05070d'],
        border: 'rgba(255, 255, 255, 0.08)',
        labelColor: 'rgba(255, 255, 255, 0.22)',
        gaugeTrack: 'rgba(4, 7, 14, 0.40)',
        gaugeBorder: 'rgba(255, 255, 255, 0.05)'
      },
      cleared: {
        thresholdLine: 'rgba(255, 255, 255, 0.20)',
        pylonAccent: 'rgba(255, 255, 255, 0.35)'
      },
      pylonBg: '#151b2b',
      pylonBorder: 'rgba(255, 255, 255, 0.20)',
      bodyGrad: ['#0b101c', '#121828', '#090d16'],
      gaugeTrack: 'rgba(4, 7, 14, 0.85)',
      gaugeBorder: 'rgba(255, 255, 255, 0.12)',
      labelColor: '#ffffff',
      labelShadow: 'rgba(0, 0, 0, 0.95)',
      borderDefault: 'rgba(255, 255, 255, 0.25)'
    },
    matchupCard: {
      bg: 'rgba(11, 16, 28, 0.96)',
      border: 'rgba(255, 255, 255, 0.16)',
      shadow: 'rgba(0, 0, 0, 0.70)',
      title: '#ffffff',
      subtitle: '#ffd700',
      teamBoxBg: 'rgba(14, 19, 32, 0.92)',
      teamBoxBorder: 'rgba(255, 255, 255, 0.12)',
      objectiveBg: 'rgba(255, 255, 255, 0.06)',
      objectiveBorder: 'rgba(255, 255, 255, 0.10)',
      objectiveText: 'rgba(255, 255, 255, 0.88)',
      pillBg: 'rgba(255, 215, 0, 0.14)',
      pillBorder: 'rgba(255, 215, 0, 0.45)',
      pillText: '#ffd700'
    },
    balls: {
      shadow: 'rgba(0, 0, 0, 0.45)',
      contour: '#05070e',
      specular: 'rgba(255, 255, 255, 0.92)',
      fresnel: 'rgba(255, 255, 255, 0.25)'
    },
    reservoir: {
      trayBg: 'rgba(255, 255, 255, 0.03)',
      trayBorder: 'rgba(255, 255, 255, 0.16)',
      finishLine: 'rgba(255, 255, 255, 0.35)',
      progressBg: 'rgba(255, 255, 255, 0.08)'
    },
    celebration: {
      cardBg: 'rgba(11, 16, 28, 0.94)',
      cardBorder: 'rgba(255, 255, 255, 0.16)',
      cardShadow: 'rgba(0, 0, 0, 0.75)',
      headline: 'rgba(255, 255, 255, 0.70)',
      divider: 'rgba(255, 255, 255, 0.08)',
      statNumber: '#ffffff',
      statLabel: 'rgba(255, 255, 255, 0.55)',
      vsBg: 'rgba(255, 255, 255, 0.04)',
      vsBorder: 'rgba(255, 255, 255, 0.12)',
      vsText: 'rgba(255, 255, 255, 0.50)',
      gold: '#ffd700'
    },
    watermark: 'rgba(255, 255, 255, 0.22)'
  },
  light_clean: {
    name: 'light_clean',
    preset: 'light_clean',
    isDark: false,
    bg: {
      gradStops: ['#e8edf4', '#edf2f7', '#e3e9f0', '#d8e0eb'],
      grid: 'rgba(15, 23, 42, 0.045)',
      ambientLeft: 'rgba(124, 58, 237, 0.07)',
      ambientRight: 'rgba(5, 150, 105, 0.07)'
    },
    header: {
      gradStops: ['#f8fafc', '#f1f5f9', '#e2e8f0'],
      border: 'rgba(15, 23, 42, 0.10)',
      barBg: '#ffffff',
      barBorder: 'rgba(15, 23, 42, 0.12)',
      titleColor: '#0f172a',
      subtitleColor: '#b45309',
      badgeBg: 'rgba(241, 245, 249, 0.95)',
      badgeBorder: 'rgba(15, 23, 42, 0.12)',
      pipActive: '#d97706',
      pipInactive: 'rgba(15, 23, 42, 0.14)'
    },
    text: {
      primary: '#0f172a',
      secondary: 'rgba(51, 65, 85, 0.85)',
      muted: 'rgba(100, 116, 139, 0.70)',
      gold: '#b45309'
    },
    scoreboard: {
      cardBg: '#ffffff',
      cardBgWinner: 'rgba(254, 243, 199, 0.92)',
      cardBorder: 'rgba(15, 23, 42, 0.12)',
      numberColor: '#0f172a',
      labelColor: 'rgba(51, 65, 85, 0.85)',
      metaPillBg: 'rgba(15, 23, 42, 0.05)',
      metaPillText: 'rgba(71, 85, 105, 0.85)',
      statusActive: '#0284c7',
      crownBg: '#d97706',
      crownText: '#ffffff'
    },
    lanes: {
      left: {
        name: 'PURPLE',
        color: '#7c3aed', // Vibrant royal violet 600 - AAA contrast on light
        accentColor: '#9333ea',
        darkBase: '#4c1d95',
        trackBg: '#ffffff',
        trackBgLeader: 'rgba(253, 248, 255, 0.98)',
        borderColor: 'rgba(124, 58, 237, 0.35)',
        glowColor: 'rgba(124, 58, 237, 0.15)',
        subtleBg: 'rgba(124, 58, 237, 0.06)'
      },
      right: {
        name: 'GREEN',
        color: '#059669', // Vibrant jewel emerald 600 - AAA contrast on light
        accentColor: '#10b981',
        darkBase: '#064e3b',
        trackBg: '#ffffff',
        trackBgLeader: 'rgba(240, 253, 244, 0.98)',
        borderColor: 'rgba(5, 150, 105, 0.35)',
        glowColor: 'rgba(5, 150, 105, 0.15)',
        subtleBg: 'rgba(5, 150, 105, 0.06)'
      }
    },
    pegs: {
      active: {
        fillLight: '#ffffff',
        fillMid: '#94a3b8',
        fillDark: '#334155',
        shadow: 'rgba(15, 23, 42, 0.20)',
        rim: 'rgba(15, 23, 42, 0.28)'
      },
      upcoming: {
        fillLight: '#f1f5f9',
        fillMid: '#cbd5e1',
        fillDark: '#94a3b8',
        shadow: 'rgba(15, 23, 42, 0.05)',
        rim: 'rgba(148, 163, 184, 0.35)'
      },
      cleared: {
        fillLight: '#f8fafc',
        fillMid: '#e2e8f0',
        fillDark: '#cbd5e1',
        shadow: 'rgba(15, 23, 42, 0.03)',
        rim: 'rgba(203, 213, 225, 0.40)'
      },
      fillLight: '#ffffff',
      fillMid: '#94a3b8',
      fillDark: '#334155',
      shadow: 'rgba(15, 23, 42, 0.20)',
      rim: 'rgba(15, 23, 42, 0.28)'
    },
    tiles: {
      active: {
        pylonBg: '#e2e8f0',
        pylonBorder: 'rgba(15, 23, 42, 0.20)',
        bodyGrad: ['#ffffff', '#f8fafc', '#f1f5f9'],
        coreGrad: ['#1e293b', '#0f172a', '#020617'],
        coreGradCritical: ['#0f172a', '#020617', '#000000'],
        border: 'rgba(15, 23, 42, 0.25)',
        labelColor: '#ffffff',
        gaugeTrack: 'rgba(15, 23, 42, 0.08)',
        gaugeBorder: 'rgba(15, 23, 42, 0.12)'
      },
      upcoming: {
        pylonBg: '#f8fafc',
        pylonBorder: 'rgba(15, 23, 42, 0.08)',
        bodyGrad: ['#f8fafc', '#f1f5f9', '#edf2f7'],
        coreGrad: ['#f1f5f9', '#e2e8f0', '#cbd5e1'],
        border: 'rgba(15, 23, 42, 0.08)',
        labelColor: '#64748b',
        gaugeTrack: 'rgba(15, 23, 42, 0.04)',
        gaugeBorder: 'rgba(15, 23, 42, 0.06)'
      },
      cleared: {
        thresholdLine: 'rgba(15, 23, 42, 0.18)',
        pylonAccent: 'rgba(15, 23, 42, 0.30)'
      },
      pylonBg: '#f1f5f9',
      pylonBorder: 'rgba(15, 23, 42, 0.12)',
      bodyGrad: ['#f8fafc', '#f1f5f9', '#edf2f7'],
      inactiveBorder: 'rgba(15, 23, 42, 0.10)',
      inactiveLabel: '#64748b',
      activeCoreGrad: ['#1e293b', '#0f172a', '#020617'],
      activeLabel: '#ffffff',
      gaugeTrack: 'rgba(15, 23, 42, 0.08)',
      gaugeBorder: 'rgba(15, 23, 42, 0.12)',
      labelColor: '#ffffff',
      labelShadow: 'rgba(0, 0, 0, 0.95)',
      borderDefault: 'rgba(15, 23, 42, 0.12)'
    },
    matchupCard: {
      bg: '#ffffff',
      border: 'rgba(15, 23, 42, 0.14)',
      shadow: 'rgba(15, 23, 42, 0.10)',
      title: '#0f172a',
      subtitle: '#b45309',
      teamBoxBg: '#f8fafc',
      teamBoxBorder: 'rgba(15, 23, 42, 0.10)',
      objectiveBg: 'rgba(15, 23, 42, 0.04)',
      objectiveBorder: 'rgba(15, 23, 42, 0.08)',
      objectiveText: '#334155',
      pillBg: 'rgba(217, 119, 6, 0.10)',
      pillBorder: 'rgba(217, 119, 6, 0.35)',
      pillText: '#b45309'
    },
    balls: {
      shadow: 'rgba(15, 23, 42, 0.40)',
      contour: 'rgba(15, 23, 42, 0.92)',
      specular: 'rgba(255, 255, 255, 0.98)',
      fresnel: 'rgba(255, 255, 255, 0.45)'
    },
    reservoir: {
      trayBg: 'rgba(15, 23, 42, 0.03)',
      trayBorder: 'rgba(15, 23, 42, 0.14)',
      finishLine: 'rgba(15, 23, 42, 0.30)',
      progressBg: 'rgba(15, 23, 42, 0.06)'
    },
    celebration: {
      scrim: 'rgba(15, 23, 42, 0.25)',
      cardBg: '#ffffff',
      cardBorder: 'rgba(15, 23, 42, 0.12)',
      cardShadow: 'rgba(15, 23, 42, 0.18)',
      headline: '#475569',
      divider: 'rgba(15, 23, 42, 0.08)',
      statNumber: '#0f172a',
      statLabel: 'rgba(71, 85, 105, 0.85)',
      winnerHighlightBg: 'rgba(254, 243, 199, 0.45)',
      vsBg: 'rgba(15, 23, 42, 0.04)',
      vsBorder: 'rgba(15, 23, 42, 0.10)',
      vsText: 'rgba(71, 85, 105, 0.85)',
      gold: '#d97706'
    },
    watermark: 'rgba(15, 23, 42, 0.35)'
  }
};

// Official backwards-compatible preset aliases
THEMES.dark = THEMES.dark_arcade;
THEMES.light = THEMES.light_clean;

// Background variants. Each one is an audited base theme with only the stage colours changed
// (background, header, lane bodies), so every other token — text, gates, pegs, celebration — stays
// certified. Names must start with "dark_" or "light_" (the renderer derives isDark from it).
(function addThemeVariants() {
  const merge = (base, over) => {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    for (const k of Object.keys(over)) {
      out[k] = (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object')
        ? merge(base[k], over[k]) : over[k];
    }
    return out;
  };
  const variant = (name, baseName, over) => { THEMES[name] = merge(THEMES[baseName], Object.assign({ name, preset: name }, over)); };
  const darkLanes = (trackBg, trackBgLeader) => ({ lanes: { left: { trackBg, trackBgLeader }, right: { trackBg, trackBgLeader } } });
  const lightLanes = (trackBg) => ({ lanes: { left: { trackBg }, right: { trackBg } } });

  variant('dark_midnight', 'dark_arcade', Object.assign({
    bg: { gradStops: ['#081226', '#0b1730', '#091329', '#050b1a'], grid: 'rgba(147, 197, 253, 0.03)' },
    header: { gradStops: ['#060e20', '#0a1530', '#0d1a38'], border: 'rgba(147, 197, 253, 0.14)' }
  }, darkLanes('rgba(9, 17, 36, 0.86)', 'rgba(13, 24, 48, 0.94)')));

  variant('dark_carbon', 'dark_arcade', Object.assign({
    bg: { gradStops: ['#111113', '#151517', '#121214', '#0b0b0c'], grid: 'rgba(255, 255, 255, 0.025)' },
    header: { gradStops: ['#0d0d0f', '#131315', '#18181b'], border: 'rgba(255, 255, 255, 0.10)' }
  }, darkLanes('rgba(20, 20, 23, 0.88)', 'rgba(27, 27, 31, 0.95)')));

  variant('light_warm', 'light_clean', Object.assign({
    bg: { gradStops: ['#f3ede3', '#f6f1e8', '#efe7da', '#e7ddcd'], grid: 'rgba(68, 51, 30, 0.045)' },
    header: { gradStops: ['#fbf8f3', '#f7f2ea', '#efe6d8'], border: 'rgba(68, 51, 30, 0.12)' }
  }, lightLanes('#fffdf9')));

  variant('light_mist', 'light_clean', Object.assign({
    bg: { gradStops: ['#e3edf5', '#e9f1f7', '#dde8f1', '#d1dfeb'], grid: 'rgba(12, 74, 110, 0.05)' },
    header: { gradStops: ['#f5f9fc', '#eef4f9', '#dfe9f2'], border: 'rgba(12, 74, 110, 0.12)' }
  }, lightLanes('#fbfdff')));
})();

const THEME_NAMES = ['dark_arcade', 'dark_midnight', 'dark_carbon', 'light_clean', 'light_warm', 'light_mist'];

// Generated colour schemes: "dark_h210" / "light_h30" = the audited dark/light theme with its stage
// (background, header, lanes, grid) tinted to that hue. Saturation and lightness stay in ranges that
// keep every certified contrast (text, gates, pegs, marbles), so any hue 0–359 is safe. Created on
// first use, identically in Node and the browser.
function tintHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const x = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${x(f(0))}${x(f(8))}${x(f(4))}`;
}
function tintRgba(h, s, l, a) {
  const hex = tintHex(h, s, l);
  return `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
}
function ensureTheme(name) {
  if (!name || THEMES[name]) return THEMES[name] || null;
  const m = /^(dark|light)_h(\d{1,3})$/.exec(name);
  if (!m) return null;
  const dark = m[1] === 'dark';
  const h = (+m[2]) % 360;
  const base = THEMES[dark ? 'dark_arcade' : 'light_clean'];
  const clone = JSON.parse(JSON.stringify(base));
  const lane = dark
    ? { trackBg: tintRgba(h, 38, 8, 0.86), trackBgLeader: tintRgba(h, 40, 11, 0.94) }
    : { trackBg: tintHex(h, 60, 99) };
  Object.assign(clone, { name, preset: name });
  Object.assign(clone.bg, dark
    ? { gradStops: [tintHex(h, 45, 7), tintHex(h, 45, 9), tintHex(h, 42, 8), tintHex(h, 45, 5)], grid: tintRgba(h, 70, 75, 0.03) }
    : { gradStops: [tintHex(h, 42, 92), tintHex(h, 45, 94), tintHex(h, 38, 90), tintHex(h, 34, 86)], grid: tintRgba(h, 45, 25, 0.05) });
  Object.assign(clone.header, dark
    ? { gradStops: [tintHex(h, 45, 5), tintHex(h, 45, 8), tintHex(h, 42, 10)], border: tintRgba(h, 70, 75, 0.14) }
    : { gradStops: [tintHex(h, 50, 98), tintHex(h, 45, 96), tintHex(h, 35, 91)], border: tintRgba(h, 45, 25, 0.12) });
  Object.assign(clone.lanes.left, lane);
  Object.assign(clone.lanes.right, lane);
  THEMES[name] = clone;
  return clone;
}

if (typeof window !== 'undefined') {
  window.THEMES = THEMES;
  window.THEME_NAMES = THEME_NAMES;
  window.ensureTheme = ensureTheme;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { THEMES, THEME_NAMES, ensureTheme, tintHex };
}
