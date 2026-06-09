'use strict';

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const VOTES_FILE = path.join(DATA_DIR, 'votes.json');

// Points awarded by rank position: 1st -> 3, 2nd -> 2, 3rd -> 1.
const RANK_POINTS = [3, 2, 1];

// Valid museum ids, loaded once from the seed data shipped with the frontend.
const MUSEUMS = JSON.parse(
  fs.readFileSync(path.join(PUBLIC_DIR, 'museums.json'), 'utf8')
);
const MUSEUM_IDS = new Set(MUSEUMS.map((m) => m.id));
const MUSEUM_NAME = new Map(MUSEUMS.map((m) => [m.id, m.name]));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// --- Persistence -----------------------------------------------------------
// Single-process write queue so concurrent submissions can't corrupt the file.
let writeChain = Promise.resolve();

async function readBallots() {
  try {
    const raw = await fsp.readFile(VOTES_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data.ballots) ? data.ballots : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function saveBallot(ballot) {
  // Chain the read-modify-write so it runs atomically relative to other saves.
  writeChain = writeChain.then(async () => {
    const ballots = await readBallots();
    const key = ballot.voter.trim().toLowerCase();
    const idx = ballots.findIndex((b) => b.voter.trim().toLowerCase() === key);
    if (idx >= 0) ballots[idx] = ballot; // re-voting replaces the old ballot
    else ballots.push(ballot);

    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = VOTES_FILE + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify({ ballots }, null, 2));
    await fsp.rename(tmp, VOTES_FILE); // atomic replace
    return { replaced: idx >= 0, total: ballots.length };
  });
  return writeChain;
}

// --- Tallying --------------------------------------------------------------
function tally(ballots) {
  const rows = new Map();
  for (const m of MUSEUMS) {
    rows.set(m.id, { id: m.id, name: m.name, points: 0, firsts: 0, seconds: 0, thirds: 0 });
  }
  for (const b of ballots) {
    b.choices.forEach((id, i) => {
      const row = rows.get(id);
      if (!row) return;
      row.points += RANK_POINTS[i] || 0;
      if (i === 0) row.firsts++;
      else if (i === 1) row.seconds++;
      else if (i === 2) row.thirds++;
    });
  }
  const standings = [...rows.values()].sort(
    (a, b) => b.points - a.points || b.firsts - a.firsts || a.name.localeCompare(b.name)
  );
  return { voters: ballots.length, standings };
}

// --- HTTP helpers ----------------------------------------------------------
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function validateBallot(payload) {
  if (!payload || typeof payload !== 'object') return 'Invalid request body.';
  const voter = typeof payload.voter === 'string' ? payload.voter.trim() : '';
  if (voter.length < 1) return 'Please enter your name.';
  if (voter.length > 60) return 'Name is too long.';
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length < 1 || choices.length > 3)
    return 'Pick between 1 and 3 museums, in order.';
  const seen = new Set();
  for (const id of choices) {
    if (!MUSEUM_IDS.has(id)) return 'Unknown museum in your ballot.';
    if (seen.has(id)) return 'You listed the same museum twice.';
    seen.add(id);
  }
  return null;
}

// --- Static files ----------------------------------------------------------
async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/') rel = '/index.html';
  if (rel === '/results') rel = '/results.html';
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const data = await fsp.readFile(full);
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>404 Not Found</h1>');
  }
}

// --- Router ----------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = req.url || '/';

  try {
    if (req.method === 'GET' && url === '/api/results') {
      const ballots = await readBallots();
      return sendJson(res, 200, tally(ballots));
    }

    if (req.method === 'GET' && url === '/api/health') {
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && url === '/api/vote') {
      let payload;
      try {
        payload = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON.' });
      }
      const problem = validateBallot(payload);
      if (problem) return sendJson(res, 400, { error: problem });

      const ballot = {
        voter: payload.voter.trim(),
        choices: payload.choices,
        ts: new Date().toISOString(),
      };
      const result = await saveBallot(ballot);
      return sendJson(res, 200, {
        ok: true,
        replaced: result.replaced,
        voters: result.total,
        named: ballot.choices.map((id) => MUSEUM_NAME.get(id)),
      });
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res, url);
    }

    res.writeHead(405).end('Method Not Allowed');
  } catch (err) {
    console.error('Request error:', err);
    sendJson(res, 500, { error: 'Server error.' });
  }
});

server.listen(PORT, () => {
  console.log(`Museum vote running on http://0.0.0.0:${PORT}  (data: ${VOTES_FILE})`);
});
