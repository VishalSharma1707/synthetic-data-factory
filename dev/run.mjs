// Runs the whole app on one PC without Docker, for development and practice only.
// The database is an in-process PostgreSQL, and sign-in is a FAKE page that asks for no password.
// Everything listens on this PC only. Never use this on a server: use docker compose there.
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const HOST = '127.0.0.1';
// SDF_PORT_OFFSET=100 runs a second, separate copy beside the first
const OFFSET = Number(process.env.SDF_PORT_OFFSET ?? 0);
const PORTS = { web: 8080 + OFFSET, signIn: 8081 + OFFSET, ai: 18000 + OFFSET, api: 18090 + OFFSET, db: 55432 + OFFSET };
const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data', OFFSET ? `dev-${OFFSET}` : 'dev');
const RUN = path.join(DATA, 'run'); // copies, so rebuilding does not disturb a running app
const SARJAN = process.env.SDF_PYTHON_HOME ?? path.join(os.homedir(), 'Desktop', 'SARJAN');

const stop = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

// --- What must exist first
const jarFolder = path.join(ROOT, 'backend', 'target');
const jar = fs.existsSync(jarFolder) && fs.readdirSync(jarFolder).find((f) => f.endsWith('.jar'));
if (!jar) stop('The backend is not built. In Git Bash, in the backend folder, run:  ./mvnw package');
const site = path.join(ROOT, 'frontend', 'dist', 'frontend', 'browser');
if (!fs.existsSync(path.join(site, 'index.html')))
  stop('The website is not built. In the frontend folder, run:  npm.cmd ci  and then  npm.cmd run build');
const python = path.join(SARJAN, 'venv', 'Scripts', 'python.exe');
if (!fs.existsSync(python)) stop(`Python was not found at ${python}`);
const java = findJava();

const inUse = (port) =>
  new Promise((resolve) => {
    const probe = http.createServer().once('error', () => resolve(true));
    probe.listen(port, HOST, () => probe.close(() => resolve(false)));
  });
for (const port of Object.values(PORTS))
  if (await inUse(port)) stop(`Port ${port} is in use. Is the app already running in another window? Close that one first.`);

fs.rmSync(RUN, { recursive: true, force: true });
fs.cpSync(path.join(jarFolder, jar), path.join(RUN, 'api.jar'));
fs.cpSync(site, path.join(RUN, 'site'), { recursive: true });
fs.writeFileSync(path.join(RUN, 'site', 'config.json'), JSON.stringify({ keycloakUrl: `http://localhost:${PORTS.signIn}` }));
const ai = path.join(SARJAN, OFFSET ? `ai-service-${OFFSET}` : 'ai-service');
fs.cpSync(path.join(ROOT, 'ai-service', 'app'), path.join(ai, 'app'), { recursive: true });

// --- Database, kept between runs
const schema = fs.readFileSync(path.join(ROOT, 'backend/src/main/resources/db/migration/V1__core_schema.sql'), 'utf8');
const version = crypto.createHash('sha256').update(schema).digest('hex');
const versionFile = path.join(DATA, 'schema-version');
const fresh = !fs.existsSync(versionFile) || fs.readFileSync(versionFile, 'utf8') !== version;
if (fresh) {
  if (fs.existsSync(versionFile)) console.log('The database design has changed, so local practice data is being reset.');
  for (const folder of ['db', 'files', 'schema-version']) fs.rmSync(path.join(DATA, folder), { recursive: true, force: true });
}
const db = await PGlite.create(path.join(DATA, 'db'));
if (fresh) {
  await db.exec(schema);
  fs.writeFileSync(versionFile, version);
}
await new PGLiteSocketServer({ db, port: PORTS.db, host: HOST, maxConnections: 20 }).start();

// --- Fake sign-in, speaking just enough OpenID Connect
const ISSUER = `http://localhost:${PORTS.signIn}/realms/sdf`;
const ROLES = { requester: 'DATA_REQUESTER', owner: 'DATA_OWNER', privacy: 'PRIVACY_OFFICER' };
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (user, nonce) => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: ISSUER, aud: ['sdf-api', 'sdf-web'], sub: user, preferred_username: user, roles: [ROLES[user]], iat: now, exp: now + 8 * 3600, nonce };
  const body = `${base64({ alg: 'RS256', kid: 'dev', typ: 'JWT' })}.${base64(claims)}`;
  return `${body}.${crypto.sign('sha256', Buffer.from(body), privateKey).toString('base64url')}`;
};
const codes = new Map();
const refreshTokens = new Map(); // the website signs people out again if it gets none
const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

http
  .createServer((request, response) => {
    const url = new URL(request.url, ISSUER);
    const site = `http://localhost:${PORTS.web}`;
    const cors = { 'Access-Control-Allow-Origin': site, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,dpop' };
    const send = (status, type, body, headers = {}) => response.writeHead(status, { 'content-type': type, ...headers }).end(body);
    if (request.method === 'OPTIONS') return send(204, 'text/plain', '', cors);
    if (url.pathname.endsWith('/certs'))
      return send(200, 'application/json', JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'dev', alg: 'RS256', use: 'sig' }] }));
    if (url.pathname.endsWith('/auth')) {
      const back = url.searchParams.get('redirect_uri') ?? '';
      if (!back.startsWith(`${site}/`)) return send(400, 'text/plain', 'Unknown site');
      const links = Object.entries(ROLES).map(([user, role]) => {
        const code = crypto.randomUUID();
        codes.set(code, { user, nonce: url.searchParams.get('nonce') });
        const target = `${back}#state=${encodeURIComponent(url.searchParams.get('state') ?? '')}&session_state=dev&code=${code}&iss=${encodeURIComponent(ISSUER)}`;
        return `<p><a href="${escapeHtml(target)}">${user}</a> &ndash; ${role.toLowerCase().replace('_', ' ')}</p>`;
      });
      return send(200, 'text/html', `<title>Practice sign-in</title><body style="font:18px system-ui;margin:4rem auto;max-width:30rem"><h1>Practice sign-in</h1><p>No password needed. Choose who you are:</p>${links.join('')}`);
    }
    if (url.pathname.endsWith('/logout')) {
      const back = url.searchParams.get('post_logout_redirect_uri') ?? '';
      return response.writeHead(302, { location: back.startsWith(`${site}/`) ? back : `${site}/` }).end();
    }
    if (url.pathname.endsWith('/token')) {
      let body = '';
      request.on('data', (part) => (body += part));
      request.on('end', () => {
        const form = new URLSearchParams(body);
        const known = codes.get(form.get('code')) ?? refreshTokens.get(form.get('refresh_token'));
        codes.delete(form.get('code'));
        if (!known) return send(400, 'application/json', '{"error":"invalid_grant"}', cors);
        const value = token(known.user, known.nonce);
        const refresh = `${base64({ alg: 'none' })}.${base64({ exp: Math.floor(Date.now() / 1000) + 8 * 3600, id: crypto.randomUUID() })}.dev`;
        refreshTokens.set(refresh, known);
        send(200, 'application/json', JSON.stringify({ access_token: value, id_token: value, refresh_token: refresh, token_type: 'Bearer', expires_in: 8 * 3600 }), cors);
      });
      return;
    }
    send(404, 'text/plain', 'Not found', cors);
  })
  .listen(PORTS.signIn, HOST);

// --- Website and API on one address, as nginx does on the server
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html', '.ico': 'image/x-icon' };
http
  .createServer((request, response) => {
    if (request.url.startsWith('/api/')) {
      const onward = http.request({ host: HOST, port: PORTS.api, path: request.url, method: request.method, headers: request.headers }, (reply) => {
        response.writeHead(reply.statusCode, reply.headers);
        reply.pipe(response);
      });
      onward.on('error', () => response.writeHead(502).end());
      return request.pipe(onward);
    }
    const base = path.join(RUN, 'site');
    const wanted = path.join(base, decodeURIComponent(request.url.split('?')[0]));
    const file = wanted.startsWith(base) && fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(base, 'index.html');
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  })
  .listen(PORTS.web, HOST);

// --- Python and Java
const secret = crypto.randomUUID();
const children = [
  start('AI service', python, ['-m', 'uvicorn', 'app.main:app', '--host', HOST, '--port', String(PORTS.ai)], ai, {
    AI_SERVICE_TOKEN: secret,
    PYTHONDONTWRITEBYTECODE: '1',
  }),
  start('API', java, [`-Djdk.net.unixdomain.tmpdir=${os.homedir()}`, '-jar', path.join(RUN, 'api.jar')], DATA, {
    SERVER_PORT: String(PORTS.api),
    OIDC_ISSUER: ISSUER,
    OIDC_JWKS_URL: `${ISSUER}/protocol/openid-connect/certs`,
    SERVER_ADDRESS: HOST,
    // prepareThreshold=0: the in-process database shares one session between connections
    DB_URL: `jdbc:postgresql://${HOST}:${PORTS.db}/postgres?sslmode=disable&prepareThreshold=0`,
    DB_USER: 'postgres',
    DB_PASSWORD: 'not-checked-locally',
    SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE: '4',
    SPRING_FLYWAY_ENABLED: 'false',
    SDF_STORAGE_DIR: path.join(DATA, 'files'),
    AI_SERVICE_URL: `http://${HOST}:${PORTS.ai}`,
    AI_SERVICE_TOKEN: secret,
  }),
];

function start(name, program, args, cwd, env) {
  const log = fs.openSync(path.join(DATA, `${name.toLowerCase().replace(' ', '-')}.log`), 'w');
  const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', log, log] });
  child.on('error', (error) => finish(`${name} could not start: ${error.message}`));
  child.on('exit', () => finish(`${name} stopped. See the log files in ${DATA}`));
  return child;
}

let finishing = false;
async function finish(message) {
  if (finishing) return;
  finishing = true;
  console.log(`\n${message}`);
  children.forEach((child) => child.kill());
  await db.close();
  process.exit(0);
}
process.on('SIGINT', () => finish('Stopped.'));

function findJava() {
  const folder = 'C:/Program Files/Eclipse Adoptium';
  const found = fs.existsSync(folder) && fs.readdirSync(folder).find((name) => name.startsWith('jdk-25'));
  return found ? path.join(folder, found, 'bin', 'java.exe') : 'java';
}

console.log('Starting. This takes about 15 seconds...');
const ready = async (url) => (await fetch(url).catch(() => null))?.ok;
for (let tries = 0; tries < 60; tries++) {
  if ((await ready(`http://${HOST}:${PORTS.api}/actuator/health`)) && (await ready(`http://${HOST}:${PORTS.ai}/health`))) {
    const address = `http://localhost:${PORTS.web}`;
    if (!process.argv.includes('--no-browser')) spawn('explorer.exe', [address], { stdio: 'ignore' }).on('error', () => {});
    console.log(`\nReady. Your browser should open now. If not, go to  ${address}\nKeep this window open. Press Ctrl+C here to stop the app.`);
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
  if (tries === 59) finish(`The app did not start in time. See the log files in ${DATA}`);
}
