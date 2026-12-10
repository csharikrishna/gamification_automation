const canvas = document.getElementById('simCanvas');
    const ctx = canvas.getContext('2d');
    const sound = new WebAudioSynthesizer();
    const director = new AIDirector();

    // Studio presets come from the registered games (games/<id>/manifest.js -> studio.tabs).
    const STUDIO_TABS = BurstpointRegistry.studioTabs()
      .map((t, i) => Object.assign({ order: (BurstpointRegistry.get(t.gameId).order || 100) + i * 0.01 }, t))
      .sort((a, b) => a.order - b.order);
    function presetFor(key) {
      const tab = STUDIO_TABS.find(t => t.key === key);
      if (!tab) throw new Error('Unknown studio tab: ' + key);
      return tab.presetFactory ? tab.presetFactory() : JSON.parse(JSON.stringify(tab.preset));
    }
    for (const tab of STUDIO_TABS) {
      const el = document.createElement('div');
      el.className = 'mode-tab';
      el.dataset.mode = tab.key;
      el.textContent = tab.label;
      document.getElementById('modeTabs').appendChild(el);
    }
    const DEFAULT_TAB = STUDIO_TABS[0].key;
    document.querySelector(`.mode-tab[data-mode="${DEFAULT_TAB}"]`).classList.add('active');

    // Additive Marble Lab Studio Tab
    const mlTabEl = document.createElement('div');
    mlTabEl.className = 'mode-tab ml-tab-highlight';
    mlTabEl.dataset.mode = 'marble_lab_studio';
    mlTabEl.textContent = '🧪 Marble Lab';
    document.getElementById('modeTabs').appendChild(mlTabEl);

    let activeConfig = presetFor(DEFAULT_TAB);
    let game = GameManager.createGame(activeConfig);

    let currentTheme = localStorage.getItem('burstpoint_theme') || 'dark';

    function applyTheme(theme) {
      currentTheme = theme;
      localStorage.setItem('burstpoint_theme', theme);
      document.documentElement.setAttribute('data-theme', theme);
      const btn = document.getElementById('themeToggleBtn');
      if (btn) {
        btn.innerHTML = theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
      }
      if (game && typeof game.setTheme === 'function') {
        game.setTheme(theme);
      }
      if (!isRunning && game) {
        game.render(ctx, { theme });
      }
    }

    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
    });

    let isRunning = false;
    let playbackSpeed = 1.0;
    let lastTime = 0;
    let accumulator = 0;
    const fixedDt = 1 / 60;
    let animId = null;
    let processedEventCount = 0;

    let mlEventAudioEnabled = true;
    let mlSimTime = 0;

    function syncLiveAudio() {
      const events = game.events || [];
      while (processedEventCount < events.length) {
        const ev = events[processedEventCount++];
        const playRich = mlEventAudioEnabled;
        if (ev.type === 'bounce') sound.playBounce(ev.pitch, ev.volume);
        else if (ev.type === 'gate' || (playRich && (ev.type === 'multiplication' || ev.type === 'barrier_break'))) {
          sound.playGate(ev.tier || 0, ev.type === 'multiplication' || ev.multiplier);
        } else if (ev.type === 'finish') {
          sound.playFinish();
        } else if (playRich && ev.type === 'comeback_trigger') {
          sound.playGate(0, true);
        } else if (playRich && (ev.type === 'shield_block' || ev.type === 'elimination' || ev.type === 'gravity_shift' || ev.type === 'near_miss' || ev.type === 'lead')) {
          const pitchMap = { shield_block: 740, elimination: 220, gravity_shift: 420, near_miss: 640, lead: 580 };
          sound.playBounce(pitchMap[ev.type] || 500, Math.min(0.2, 0.06 + (ev.intensity || 0.5) * 0.12));
        }
        if (typeof window.__mlAppendCue === 'function') {
          window.__mlAppendCue(ev);
        }
      }
    }

    // UI-01, UI-08: Fixed-timestep accumulator (display refresh rate independent)
    function loop(now) {
      if (!isRunning) return;
      if (!lastTime) lastTime = now;
      const elapsed = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      accumulator += elapsed * playbackSpeed;
      while (accumulator >= fixedDt) {
        if (typeof game.update === 'function') game.update(fixedDt);
        else if (typeof game.step === 'function') game.step(fixedDt);
        mlSimTime += fixedDt;
        syncLiveAudio();
        accumulator -= fixedDt;
        const isDone = typeof game.isFinished === 'function' ? game.isFinished() : !!game.isFinished;
        if (isDone) {
          isRunning = false;
          document.getElementById('playBtn').textContent = '↻ Replay';
          if (typeof window.__mlOnFinish === 'function') window.__mlOnFinish();
          break;
        }
      }

      game.render(ctx, { theme: currentTheme });
      if (typeof window.__mlOnFrame === 'function') window.__mlOnFrame(mlSimTime);

      if (isRunning) {
        animId = requestAnimationFrame(loop);
      }
    }

    function play() {
      const isDone = typeof game.isFinished === 'function' ? game.isFinished() : !!game.isFinished;
      if (isDone) reset();
      isRunning = true;
      lastTime = performance.now();
      document.getElementById('playBtn').textContent = '⏸ Pause';
      animId = requestAnimationFrame(loop);
    }

    function pause() {
      isRunning = false;
      document.getElementById('playBtn').textContent = '▶ Play';
      if (animId) cancelAnimationFrame(animId);
    }

    function reset() {
      pause();
      mlSimTime = 0;
      const configWithTheme = { ...activeConfig, theme: currentTheme };
      game = GameManager.createGame(configWithTheme);
      if (typeof game.setTheme === 'function') {
        game.setTheme(currentTheme);
      }
      processedEventCount = 0;
      game.render(ctx, { theme: currentTheme });
      if (typeof window.__mlOnReset === 'function') window.__mlOnReset();
    }

    function updateUI() {
      document.getElementById('currentTitle').textContent = activeConfig.title;
      document.getElementById('currentSubtitle').textContent = activeConfig.subtitle;
      const meta = activeConfig.metadata || {};
      const html = `TITLE:
${meta.youtubeTitle || activeConfig.title}

DESCRIPTION:
${meta.description || activeConfig.subtitle}

TAGS:
${(meta.tags || []).join(', ')}`;
      document.getElementById('metaContent').textContent = html;
    }

    // Tabs
    document.querySelectorAll('.mode-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const mode = tab.dataset.mode;
        const mlPanel = document.getElementById('marbleLabPanel');
        if (mode === 'marble_lab_studio') {
          if (mlPanel) mlPanel.classList.remove('hidden');
          if (typeof window.__mlActivate === 'function') window.__mlActivate();
          return;
        }
        if (mlPanel) mlPanel.classList.add('hidden');
        activeConfig = presetFor(mode);
        reset();
        updateUI();
        play();
      });
    });

    // Math Showdown Preset Pills
    document.querySelectorAll('.pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const presetKey = btn.dataset.mathPreset;
        if (presetKey === 'n!_vs_n^n') {
          document.getElementById('leftMathExpr').value = 'n!';
          document.getElementById('rightMathExpr').value = 'n^n';
        } else if (presetKey === '2^n_vs_n^3') {
          document.getElementById('leftMathExpr').value = '2^n';
          document.getElementById('rightMathExpr').value = 'n^3';
        } else if (presetKey === 'n!_vs_2^n') {
          document.getElementById('leftMathExpr').value = 'n!';
          document.getElementById('rightMathExpr').value = '2^n';
        } else if (presetKey === 'fib_vs_2^(n/2)') {
          document.getElementById('leftMathExpr').value = 'fib(n)';
          document.getElementById('rightMathExpr').value = '2^(n/2)';
        }
        activeConfig = MathEvaluator.generateEquationConfig(presetKey);
        document.querySelectorAll('.mode-tab').forEach(t => {
          t.classList.toggle('active', t.dataset.mode === 'math_showdown');
        });
        reset();
        updateUI();
        play();
      });
    });

    // Custom Math Equation Run Button
    document.getElementById('runCustomMathBtn').addEventListener('click', () => {
      const left = document.getElementById('leftMathExpr').value.trim() || 'n!';
      const right = document.getElementById('rightMathExpr').value.trim() || 'n^n';
      activeConfig = MathEvaluator.generateCustomConfig(left, right);
      document.querySelectorAll('.mode-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.mode === 'math_showdown');
      });
      reset();
      updateUI();
      play();
    });

    // AI Director Formulate Button (UI-05: Robust try/finally handling)
    let aiSeed = 1;
    document.getElementById('aiDirectorBtn').addEventListener('click', async () => {
      const btn = document.getElementById('aiDirectorBtn');
      btn.textContent = '🧠 AI Formulating Concept...';
      btn.disabled = true;
      try {
        const newConfig = await director.formulateDailyGame(aiSeed++);
        activeConfig = newConfig;

        document.querySelectorAll('.mode-tab').forEach(t => {
          t.classList.toggle('active', t.dataset.mode === (newConfig.gameType || 'multi_race'));
        });

        reset();
        updateUI();
        play();
      } catch (err) {
        console.error('AI Director formulation error:', err);
        alert('AI Director formulation failed: ' + err.message);
      } finally {
        btn.textContent = '🤖 AI Director: Formulate New Game';
        btn.disabled = false;
      }
    });

    document.getElementById('playBtn').addEventListener('click', () => {
      if (isRunning) pause(); else play();
    });

    document.getElementById('resetBtn').addEventListener('click', reset);

    document.getElementById('stepBtn').addEventListener('click', () => {
      pause();
      game.update(1 / 60);
      syncLiveAudio();
      game.render(ctx, { theme: currentTheme });
    });

    document.getElementById('soundBtn').addEventListener('click', (e) => {
      const muted = sound.toggleMute();
      e.target.textContent = muted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
    });

    document.getElementById('speedSelect').addEventListener('change', (e) => {
      playbackSpeed = parseFloat(e.target.value) || 1.0;
    });

    // UI-06: Await clipboard writeText properly
    document.getElementById('copyMetaBtn').addEventListener('click', async () => {
      const btn = document.getElementById('copyMetaBtn');
      const text = document.getElementById('metaContent').textContent;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '✅ Copied!';
      } catch (err) {
        btn.textContent = '❌ Failed';
      }
      setTimeout(() => btn.textContent = '📋 Copy', 2000);
    });

    // In-browser WebM/MP4 Recording
    let mediaRecorder = null;
    let recordedChunks = [];
    document.getElementById('browserRecordBtn').addEventListener('click', () => {
      const btn = document.getElementById('browserRecordBtn');
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        btn.textContent = '🔴 Record WebM/MP4';
        return;
      }

      reset();
      const stream = canvas.captureStream(60);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16000000 });
      mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `burstpoint_${activeConfig.gameType || 'sim'}.webm`;
        a.click();
        URL.revokeObjectURL(url);
      };

      mediaRecorder.start();
      play();
      btn.textContent = '⏹ Stop Recording';

      const checkFinished = setInterval(() => {
        const isDone = typeof game.isFinished === 'function' ? game.isFinished() : !!game.isFinished;
        if (isDone) {
          clearInterval(checkFinished);
          if (mediaRecorder && mediaRecorder.state === 'recording') {
            mediaRecorder.stop();
            btn.textContent = '🔴 Record WebM/MP4';
          }
        }
      }, 250);
    });

    // =========================================================================
    // Marble Lab Studio Controller (Additive)
    // =========================================================================
    (function initMarbleLabStudio() {
      const BEAT_COLORS = {
        stop_scroll: '#ff2e93',
        establish_challenge: '#7c3aed',
        first_payoff: '#00b4d8',
        escalation: '#10b981',
        tension: '#f59e0b',
        payoff_loop: '#ef4444'
      };
      const EVENT_COLORS = {
        multiplication: '#79ef43',
        barrier_break: '#f59e0b',
        shield_block: '#00f0ff',
        elimination: '#ef4444',
        comeback_trigger: '#cb72ff',
        gravity_shift: '#a855f7',
        near_miss: '#ffd700',
        lead: '#38bdf8',
        finish: '#ffffff'
      };

      const modeEl = document.getElementById('mlModeSelect');
      const seriesEl = document.getElementById('mlSeriesSelect');
      const hookEl = document.getElementById('mlHookSelect');
      const seedEl = document.getElementById('mlSeedInput');
      const themeEl = document.getElementById('mlThemeSelect');
      const cueLogEl = document.getElementById('mlCueLog');
      const scrubberEl = document.getElementById('mlTimelineScrubber');

      let currentConcept = null;
      let currentNarrative = null;
      let currentTimeline = null;
      const cueLines = [];

      function resolveClass(globalObj, propName) {
        if (!globalObj) return null;
        if (typeof globalObj === 'function') return globalObj;
        if (propName && typeof globalObj[propName] === 'function') return globalObj[propName];
        return null;
      }

      function generateConceptSpec() {
        const mode = modeEl.value;
        const series = seriesEl.value;
        const hookStyle = hookEl.value;
        const seed = Math.max(1, parseInt(seedEl.value, 10) || 1337);

        const Gen = resolveClass(window.ConceptGenerator, 'ConceptGenerator');
        if (Gen) {
          try {
            if (typeof Gen.generate === 'function') {
              return Gen.generate({ mode, series, hookStyle, seed, arenaRevision: 4 });
            }
            const inst = new Gen();
            if (typeof inst.generate === 'function') {
              return inst.generate({ mode, series, hookStyle, seed, arenaRevision: 4 });
            }
          } catch (e) {
            console.warn('ConceptGenerator fallback:', e);
          }
        }

        throw new Error('Marble Lab concept generator unavailable. Check studio script registration.');
      }

      function refreshConceptPreview() {
        try { const concept=generateConceptSpec(); renderConceptPreview(concept); return concept; }
        catch (error) { cueLogEl.textContent=error.message; return null; }
      }

      function renderConceptPreview(concept) {
        currentConcept = concept;
        document.getElementById('mlHookHeadline').textContent = (concept.openingHook && concept.openingHook.headline) || concept.id;
        document.getElementById('mlCuriosityQuestion').textContent = concept.curiosityQuestion || '';
        document.getElementById('mlPremiseText').textContent = 'Premise: ' + (concept.premise || '');
        document.getElementById('mlHookSubline').textContent = 'First-frame action: ' + ((concept.openingHook && concept.openingHook.firstFrameAction) || 'Immediate drop');
      }

      function buildNarrativeAndTimeline(events) {
        const evs = Array.isArray(events) ? events : [];
        const duration = Math.max(10, (currentConcept && currentConcept.rules && currentConcept.rules.targetDurationSeconds) || 30, mlSimTime || 0);

        const ND = resolveClass(window.NarrativeDirector, 'NarrativeDirector');
        if (ND && evs.length > 0) {
          try {
            const dirInst = (typeof ND.buildPlan === 'function' || typeof ND.analyze === 'function') ? ND : new ND();
            if (typeof dirInst.buildPlan === 'function') {
              currentNarrative = dirInst.buildPlan(evs, currentConcept);
            } else if (typeof dirInst.analyze === 'function') {
              currentNarrative = dirInst.analyze(evs, currentConcept);
            }
          } catch (e) {
            currentNarrative = null;
          }
        }
        if (!currentNarrative) {
          const b = duration / 6;
          currentNarrative = {
            conceptId: currentConcept ? currentConcept.id : 'marble_lab',
            durationSeconds: duration,
            beats: [
              { beatType: 'stop_scroll', startTime: 0, endTime: b, summary: 'Hook & immediate action', intensity: 0.9 },
              { beatType: 'establish_challenge', startTime: b, endTime: b * 2, summary: 'Rules & stakes clear', intensity: 0.6 },
              { beatType: 'first_payoff', startTime: b * 2, endTime: b * 3, summary: 'First major swing', intensity: 0.75 },
              { beatType: 'escalation', startTime: b * 3, endTime: b * 4, summary: 'Momentum builds', intensity: 0.85 },
              { beatType: 'tension', startTime: b * 4, endTime: b * 5, summary: 'Climax & near-miss', intensity: 1.0 },
              { beatType: 'payoff_loop', startTime: b * 5, endTime: duration, summary: 'Reveal & loop', intensity: 0.95 }
            ],
            deadZones: [],
            leadChanges: 0,
            winner: null,
            replayScore: 80,
            verifiedTruth: true
          };
        }

        const EE = resolveClass(window.EditorialEngine, 'EditorialEngine');
        if (EE) {
          try {
            const eeInst = typeof EE.buildTimeline === 'function' ? EE : new EE();
            currentTimeline = eeInst.buildTimeline(currentConcept, evs, currentNarrative);
          } catch (e) {
            currentTimeline = null;
          }
        }
        if (!currentTimeline) {
          currentTimeline = {
            conceptId: currentNarrative.conceptId,
            seed: currentConcept ? currentConcept.seed : 1337,
            totalSimSeconds: duration,
            targetOutputSeconds: duration,
            coverFrameSeconds: +(duration * 0.72).toFixed(2),
            segments: currentNarrative.beats.map(bt => ({
              simStart: bt.startTime,
              simEnd: bt.endTime,
              playbackRate: 1.0,
              beatType: bt.beatType
            })),
            cameraMarkers: [],
            audioCues: [],
            captionOverlays: [],
            loopTransition: { enabled: true, fadeSeconds: 0.3 }
          };
        }

        renderTimelineUI(evs);
      }

      function renderTimelineUI(evs) {
        const total = Math.max(1, currentNarrative.durationSeconds || 30);
        scrubberEl.max = total.toFixed(1);
        document.getElementById('mlTimelineSummary').textContent =
          `${mlSimTime.toFixed(1)}s / ${(currentTimeline.targetOutputSeconds || total).toFixed(1)}s`;

        const beatBar = document.getElementById('mlBeatBar');
        beatBar.innerHTML = '';
        for (const beat of (currentNarrative.beats || [])) {
          const pct = Math.max(4, ((beat.endTime - beat.startTime) / total) * 100);
          const seg = document.createElement('div');
          seg.className = 'ml-beat-seg';
          seg.style.width = pct + '%';
          seg.style.background = BEAT_COLORS[beat.beatType] || '#64748b';
          seg.title = `${beat.beatType} (${beat.startTime.toFixed(1)}s–${beat.endTime.toFixed(1)}s): ${beat.summary}`;
          seg.textContent = beat.beatType.replace(/_/g, ' ').slice(0, 10);
          seg.addEventListener('click', () => {
            scrubberEl.value = beat.startTime.toFixed(1);
            updateScrubInfo(beat.startTime);
          });
          beatBar.appendChild(seg);
        }

        const markerTrack = document.getElementById('mlMarkerTrack');
        markerTrack.innerHTML = '';
        const coverPct = Math.min(100, Math.max(0, ((currentTimeline.coverFrameSeconds || 0) / total) * 100));
        const coverEl = document.createElement('div');
        coverEl.className = 'ml-cover-marker';
        coverEl.style.left = coverPct + '%';
        coverEl.title = `Cover Frame: ${(currentTimeline.coverFrameSeconds || 0).toFixed(2)}s`;
        markerTrack.appendChild(coverEl);

        const keyEvents = evs.filter(e => e && e.type !== 'bounce').slice(0, 60);
        for (const ev of keyEvents) {
          const pct = Math.min(100, Math.max(0, ((ev.time || 0) / total) * 100));
          const dot = document.createElement('div');
          dot.className = 'ml-event-dot';
          dot.style.left = pct + '%';
          dot.style.background = EVENT_COLORS[ev.type] || '#94a3b8';
          dot.title = `${ev.type} @ ${(ev.time || 0).toFixed(2)}s`;
          dot.addEventListener('click', () => {
            scrubberEl.value = (ev.time || 0).toFixed(1);
            updateScrubInfo(ev.time || 0);
          });
          markerTrack.appendChild(dot);
        }

        updateScrubInfo(parseFloat(scrubberEl.value) || 0);
      }

      function updateScrubInfo(t) {
        const beats = (currentNarrative && currentNarrative.beats) || [];
        const activeBeat = beats.find(b => t >= b.startTime && t <= b.endTime) || beats[0];
        const cover = currentTimeline ? (currentTimeline.coverFrameSeconds || 0).toFixed(2) + 's' : '—';
        const score = currentNarrative && currentNarrative.replayScore != null ? currentNarrative.replayScore : '—';
        document.getElementById('mlScrubInfo').textContent =
          `t=${t.toFixed(1)}s • Beat: ${activeBeat ? activeBeat.beatType : '—'} • Cover Frame: ${cover} • Replay Score: ${score}`;
      }

      function applyAndRunMarbleLab() {
        let concept;
        try { concept = generateConceptSpec(); } catch (error) { cueLogEl.textContent = error.message; return; }
        renderConceptPreview(concept);
        cueLines.length = 0;
        cueLogEl.textContent = 'Simulation started — listening for events...';

        const hasMarbleLab = typeof BurstpointRegistry !== 'undefined' && BurstpointRegistry.has('marble_lab');
        document.getElementById('mlRegistryBadge').textContent = hasMarbleLab ? 'MARBLE LAB ACTIVE' : 'PREVIEW MODE';

        if (hasMarbleLab) {
          activeConfig = {
            gameType: 'marble_lab',
            title: (concept.openingHook && concept.openingHook.headline) || concept.id,
            subtitle: concept.curiosityQuestion,
            seed: concept.seed,
            theme: themeEl.value,
            conceptSpec: concept,
            metadata: {
              youtubeTitle: (concept.openingHook && concept.openingHook.headline) || concept.id,
              description: `${concept.premise}\n${concept.curiosityQuestion}`,
              tags: ['marblelab', concept.series, concept.mode, 'shorts']
            }
          };
          applyTheme(themeEl.value);
          reset();
          updateUI();
          play();
        } else {
          buildNarrativeAndTimeline([]);
        }
      }

      function computeMedian(nums) {
        if (!nums.length) return 0;
        const sorted = [...nums].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      }

      async function loadAnalyticsHistory() {
        const statsEl = document.getElementById('mlMedianStats');
        const tbody = document.getElementById('mlHistoryTableBody');
        const recEl = document.getElementById('mlNextExperimentText');
        let rows = [];
        try {
          const resp = await fetch('data/history.jsonl');
          if (resp.ok) {
            const text = await resp.text();
            rows = text.split(/\r?\n/).filter(Boolean).map(line => {
              try { return JSON.parse(line); } catch (e) { return null; }
            }).filter(Boolean);
          }
        } catch (e) {
          console.warn('Could not fetch history.jsonl:', e);
        }

        const watchScores = rows.map(r => r.watchScore).filter(v => typeof v === 'number');
        const durations = rows.map(r => r.durationSeconds).filter(v => typeof v === 'number');
        const leadChanges = rows.map(r => r.leadChanges).filter(v => typeof v === 'number');

        const medScore = computeMedian(watchScores);
        const medDur = computeMedian(durations);
        const medLeads = computeMedian(leadChanges);

        statsEl.innerHTML = `
          <div class="ml-stat-card"><div class="ml-stat-val">${rows.length}</div><div class="ml-stat-lbl">Logged Shorts</div></div>
          <div class="ml-stat-card"><div class="ml-stat-val">${medScore.toFixed(0)}</div><div class="ml-stat-lbl">Median Watch Score</div></div>
          <div class="ml-stat-card"><div class="ml-stat-val">${medDur.toFixed(1)}s</div><div class="ml-stat-lbl">Median Duration</div></div>
          <div class="ml-stat-card"><div class="ml-stat-val">${medLeads.toFixed(1)}</div><div class="ml-stat-lbl">Median Lead Changes</div></div>
        `;

        const Tracker = resolveClass(window.ExperimentTracker, 'ExperimentTracker');
        let recommendation = 'Run 10 controlled Shorts isolating one variable (Hook Style A/B/C → Mechanic → Duration) and compare against channel medians.';
        if (Tracker) {
          try {
            const tr = new Tracker();
            const fn = tr.recommendNextExperiment || tr.recommendNext;
            if (typeof fn === 'function') {
              const rec = fn.call(tr, rows);
              if (rec && (rec.reason || rec.recommendation || rec.summary)) {
                recommendation = rec.reason || rec.recommendation || rec.summary;
              }
            }
          } catch (e) {}
        } else if (rows.length > 0) {
          const recent10 = rows.slice(-10);
          const recentMed = computeMedian(recent10.map(r => r.watchScore).filter(v => typeof v === 'number'));
          recommendation = `Last ${recent10.length} Shorts median Watch Score = ${recentMed.toFixed(1)} (Channel median: ${medScore.toFixed(1)}). Next: isolate Hook Style (${hookEl.value}) on ${modeEl.value} with ${seriesEl.value}.`;
        }
        recEl.textContent = recommendation;

        tbody.innerHTML = '';
        rows.slice(-10).reverse().forEach((r, idx) => {
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${rows.length - idx}</td>
            <td>${(r.title || r.id || '—').slice(0, 34)}</td>
            <td>${r.game || r.mode || 'multi_race'}</td>
            <td>${r.watchScore != null ? r.watchScore : '—'}</td>
            <td>${r.durationSeconds != null ? r.durationSeconds + 's' : '—'}</td>
          `;
          tbody.appendChild(tr);
        });
        if (!rows.length) {
          tbody.innerHTML = '<tr><td colspan="5" style="color:var(--text-muted);">No history.jsonl rows loaded (serve via npm start to fetch data/history.jsonl).</td></tr>';
        }
      }

      window.__mlAppendCue = function (ev) {
        if (!ev || ev.type === 'bounce') return;
        const t = typeof ev.time === 'number' ? ev.time.toFixed(2) : mlSimTime.toFixed(2);
        const profile = document.getElementById('mlAudioProfileSelect').value;
        cueLines.push(`[${t}s] ${ev.type} | lane=${ev.lane || 'center'} | int=${(ev.intensity != null ? ev.intensity : 0.5).toFixed(2)} | ${profile}`);
        if (cueLines.length > 60) cueLines.shift();
        cueLogEl.textContent = cueLines.join('\n');
        cueLogEl.scrollTop = cueLogEl.scrollHeight;
      };

      window.__mlOnFrame = function (t) {
        if (document.getElementById('marbleLabPanel').classList.contains('hidden')) return;
        scrubberEl.value = Math.min(parseFloat(scrubberEl.max) || 30, t).toFixed(1);
        document.getElementById('mlTimelineSummary').textContent =
          `${t.toFixed(1)}s / ${(parseFloat(scrubberEl.max) || 30).toFixed(1)}s`;
        updateScrubInfo(t);
      };

      window.__mlOnFinish = function () {
        if (!document.getElementById('marbleLabPanel').classList.contains('hidden')) {
          buildNarrativeAndTimeline(game && game.events ? game.events : []);
        }
      };

      window.__mlOnReset = function () {
        if (!document.getElementById('marbleLabPanel').classList.contains('hidden')) {
          buildNarrativeAndTimeline([]);
        }
      };

      window.__mlActivate = function () {
        refreshConceptPreview();
        buildNarrativeAndTimeline(game && game.events ? game.events : []);
        loadAnalyticsHistory();
      };

      document.getElementById('mlRandomSeedBtn').addEventListener('click', () => {
        seedEl.value = Math.floor(1000 + Math.random() * 90000);
        refreshConceptPreview();
      });
      [modeEl, seriesEl, hookEl, seedEl].forEach(el => {
        el.addEventListener('change', () => refreshConceptPreview());
      });
      themeEl.addEventListener('change', () => applyTheme(themeEl.value));
      document.getElementById('mlRegenConceptBtn').addEventListener('click', () => {
        seedEl.value = (parseInt(seedEl.value, 10) || 1337) + 1;
        if (refreshConceptPreview()) buildNarrativeAndTimeline([]);
      });
      document.getElementById('mlRunLabBtn').addEventListener('click', applyAndRunMarbleLab);
      scrubberEl.addEventListener('input', () => updateScrubInfo(parseFloat(scrubberEl.value) || 0));
      document.getElementById('mlEventAudioToggle').addEventListener('click', (e) => {
        mlEventAudioEnabled = !mlEventAudioEnabled;
        e.target.textContent = mlEventAudioEnabled ? '🎧 Event Audio: ON' : '🎧 Event Audio: OFF';
      });
      document.getElementById('mlClearCueLogBtn').addEventListener('click', () => {
        cueLines.length = 0;
        cueLogEl.textContent = 'Cue log cleared.';
      });
      document.getElementById('mlToggleDrawerBtn').addEventListener('click', (e) => {
        const drawer = document.getElementById('mlAnalyticsDrawer');
        const collapsed = drawer.classList.toggle('collapsed');
        e.target.textContent = collapsed ? '▾ Expand' : '▴ Collapse';
        if (!collapsed) loadAnalyticsHistory();
      });
      document.getElementById('mlLoadHistoryBtn').addEventListener('click', loadAnalyticsHistory);

      if (refreshConceptPreview()) buildNarrativeAndTimeline([]);
    })();

    applyTheme(currentTheme);
    updateUI();
    reset();
    play();
