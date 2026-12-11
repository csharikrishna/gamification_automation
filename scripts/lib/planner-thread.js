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
const { CreativeMemory } = require('../../core/ai-director/creative-memory');
const { CreativeDirector } = require('../../core/ai-director/creative-director');

const log = (msg) => parentPort.postMessage({ type: 'log', msg });

const history = new IdeaHistory(workerData.dataDir);
let pending = [];
// The producer reads history only through all(); everything else (queue, files) is inherited
const view = Object.create(history);
view.all = () => history.all().concat(pending);

const Producer = require(path.join(workerData.absDir, workerData.file))[workerData.export];
const client=new GeminiClient({log});
const producer = new Producer({ history: view, gemini: client, log });
const memory=new CreativeMemory(history.dir);
memory.importHistory(history.all());
const director=['multi_race','multi_race_premium'].includes(producer.gameId)?new CreativeDirector({memory,producer,history,client,log}):null;
let activeClaim=null,activeJob=null;
if(director)producer.nextIdea=async seed=>{
  const pick=await director.nextIdea(seed,activeJob);
  activeClaim=pick.ideaId;return pick;
};

// One plan at a time: the producer is not re-entrant (idea queue, Gemini state)
let chain = Promise.resolve();
parentPort.on('message', (m) => { chain = chain.then(() => handle(m)); });

async function handle({ seq, seed, pendingRecords, jobId }) {
  activeClaim=null;activeJob='race:'+jobId;
  try {
    history._cache = null;                     // the main thread appended finished videos to the file
    pending = (pendingRecords || []).map(r => Object.assign({ pairKey: pairKey(r.left.name, r.right.name) }, r));
    const t0 = Date.now();
    const plan = await producer.plan({ seed });
    producer.verify(plan);                     // the exact config must replay to the balanced result
    if(director){
      const minimum=Number(process.env.CREATIVE_MIN_WATCH_SCORE??35);
      if(!Number.isFinite(minimum)||minimum<0||minimum>100)throw Object.assign(new Error('Invalid CREATIVE_MIN_WATCH_SCORE'),{fatal:true});
      if(!Number.isFinite(plan.record.watchScore)||plan.record.watchScore<minimum)throw new Error('Creative watch-score heuristic below configured minimum ('+minimum+')');
    }
    if(activeClaim!==null){
      plan.ideaId=activeClaim;
      if(!memory.transition(activeClaim,'claimed','qualified',{record:plan.record,config:plan.config,expected:plan.expected},plan.record.watchScore))throw new Error('Creative idea claim lost');
    }
    parentPort.postMessage({ type: 'plan', seq, plan, ms: Date.now() - t0 });
  } catch (err) {
    if(activeClaim!==null)memory.transition(activeClaim,'claimed','rejected',{reason:String(err.message).slice(0,300)});
    parentPort.postMessage({ type: 'error', seq, message: err.message, fatal: !!err.fatal });
  }
}

parentPort.postMessage({ type: 'ready', gameId: producer.gameId });
