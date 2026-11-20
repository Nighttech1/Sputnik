#!/usr/bin/env node
/**
 * One-time OAuth2 setup for Google Calendar write access.
 *
 * 1. Create OAuth client (Desktop app) in Google Cloud Console
 * 2. Enable Google Calendar API
 * 3. Run: node scripts/gcal-oauth-setup.js
 * 4. Copy GOOGLE_REFRESH_TOKEN into backend .env
 * 5. Set GCAL_MOCK=false
 */
const http = require('http');
const { URL } = require('url');
const { google } = require('googleapis');
const readline = require('readline');

const SCOPES = ['https://www.googleapis.com/auth/calendar'];
const REDIRECT_PORT = 8765;
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/oauth2callback`;

async function main() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error('Задайте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в окружении.');
    process.exit(1);
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, REDIRECT_URI);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });

  console.log('\nОткрой в браузере и разреши доступ к календарю:\n');
  console.log(authUrl);
  console.log('\nОжидаю redirect на', REDIRECT_URI, '...\n');

  const code = await waitForAuthCode();
  const { tokens } = await oauth2Client.getToken(code);
  if (!tokens.refresh_token) {
    console.error(
      'Refresh token не получен. Отзови доступ в https://myaccount.google.com/permissions и повтори с prompt=consent.'
    );
    process.exit(1);
  }

  console.log('\n✅ Добавь в backend .env:\n');
  console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`);
  console.log('GCAL_MOCK=false');
  console.log('GOOGLE_CALENDAR_ID=primary  # или твой email\n');
}

function waitForAuthCode() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, `http://127.0.0.1:${REDIRECT_PORT}`);
        if (url.pathname !== '/oauth2callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const code = url.searchParams.get('code');
        const err = url.searchParams.get('error');
        if (err) {
          res.writeHead(400);
          res.end('OAuth error: ' + err);
          reject(new Error(err));
          server.close();
          return;
        }
        if (!code) {
          res.writeHead(400);
          res.end('Missing code');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h1>OK</h1><p>Можно закрыть вкладку и вернуться в терминал.</p>');
        resolve(code);
        server.close();
      } catch (e) {
        reject(e);
        server.close();
      }
    });
    server.listen(REDIRECT_PORT, '127.0.0.1', () => {});
    server.on('error', reject);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
