// Google Drive uploader (no dependencies): OAuth refresh-token auth + resumable uploads.
//
// Auth: a personal Google account via an OAuth "Desktop app" client. Run `npm run drive:auth` once to get
// a refresh token; the server then refreshes access tokens on its own. (Service accounts cannot store
// files in a personal "My Drive", so they are not used.)
//
// Scope: drive.file by default — the app can only see files and folders it created. It creates (or reuses)
// a folder named DRIVE_FOLDER_NAME. Set DRIVE_FOLDER_ID to upload into an existing folder instead
// (that requires DRIVE_SCOPE=drive when authorising).
//
// Resumable uploads only create the Drive file once every byte has arrived, so automations that trigger on
// "new file in folder" never see a partial video.

const fs = require('fs');
const https = require('https');
const path = require('path');
const { URL } = require('url');

function defaultTransport({ method, url, headers = {}, body = null, bodyFile = null, timeoutMs = 120000 }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({ method, host: u.host, path: u.pathname + u.search, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = data ? JSON.parse(data) : null; } catch (e) { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, json, text: data });
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms (${method} ${u.host})`)));
    if (bodyFile) {
      const stream = fs.createReadStream(bodyFile);
      stream.on('error', (e) => req.destroy(e));
      stream.pipe(req);
    } else {
      if (body) req.write(body);
      req.end();
    }
  });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class GoogleDriveUploader {
  constructor(opts = {}) {
    this.clientId = opts.clientId || process.env.GOOGLE_CLIENT_ID;
    this.clientSecret = opts.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
    this.refreshToken = opts.refreshToken || process.env.GOOGLE_REFRESH_TOKEN;
    this.folderId = opts.folderId || process.env.DRIVE_FOLDER_ID || null;
    this.folderName = opts.folderName || process.env.DRIVE_FOLDER_NAME || 'Burstpoint Videos';
    this.transport = opts.transport || defaultTransport;
    this.maxAttempts = opts.maxAttempts || 4;
    this.backoffMs = opts.backoffMs ?? 2000;
    this._token = null;
    this._tokenExpires = 0;
  }

  static missingConfig(env = process.env) {
    return ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'].filter(k => !env[k]);
  }

  async accessToken() {
    if (this._token && Date.now() < this._tokenExpires) return this._token;
    const body = new URLSearchParams({
      client_id: this.clientId, client_secret: this.clientSecret,
      refresh_token: this.refreshToken, grant_type: 'refresh_token'
    }).toString();
    const res = await this.transport({
      method: 'POST', url: 'https://oauth2.googleapis.com/token',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }, body
    });
    if (res.status !== 200 || !res.json || !res.json.access_token) {
      const err = new Error(`Google token refresh failed (${res.status}): ${(res.json && (res.json.error_description || res.json.error)) || res.text}`);
      err.fatal = res.status === 400 || res.status === 401; // revoked/invalid refresh token: needs a human
      throw err;
    }
    this._token = res.json.access_token;
    this._tokenExpires = Date.now() + Math.max(60, (res.json.expires_in || 3600) - 120) * 1000;
    return this._token;
  }

  async _api(method, url, { json, headers = {}, bodyFile } = {}) {
    const token = await this.accessToken();
    const body = json ? JSON.stringify(json) : null;
    const h = Object.assign({ Authorization: `Bearer ${token}` }, headers);
    if (body) { h['Content-Type'] = 'application/json; charset=UTF-8'; h['Content-Length'] = Buffer.byteLength(body); }
    const res = await this.transport({ method, url, headers: h, body, bodyFile });
    if (res.status === 401) this._token = null;
    return res;
  }

  async ensureFolder() {
    if (this.folderId) return this.folderId;
    const q = `mimeType='application/vnd.google-apps.folder' and name='${this.folderName.replace(/'/g, "\\'")}' and trashed=false`;
    const found = await this._api('GET', `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`);
    if (found.status === 200 && found.json && found.json.files && found.json.files.length) {
      this.folderId = found.json.files[0].id;
      return this.folderId;
    }
    const created = await this._api('POST', 'https://www.googleapis.com/drive/v3/files?fields=id', {
      json: { name: this.folderName, mimeType: 'application/vnd.google-apps.folder' }
    });
    if (created.status !== 200 || !created.json || !created.json.id) throw new Error(`Could not create Drive folder (${created.status}): ${created.text}`);
    this.folderId = created.json.id;
    return this.folderId;
  }

  // A folder inside the main folder (one per batch, e.g. "2026-12"); created once, then reused
  async ensureSubfolder(name) {
    this._subfolders = this._subfolders || {};
    if (this._subfolders[name]) return this._subfolders[name];
    const parent = await this.ensureFolder();
    const q = `mimeType='application/vnd.google-apps.folder' and name='${name.replace(/'/g, "\\'")}' and '${parent}' in parents and trashed=false`;
    const found = await this._api('GET', `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`);
    if (found.status === 200 && found.json && found.json.files && found.json.files.length) return (this._subfolders[name] = found.json.files[0].id);
    const created = await this._api('POST', 'https://www.googleapis.com/drive/v3/files?fields=id', {
      json: { name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }
    });
    if (created.status !== 200 || !created.json || !created.json.id) throw new Error(`Could not create Drive folder "${name}" (${created.status}): ${created.text}`);
    return (this._subfolders[name] = created.json.id);
  }

  // Replaces the contents of a file this app created (used for the live batch index)
  async updateFile(fileId, filePath, { mimeType = 'application/octet-stream' } = {}) {
    let lastErr;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        const token = await this.accessToken();
        const res = await this.transport({
          method: 'PATCH', url: `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name`,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': mimeType, 'Content-Length': String(fs.statSync(filePath).size) },
          bodyFile: filePath
        });
        if (res.status === 200 && res.json && res.json.id) return res.json;
        throw Object.assign(new Error(`update failed (${res.status}): ${res.text && res.text.slice(0, 200)}`), { status: res.status });
      } catch (err) {
        lastErr = err;
        if (err.fatal || (err.status && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429)) throw err;
        if (attempt < this.maxAttempts) await sleep(this.backoffMs * 2 ** (attempt - 1));
      }
    }
    throw lastErr;
  }

  // Uploads a local file; returns { id, name, webViewLink }. Retries transient failures with backoff.
  // folderId: upload into that folder (e.g. a batch subfolder) instead of the main folder.
  async uploadFile(filePath, { name = path.basename(filePath), mimeType = 'application/octet-stream', description = '', appProperties, folderId: target } = {}) {
    const size = fs.statSync(filePath).size;
    const folderId = target || await this.ensureFolder();
    let lastErr;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        const init = await this._api('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink', {
          json: Object.assign({ name, mimeType, parents: [folderId], description }, appProperties ? { appProperties } : {}),
          headers: { 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(size) }
        });
        const location = init.headers && (init.headers.location || init.headers.Location);
        if (init.status !== 200 || !location) throw Object.assign(new Error(`upload session failed (${init.status}): ${init.text}`), { status: init.status });
        const put = await this.transport({ method: 'PUT', url: location, headers: { 'Content-Length': String(size), 'Content-Type': mimeType }, bodyFile: filePath, timeoutMs: 15 * 60000 });
        if ((put.status === 200 || put.status === 201) && put.json && put.json.id) return put.json;
        throw Object.assign(new Error(`upload failed (${put.status}): ${put.text && put.text.slice(0, 200)}`), { status: put.status });
      } catch (err) {
        lastErr = err;
        if (err.fatal || (err.status && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429)) throw err;
        if (attempt < this.maxAttempts) await sleep(this.backoffMs * 2 ** (attempt - 1));
      }
    }
    throw lastErr;
  }
}

module.exports = { GoogleDriveUploader, defaultTransport };
