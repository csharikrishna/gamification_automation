// Gemini client (no dependencies): structured-JSON generation with model auto-discovery and retries.
// The API key goes in the x-goog-api-key header, never in a URL. `request` is injectable for tests.

const https = require('https');

const MAX_RESPONSE_BYTES=2*1024*1024;
const DEFAULT_MODEL = 'gemini-2.5-flash';

function httpsJson(options, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let timer;
    const req = https.request(options, (res) => {
      let data = '', bytes=0;
      res.setEncoding('utf8');
      res.on('error',reject);
      res.on('aborted',()=>reject(new Error('Gemini response aborted')));
      res.on('data', (c) => { bytes+=Buffer.byteLength(c); if(bytes>MAX_RESPONSE_BYTES){req.destroy(new Error('Gemini response too large'));return;} data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { /* keep null */ }
        resolve({ status: res.statusCode, json, text: data, headers:res.headers });
      });
    });
    req.on('error', reject);
    timer=setTimeout(()=>req.destroy(new Error(`timeout after ${timeoutMs}ms`)),timeoutMs);
    req.once('close',()=>clearTimeout(timer));
    if (body) req.write(body);
    req.end();
  });
}

class GeminiClient {
  constructor(options = {}) {
    this.apiKey = options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY;
    // No pinned model → use the newest stable Flash model the key can access (models retire often:
    // an older model can stay listed yet be closed to new keys).
    this.pinned = !!(options.model || process.env.GEMINI_MODEL);
    this.model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
    this.request = options.request || httpsJson;
    this.beforeGenerate=options.beforeGenerate;
    this.allowedModels=options.allowedModels?new Set(options.allowedModels):null;
    this.timeoutMs = options.timeoutMs || 90000;
    this.log = options.log || (() => {});
    this._modelChecked = false;
    this._names = [];
    this._rejected = new Set();         // closed to this key (404)
    this._cooling = new Map();          // model → time it may be retried (overloaded / slow)
    this._noThinkingConfig = new Set();
    this._quotaUntil=0;
    this._stats={requests:0,promptTokens:0,outputTokens:0,thoughtTokens:0};
  }

  get available() { return !!this.apiKey && Date.now()>=this._quotaUntil; }
  get usage() { return {...this._stats}; }

  // Stable Flash models, newest version first ("gemini-3.8-flash" before "gemini-2.5-flash")
  static rankFlash(names) {
    const ver = (n) => { const m = n.match(/gemini-(\d+)(?:\.(\d+))?/); return m ? (+m[1]) * 1000 + (+(m[2] || 0)) : 0; };
    return names.filter(n => /^gemini-[\d.]+-flash$/.test(n)).sort((a, b) => ver(b) - ver(a));
  }

  async _resolveModel() {
    if (this._modelChecked) return this.model;
    const res = await this.request({ host: 'generativelanguage.googleapis.com', path: '/v1beta/models?pageSize=200', method: 'GET', headers: { 'x-goog-api-key': this.apiKey } }, null, this.timeoutMs);
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      const e = new Error(`Gemini key rejected (${res.status})`); e.fatal = true; throw e;
    }
    if(res.status!==200)throw Object.assign(new Error('Gemini model discovery HTTP '+res.status),{status:res.status,headers:res.headers});
    this._names = ((res.json && res.json.models) || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, ''))
      .filter(n=>!this.allowedModels||this.allowedModels.has(n));
    if (!this._names.length) {
      if(this.allowedModels)throw Object.assign(new Error('No configured Gemini model is available'),{fatal:true});
      this._modelChecked=true;return this.model;
    }
    const newest = GeminiClient.rankFlash(this._names)[0];
    if (!this.pinned && newest && newest !== this.model) {
      this.model = newest;
    } else if (!this._names.includes(this.model)) {
      const chosen = newest;
      if(!chosen)throw Object.assign(new Error('No compatible stable Flash model available; use local fallback'),{fatal:true});
      this.log(`Gemini model "${this.model}" not available; using "${chosen}"`);
      this.model = chosen;
    }
    this._modelChecked=true;
    return this.model;
  }

  // Moves to another model. `permanent` (404: closed to this key) never retries that model;
  // otherwise (overloaded, rate-limited, too slow) the model cools down for 10 minutes.
  // Prefers the model Google suggests in its error, then the newest available Flash.
  _switchModel(message, permanent) {
    if (permanent) this._rejected.add(this.model);
    else this._cooling.set(this.model, Date.now() + 10 * 60000);
    const suggested = (String(message || '').match(/use (?:models\/)?(gemini-[\w.-]+)/) || [])[1];
    const usable = (n) => n && n !== this.model && !this._rejected.has(n) && !((this._cooling.get(n) || 0) > Date.now());
    const next = [suggested, ...GeminiClient.rankFlash(this._names)].filter(n=>this._names.includes(n)&&/^gemini-[\d.]+-flash$/.test(n)).find(usable);
    if (!next) return false;
    this.log(`Gemini "${this.model}" ${permanent ? 'is not available to this key' : 'is overloaded or slow'}; switching to "${next}"`);
    this.model = next;
    return true;
  }

  // One structured call to the current model. Throws on HTTP/parse errors (err.status, err.timeout);
  // err.fatal for auth problems.
  async generateJson(prompt, opts = {}) {
    const { schema, temperature = 1.0, maxOutputTokens=8192 } = opts;
    if (!this.apiKey) throw Object.assign(new Error('GEMINI_API_KEY not set'), { fatal: true });
    if(Date.now()<this._quotaUntil)throw Object.assign(new Error('Gemini quota cooldown active'),{status:429});
    const model = await this._resolveModel();
    if(this.allowedModels&&!this.allowedModels.has(model))throw Object.assign(new Error('Gemini model is outside configured allowlist'),{fatal:true});
    const generationConfig = { temperature, maxOutputTokens, responseMimeType: 'application/json' };
    if (schema) generationConfig.responseSchema = schema;
    // Gemini 3 models think before answering; "low" is much faster and plenty for writing ideas.
    if (/^gemini-3/.test(model) && !this._noThinkingConfig.has(model)) generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig });
    let res;
    if(this.beforeGenerate)this.beforeGenerate();
    try {
      this._stats.requests++;
      res = await this.request({
        host: 'generativelanguage.googleapis.com',
        path: `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'x-goog-api-key': this.apiKey }
      }, body, this.timeoutMs);
    } catch (err) {
      throw Object.assign(new Error(`Gemini ${model}: request failed`), { timeout: /timeout/i.test(err.message) });
    }
    const msg = (res.json && res.json.error && res.json.error.message) || res.text || '';
    if (res.status === 401 || res.status === 403) { const e = new Error(`Gemini auth failed (${res.status})`); e.fatal = true; throw e; }
    if (res.status === 400 && /thinking/i.test(msg) && generationConfig.thinkingConfig) {
      this._noThinkingConfig.add(model);                     // this model rejects the setting: retry without it
      return this.generateJson(prompt, opts);
    }
    if (res.status !== 200) throw Object.assign(new Error(`Gemini ${model} HTTP ${res.status}`), { status: res.status, apiMessage: msg, headers:res.headers });
    const usage=res.json?.usageMetadata||{};
    for(const [key,field] of [['promptTokens','promptTokenCount'],['outputTokens','candidatesTokenCount'],['thoughtTokens','thoughtsTokenCount']]){
      if(Number.isFinite(usage[field])&&usage[field]>=0)this._stats[key]+=usage[field];
    }
    const cand = res.json && res.json.candidates && res.json.candidates[0];
    const text = cand && cand.content && cand.content.parts && cand.content.parts.filter(p=>!p.thought).map(p => p.text || '').join('');
    if (!text) throw new Error(`Gemini returned no content${cand && cand.finishReason ? ` (${cand.finishReason})` : ''}`);
    try { return JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()); } catch (e) { throw new Error('Gemini returned invalid JSON'); }
  }

  // generateJson with model failover and backoff. Retired models are skipped for good; overloaded,
  // rate-limited or slow models cool down while another model answers. Whichever model works is kept.
  async generateJsonWithRetry(prompt, opts = {}, attempts = 4) {
    let lastErr;
    for (let i = 1; i <= attempts; i++) {
      try { return await this.generateJson(prompt, opts); } catch (err) {
        lastErr = err;
        if (err.fatal || err.budget) throw err;
        if(err.status===429){
          const raw=err.headers?.['retry-after'];const secs=Number(raw);
          const delay=raw==null?600000:Number.isFinite(secs)?secs*1000:Date.parse(raw)-Date.now();
          this._quotaUntil=Date.now()+Math.max(60000,Number.isFinite(delay)?delay:600000);
          throw new Error('Gemini quota/rate limit; using local fallback during cooldown');
        }
        if(err.status===400)throw err;
        if (err.status === 404 && this._switchModel(err.apiMessage, true)) continue;
        if ((err.timeout || err.status === 429 || err.status === 500 || err.status === 503) && this._switchModel(err.apiMessage, false)) continue;
        if (i < attempts) await new Promise(r => setTimeout(r, Math.min(20000, 1500 * 2 ** i)));
      }
    }
    throw lastErr;
  }
}

module.exports = { GeminiClient, httpsJson, DEFAULT_MODEL };
