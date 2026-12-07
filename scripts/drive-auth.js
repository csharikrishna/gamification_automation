// One-time Google Drive authorisation for the production worker.
//
// 1. In Google Cloud Console: enable "Google Drive API", create an OAuth client of type "Desktop app".
// 2. Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env
// 3. Run:  npm run drive:auth      (on any machine with a browser)
// 4. Approve in the browser; copy the printed GOOGLE_REFRESH_TOKEN into the server's .env
//
// Scope: drive.file (the app only sees files/folders it creates). Set DRIVE_SCOPE=drive for full access
// if you want to upload into an existing folder via DRIVE_FOLDER_ID.

const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { loadEnv } = require('../core/utilities/env');

loadEnv();
const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first (OAuth client type: Desktop app).');
  process.exit(1);
}
const scope = process.env.DRIVE_SCOPE === 'drive' ? 'https://www.googleapis.com/auth/drive' : 'https://www.googleapis.com/auth/drive.file';
const state = crypto.randomBytes(16).toString('hex');

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
  if (u.searchParams.get('state') !== state) { res.writeHead(400); res.end('State mismatch'); return; }
  const code = u.searchParams.get('code');
  if (!code) { res.writeHead(400); res.end('No code: ' + (u.searchParams.get('error') || '')); return; }
  const redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
  const body = new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString();
  const tReq = https.request({ method: 'POST', host: 'oauth2.googleapis.com', path: '/token', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, (tRes) => {
    let data = '';
    tRes.on('data', c => { data += c; });
    tRes.on('end', () => {
      let j = {};
      try { j = JSON.parse(data); } catch (e) { /* ignore */ }
      if (!j.refresh_token) {
        res.writeHead(500); res.end('No refresh token returned. Remove the app at myaccount.google.com/permissions and retry.');
        console.error('Token exchange failed:', data.slice(0, 300));
      } else {
        res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Done. You can close this tab.');
        console.log('\nAdd this line to the .env on your server:\n');
        console.log(`GOOGLE_REFRESH_TOKEN=${j.refresh_token}\n`);
      }
      server.close();
    });
  });
  tReq.on('error', e => { console.error(e.message); server.close(); });
  tReq.end(body);
});

server.listen(0, '127.0.0.1', () => {
  const redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
  const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope,
    access_type: 'offline', prompt: 'consent', state
  }).toString();
  console.log('Open this URL in your browser and approve access:\n\n' + authUrl + '\n');
});
