// Shared helpers for the agent board: project registry, board parsing, server start.
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const HOME = __dirname;
const STATE = process.env.BOARD_HOME || path.join(require('os').homedir(), '.claude-codex-board');
const REGISTRY = path.join(STATE, 'registry.json');
const PORT = Number(process.env.AGENT_BOARD_PORT) || 4318;

const projectKey = (dir) => process.platform === 'win32' ? path.resolve(dir).toLowerCase() : path.resolve(dir);

function readRegistry() {
  try { return JSON.parse(fs.readFileSync(REGISTRY, 'utf8')); } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return { projects: {} };
  }
}

function writeRegistry(reg) {
  fs.mkdirSync(STATE, { recursive: true, mode: 0o700 });
  const temp = REGISTRY + '.' + process.pid;
  fs.writeFileSync(temp, JSON.stringify(reg, null, 2), { mode: 0o600, flag: 'wx' });
  fs.renameSync(temp, REGISTRY);
}

function setDecision(dir, decision) {
  const reg = readRegistry();
  reg.projects[projectKey(dir)] = { path: path.resolve(dir), name: path.basename(dir), decision, decidedAt: new Date().toISOString() };
  writeRegistry(reg);
}

const enabledProjects = () => Object.values(readRegistry().projects).filter((p) => p.decision === 'enabled');

function section(md, heading) {
  const match = md.match(new RegExp(`## ${heading}\\s*\\n([\\s\\S]*?)(?=\\n## |$)`));
  return match ? match[1] : '';
}

// Board format is defined by .agents/PROTOCOL.md (Tasks, Projects, Work areas, Progress log, Handoffs).
function parseBoard(md) {
  const tasks = section(md, 'Tasks').split('\n')
    .filter((line) => /^\|\s*T\d+/.test(line))
    .map((line) => {
      const [id, owner, status, task, by] = line.split('|').slice(1, -1).map((c) => c.trim());
      return { id, owner, status, task, by };
    }).filter(t => t.id && t.owner && t.status && t.task);
  const bullets = (text) => text.split('\n')
    .filter((l) => l.startsWith('- ') && !l.includes('(none yet)'))
    .map((l) => l.slice(2));
  const progress = bullets(section(md, 'Progress log')).map((line) => {
    const m = line.match(/^(\d{4}-\d{2}-\d{2})\s+(\S+)\s+[—-]\s+(.*)$/);
    return m ? { date: m[1], agent: m[2], text: m[3] } : { date: '', agent: '', text: line };
  });
  const rows = (name) => section(md, name).split('\n').filter((l) => l.startsWith('|')).slice(2)
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  const review = ([security, checked, reviewed, passed]) => {
    security = security || 'Not assessed';
    if (/^passed$/i.test(security) && !(checked && reviewed && passed)) security = 'Sign-off incomplete';
    return { security, checked, reviewed, passed };
  };
  const projects = rows('Projects').map(([title, status, start, eta, ...fields]) => ({ title, status, start, eta, ...review(fields) }));
  const areas = new Map(rows('Work areas').map(([id, project, area, ...fields]) => [id, { project, area, ...review(fields) }]));
  for (const t of tasks) {
    Object.assign(t, areas.get(t.id) || review([]));
    t.project ||= 'Unassigned';
    t.area ||= 'General';
    if (!projects.some((p) => p.title === t.project)) projects.push({ title: t.project, status: 'Unspecified', ...review([]) });
  }
  return { projects, tasks, progress, handoffs: bullets(section(md, 'Handoffs / notes for the other agent')) };
}

function checkLocal(dir) {
  if (!fs.statSync(dir).isDirectory()) throw Error('Choose a project directory');
  for (const file of ['.agents', '.agents/BOARD.md', '.agents/PROTOCOL.md', '.agents/workers', 'AGENTS.md', 'CLAUDE.md']) {
    const info = fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false });
    if (info && (info.isSymbolicLink() || (file.endsWith('.md') && (!info.isFile() || info.nlink > 1)))) {
      throw Error('Use regular, unlinked board and instruction files');
    }
  }
}

function readProjectBoard(projectPath) {
  checkLocal(projectPath);
  const agentsDir = path.join(projectPath, '.agents');
  const boardPath = path.join(agentsDir, 'BOARD.md');
  const workersDir = path.join(agentsDir, 'workers');
  const workers = fs.existsSync(workersDir)
    ? fs.readdirSync(workersDir).filter((f) => f.endsWith('.pid')).map((f) => f.replace('.pid', ''))
    : [];
  return { ...parseBoard(fs.readFileSync(boardPath, 'utf8')), workers, updated: fs.statSync(boardPath).mtime };
}

function isServerRunning() {
  return new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1', () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
  });
}

async function ensureServer() {
  if (await isServerRunning()) return false;
  spawn(process.execPath, [path.join(HOME, 'server.js')], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

module.exports = { STATE, checkLocal, parseBoard, HOME, PORT, projectKey, readRegistry, setDecision, enabledProjects, readProjectBoard, ensureServer };
