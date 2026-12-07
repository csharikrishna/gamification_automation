// Planner thread for the production worker.
//
// Planning a video (Gemini idea + ~50 balancing simulations + replay check) takes 25–45 s of mostly
// single-core work. Run on the main thread it would block the frame server and stall the render, so it
// runs here instead, and the worker plans video N+1 while video N renders.
//
// History overlay: video N is planned but not finished yet when N+1 is planned, so it is not in
// history.jsonl. The worker passes it as `pending`, and this thread treats it as already made, so N+1
// never repeats N's pair or title and the winner/look rotation sees it.

const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const { loadEnv } = require('../../core/utilities/env');
loadEnv();

const { IdeaHistory, pairKey } = require('../../core/ai-director/idea-history');
const { GeminiClient } = require('../../core/ai-director/gemini-client');

const log = (msg) => parentPort.postMessage({ type: 'log', msg });

const history = new IdeaHistory(workerData.dataDir);
let pending = [];
// The producer reads history only through all(); everything else (queue, files) is inherited
const view = Object.create(history);
view.all = () => history.all().concat(pending);

const Producer = require(path.join(workerData.absDir, workerData.file))[workerData.export];
const producer = new Producer({ history: view, gemini: new GeminiClient({ log }), log });

// One plan at a time: the producer is not re-entrant (idea queue, Gemini state)
let chain = Promise.resolve();
parentPort.on('message', (m) => { chain = chain.then(() => handle(m)); });

async function handle({ seq, seed, pendingRecords }) {
  try {
    history._cache = null;                     // the main thread appended finished videos to the file
    pending = (pendingRecords || []).map(r => Object.assign({ pairKey: pairKey(r.left.name, r.right.name) }, r));
    const t0 = Date.now();
    const plan = await producer.plan({ seed });
    producer.verify(plan);                     // the exact config must replay to the balanced result
    parentPort.postMessage({ type: 'plan', seq, plan, ms: Date.now() - t0 });
  } catch (err) {
    parentPort.postMessage({ type: 'error', seq, message: err.message, fatal: !!err.fatal });
  }
}

parentPort.postMessage({ type: 'ready', gameId: producer.gameId });
