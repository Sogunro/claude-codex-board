// Central dashboard server for every enabled project. Local only, no AI usage.
// GET /api/projects             -> enabled projects with task counts
// GET /api/board?project=<name> -> one project's parsed board (default: first enabled)
// GET /board.json               -> same as /api/board (kept for the existing page)
// GET /api/events               -> server-sent events: "change" when any board file changes
// GET /                         -> view/index.html
const http = require('http');
const fs = require('fs');
const path = require('path');
const { PORT, HOME, enabledProjects, readProjectBoard } = require('./lib');

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function summary(project) {
  try {
    const board = readProjectBoard(project.path);
    const count = (prefix) => board.tasks.filter((t) => t.status.startsWith(prefix)).length;
    return { name: project.name, path: project.path, open: count('open'), doing: count('doing'), done: count('done'),
      blocked: count('blocked'), workers: board.workers.length, updated: board.updated };
  } catch (err) {
    return { name: project.name, path: project.path, error: `Board unreadable: ${err.code || err.message}` };
  }
}

// Push: browsers subscribe to /api/events and get a "change" message whenever any board changes.
const subscribers = new Set();
const watched = new Map();
let pending;
function notify(projectName) {
  clearTimeout(pending); // agents write in bursts; send one message per burst
  pending = setTimeout(() => {
    for (const res of subscribers) res.write(`event: change\ndata: ${JSON.stringify({ project: projectName })}\n\n`);
  }, 150);
}
function watchProjects() {
  const projects = enabledProjects();
  for (const [dir, watcher] of watched) {
    if (!projects.some(p => p.path === dir)) {
      watcher.close();
      watched.delete(dir);
      notify('');
    }
  }
  for (const project of projects) {
    if (watched.has(project.path)) continue;
    try {
      watched.set(project.path, fs.watch(path.join(project.path, '.agents'), {}, () => notify(project.name)));
      notify(project.name);
    } catch { /* board folder missing; retried on the next pass */ }
  }
}
watchProjects();
setInterval(watchProjects, 10000); // pick up newly enabled projects
setInterval(() => { for (const res of subscribers) res.write(': keep-alive\n\n'); }, 25000);

http.createServer((req, res) => {
  const host = '127.0.0.1:' + PORT;
  if (req.method !== 'GET' || req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)) return json(res, 403, {});
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  let url;
  try { url = new URL(req.url, 'http://' + host); } catch { return json(res, 400, {}); }
  const projects = enabledProjects();

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 3000\n\n');
    subscribers.add(res);
    return req.on('close', () => subscribers.delete(res));
  }

  if (url.pathname === '/api/projects') return json(res, 200, projects.map(summary));

  if (url.pathname === '/api/board' || url.pathname === '/board.json') {
    const wanted = url.searchParams.get('project');
    const project = wanted ? projects.find((p) => p.name === wanted) : projects[0];
    if (!project) return json(res, 404, { error: wanted ? `No enabled project named ${wanted}` : 'No enabled projects' });
    try { return json(res, 200, { project: project.name, ...readProjectBoard(project.path) }); }
    catch (err) { return json(res, 500, { error: `Board unreadable: ${err.code || err.message}` }); }
  }

  if (url.pathname !== '/') return json(res, 404, {});
  const page = path.join(HOME, 'view', 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(page).on('error', () => res.end('Dashboard page missing: view/index.html')).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Agent board: http://127.0.0.1:${PORT}`));
