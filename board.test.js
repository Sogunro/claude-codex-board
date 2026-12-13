const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseBoard } = require('./lib');

test('connects tasks, progress and incomplete reviews', () => {
  const board = parseBoard(`## Tasks
| T001 | Claude | open | Review docs | Codex |

## Work areas
| Task | Project | Area | Security review | Checked by | Reviewed by | Passed by |
| --- | --- | --- | --- | --- | --- | --- |
| T001 | Demo | Docs | Passed | Claude | | |

## Progress log
- 2026-01-01 Claude — Started
`);
  assert.equal(board.tasks[0].security, 'Sign-off incomplete');
  assert.equal(board.projects[0].title, 'Demo');
  assert.equal(board.progress[0].text, 'Started');
});

test('setup preserves notes and uses only the test registry', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'board-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Demo Project');
  fs.mkdirSync(dir);
  const notes = path.join(dir, 'CLAUDE.md');
  fs.writeFileSync(notes, 'Existing notes');
  const listener = require('node:net').createServer(socket => socket.end());
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  t.after(() => listener.close());
  const env = { ...process.env, BOARD_HOME: root, AGENT_BOARD_PORT: String(listener.address().port) };
  const run = (...args) => require('node:child_process').execFileSync(process.execPath,
    [path.join(__dirname, 'cli.js'), ...args, dir], { env, encoding: 'utf8' });
  assert.match(run('check', '--plain'), /Not now/);
  run('enable');
  const board = path.join(dir, '.agents', 'BOARD.md');
  fs.appendFileSync(board, 'Keep this');
  run('enable');
  assert.match(fs.readFileSync(board, 'utf8'), /Keep this/);
  const text = fs.readFileSync(notes, 'utf8');
  assert.ok(text.startsWith('Existing notes'));
  assert.equal(text.split('## Agent coordination').length, 2);
  assert.match(run('check', '--plain'), /is ON/);
  run('never');
  assert.equal(run('check', '--plain'), '');
});
