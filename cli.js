// Agent board command line.
//   node cli.js check [--plain] [dir]  Startup check. Claude hook mode reads {cwd} from stdin; --plain prints text for Codex.
//   node cli.js turn-start             Claude/Codex UserPromptSubmit hook: records when the turn started.
//   node cli.js stop-check             Claude/Codex Stop hook: blocks the end of a turn that changed files without logging on the board.
//   node cli.js enable [dir]           Turn coordination on: create .agents/, link instructions, register, start dashboard.
//   node cli.js never [dir]            Remember "never for this project".
//   node cli.js list                   Show every recorded decision.
const fs = require('fs');
const os = require('os');
const path = require('path');
const lib = require('./lib');

const TEMPLATE = path.join(lib.HOME, 'template');
const POINTER = `
## Agent coordination
This folder is shared with Claude and Codex. When the user says "check the board", follow \`.agents/PROTOCOL.md\` and read \`.agents/BOARD.md\`. Log progress there and post tasks for the other agent there.
`;

function freshBoard(name) {
  return `# Agent Board — ${name}

Shared between Claude and Codex. Newest entries at the top of each section.
Rules for agents: see \`.agents/PROTOCOL.md\`.

## Tasks

| ID | Owner | Status | Task | Spawned by |
|---|---|---|---|---|

Status values: \`open\` → \`doing\` → \`done\` (or \`blocked: reason\`).

## Projects

| Project | Status | Start | ETA | Security review | Checked by | Reviewed by | Passed by |
| --- | --- | --- | --- | --- | --- | --- | --- |

## Work areas

| Task | Project | Area | Security review | Checked by | Reviewed by | Passed by |
| --- | --- | --- | --- | --- | --- | --- |

## Progress log

- ${new Date().toISOString().slice(0, 10)} System — Coordination enabled for ${name}.

## Handoffs / notes for the other agent

- (none yet)
`;
}

// Folders where asking makes no sense: home, drive roots, this tool's own folder.
function shouldSkip(dir) {
  const resolved = path.resolve(dir);
  return resolved === path.resolve(os.homedir()) || resolved === path.parse(resolved).root
    || lib.projectKey(resolved).startsWith(lib.projectKey(lib.HOME));
}

function addPointer(file) {
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (existing.includes('.agents/PROTOCOL.md')) return;
  fs.writeFileSync(file, existing + POINTER);
}

async function enable(dir) {
  lib.checkLocal(dir);
  if (shouldSkip(dir) || /[\r\n|]/.test(dir)) throw Error('Choose a separate project folder');
  const agentsDir = path.join(dir, '.agents');
  fs.mkdirSync(agentsDir, { recursive: true });
  for (const file of ['PROTOCOL.md']) {
    const target = path.join(agentsDir, file);
    if (!fs.existsSync(target)) fs.copyFileSync(path.join(TEMPLATE, file), target);
  }
  const board = path.join(agentsDir, 'BOARD.md');
  if (!fs.existsSync(board)) fs.writeFileSync(board, freshBoard(path.basename(dir)));
  addPointer(path.join(dir, 'CLAUDE.md'));
  addPointer(path.join(dir, 'AGENTS.md'));
  lib.setDecision(dir, 'enabled');
  const started = await lib.ensureServer();
  console.log(`Coordination enabled for ${path.basename(dir)}. Board: .agents/BOARD.md. Dashboard: http://127.0.0.1:${lib.PORT}${started ? ' (started)' : ''}`);
}

function readStdinJson() {
  try {
    const input = fs.readFileSync(0, 'utf8');
    return input.trim() ? JSON.parse(input) : {};
  } catch { return {}; }
}

const TURNS = path.join(lib.STATE, 'turns');
const SKIP_DIRS = new Set(['.git', '.agents', 'node_modules', '.next', 'dist', 'build', 'out', '.venv', 'venv', '__pycache__', '.cache', 'coverage']);
const SCAN_LIMIT = 30000;
const turnFile = (sessionId) => path.join(TURNS, `${String(sessionId).replace(/[^\w-]/g, '_')}.json`);

function boardFor(cwd) {
  if (!cwd) return null;
  const dir = path.resolve(cwd);
  if (lib.readRegistry().projects[lib.projectKey(dir)]?.decision !== 'enabled') return null;
  const board = path.join(dir, '.agents', 'BOARD.md');
  return fs.existsSync(board) ? { dir, board } : null;
}

function turnStart({ session_id: sessionId, cwd }) {
  if (!sessionId || !boardFor(cwd)) return;
  fs.mkdirSync(TURNS, { recursive: true });
  fs.writeFileSync(turnFile(sessionId), JSON.stringify({ start: Date.now() }));
}

// Files under dir changed since `since` (ms), skipping build/dependency folders. Catches shell edits too.
// Read timestamps in batches to limit concurrent file access.
async function filesChangedSince(dir, since) {
  const files = [];
  const walk = (folder) => {
    let entries;
    try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (files.length >= SCAN_LIMIT) return;
      const full = path.join(folder, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); } else files.push(full);
    }
  };
  walk(dir);
  const changed = [];
  for (let i = 0; i < files.length; i += 512) {
    const stats = await Promise.all(files.slice(i, i + 512).map((f) => fs.promises.stat(f).catch(() => null)));
    stats.forEach((st, j) => { if (st && st.mtimeMs > since) changed.push(files[i + j]); });
  }
  return changed;
}

async function stopCheck({ session_id: sessionId, cwd, stop_hook_active: alreadyReminded }) {
  if (alreadyReminded) return; // remind once per turn, never loop
  const project = boardFor(cwd);
  if (!project) return;
  let edited = [];
  let boardLogged = false;
  try {
    const { start } = JSON.parse(fs.readFileSync(turnFile(sessionId), 'utf8'));
    edited = edited.concat(await filesChangedSince(project.dir, start));
    boardLogged ||= fs.statSync(project.board).mtimeMs > start;
  } catch { /* no turn-start record: skip reminder */ }
  const others = new Set(edited.map(lib.projectKey));
  if (!others.size || boardLogged) return;
  const reason = `You changed ${others.size} file(s) this turn but did not log it on .agents/BOARD.md. `
    + 'Before finishing, add one line at the top of its Progress log: "- YYYY-MM-DD <Claude or Codex> — [Project] what was done, file paths, what\'s next", and update your task row if you have one. Then finish.';
  console.log(JSON.stringify({ decision: 'block', reason }));
}

async function check(dir, plain) {
  if (shouldSkip(dir)) return;
  const entry = lib.readRegistry().projects[lib.projectKey(dir)];
  const cli = `node "${path.join(lib.HOME, 'cli.js')}"`;
  let message;
  if (entry?.decision === 'never') return;
  if (entry?.decision === 'enabled') {
    await lib.ensureServer();
    message = `Agent coordination is ON for this project. Follow .agents/PROTOCOL.md: log progress on .agents/BOARD.md after each meaningful step and review your tasks when the user says "check the board". Dashboard: http://127.0.0.1:${lib.PORT}`;
  } else {
    message = `Agent coordination has not been set up for this folder (${path.basename(dir)}). At the start of your first response, ask the user once, in one short line, to choose: Enable coordination (shared board with Claude and Codex), Not now, or Never for this project. `
      + `Enable -> run: ${cli} enable "${dir}" . Never -> run: ${cli} never "${dir}" . Not now -> do nothing and do not ask again this session.`;
  }
  if (plain) return console.log(message);
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: message }, suppressOutput: true }));
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const plain = rest.includes('--plain');
  const dirArg = rest.find((a) => !a.startsWith('--'));
  if (command === 'stop-check') return stopCheck(readStdinJson());
  if (command === 'turn-start') return turnStart(readStdinJson());
  const dir = path.resolve(dirArg || (command === 'check' && !plain ? readStdinJson().cwd : undefined) || process.cwd());
  if (command === 'check') return check(dir, plain);
  if (command === 'enable') return enable(dir);
  if (command === 'never') { lib.setDecision(dir, 'never'); return console.log(`Coordination will not be offered again for ${path.basename(dir)}.`); }
  if (command === 'list') return console.log(JSON.stringify(lib.readRegistry(), null, 2));
  console.error('Usage: node cli.js check|turn-start|stop-check|enable|never|list [dir]');
  process.exitCode = 1;
}

main().catch(err => {
  console.error('agent-board: ' + err.message);
  if (!['turn-start', 'stop-check', 'check'].includes(process.argv[2])) process.exitCode = 1;
});
