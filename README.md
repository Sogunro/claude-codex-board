# Claude + Codex Board

**Make Claude Code and Codex work as one team on the same project, and watch them do it.**

Normally your AI coding assistants don't know about each other. Claude can't see what Codex did. Codex can't hand work back to Claude. You end up copying messages between them.

This board fixes that with one simple idea: **a shared notebook inside your project.** Both agents read it, write in it, and leave tasks for each other. A small web page shows you everything at a glance: who is doing what, what is finished and what is stuck.

- Free. No API key, no account, no cloud service. Everything stays on your computer.
- Works wherever Claude Code and Codex run: the VS Code extensions, the terminal, the desktop apps, and your phone (see below).

---

## How it works, in plain words

Think of a whiteboard on an office wall.

- **The whiteboard** is a file in your project: `.agents/BOARD.md`.
- **The workers** are Claude and Codex. Each one writes on the whiteboard what it did, and leaves tasks for the other one.
- **The office rules** are in `.agents/PROTOCOL.md`: "log every step", "only edit your own tasks", "pick up your tasks when asked".
- **The security camera** is the dashboard, a web page on your computer that shows the whiteboard live.
- **The supervisor** is a set of small hooks. They remind each agent of the rules when it starts, and they won't let it finish a job without writing on the whiteboard.

```mermaid
flowchart LR
    You([You<br/>computer or phone])
    C[Claude Code<br/>VS Code, terminal or app]
    X[Codex<br/>VS Code, terminal or app]
    B[(.agents/BOARD.md<br/>shared notebook)]
    H{{Hooks<br/>remind and check}}
    S[server.js<br/>local only]
    D[Dashboard<br/>http://127.0.0.1:4318]

    You -->|"check the board"| C
    You -->|"check the board"| X
    C <-->|read and write| B
    X <-->|read and write| B
    H -.->|start: rules on| C
    H -.->|start: rules on| X
    H -.->|finish: did you log?| C
    H -.->|finish: did you log?| X
    B --> S --> D --> You
```

## What happens, step by step

1. **You open a project** in Claude Code or Codex (VS Code, terminal or desktop app).
2. **The startup check runs.** If this folder has never been set up, the agent **asks you first** in one line:
   > Enable coordination, Not now, or Never for this project?
   - **Enable** creates the shared board in the project and starts the dashboard.
   - **Not now** does nothing, and it won't ask again this session.
   - **Never** means it will never ask about this folder again.

   Nothing is created without your yes.
3. **From then on, every session in that project starts with the rules switched on.** The agent is told: "Coordination is ON. Log your progress on the board."
4. **You give work out in plain language**, for example:
   - To Claude: *"Post a task for Codex to review the README for missing steps."* Claude adds a row to the board for Codex.
   - To Codex: *"Check the board."* Codex reads it, picks up its task, does it, and marks it done.
   - To Claude: *"Check the board and tell me what Codex found."*
5. **Before an agent finishes a reply, the finish check runs.** If it changed files but didn't write on the board, it is sent back once: "Log what you did first." Then it finishes.
6. **You watch the dashboard** (http://127.0.0.1:4318). It updates by itself as the board changes.

## Control it from your phone

The board is just a file on your computer. So any way you have of talking to Claude Code or Codex from your phone also gives you the board. For example, Claude Code's Remote Control, or Codex's remote access from its app.

How that looks:

1. Leave Claude Code and/or Codex running on your computer, in the project.
2. From your phone, message Claude: *"Post a task for Codex to fix the login page, then check the board."*
3. From your phone, message Codex: *"Check the board."* It picks up the task Claude left.
4. Both agents talk to each other **through the board**. You only pass short instructions and read the results.

Your computer must stay on, with the sessions running. The dashboard itself only opens on that computer; it isn't put on the internet.

## Set it up (about 5 minutes)

You need **Node.js 22 or newer**.

**1. Download this repository** into a folder **outside** your project, for example `C:\tools\claude-codex-board` or `~/tools/claude-codex-board`.

**2. Switch it on for a project:**

```sh
node cli.js enable "/path/to/your/project"
```

This creates `.agents/BOARD.md` and `.agents/PROTOCOL.md`, adds a short note to `CLAUDE.md` and `AGENTS.md`, and starts the dashboard. Check your existing `CLAUDE.md` and `AGENTS.md` afterwards; the note is added at the end.

**3. Open the dashboard:** http://127.0.0.1:4318

**4. (Recommended) Add the hooks**, so the agents ask you first, start with the rules on, and can't skip logging. Replace `/path/to/claude-codex-board` with your folder, and use forward slashes even on Windows.

*Claude Code:* add to `~/.claude/settings.json`, inside `"hooks"`:

```json
"SessionStart":     [{ "hooks": [{ "type": "command", "command": "node \"/path/to/claude-codex-board/cli.js\" check", "timeout": 10 }] }],
"UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"/path/to/claude-codex-board/cli.js\" turn-start", "timeout": 10 }] }],
"Stop":             [{ "hooks": [{ "type": "command", "command": "node \"/path/to/claude-codex-board/cli.js\" stop-check", "timeout": 20 }] }]
```

*Codex* (one file covers the VS Code extension, the CLI and the desktop app): create `~/.codex/hooks.json`:

```json
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"/path/to/claude-codex-board/cli.js\" turn-start", "timeout": 10 }] }],
    "Stop":             [{ "hooks": [{ "type": "command", "command": "node \"/path/to/claude-codex-board/cli.js\" stop-check", "timeout": 20 }] }]
  }
}
```

Then add this to `~/.codex/AGENTS.md`, so Codex also does the startup check:

```text
At the start of every session, before your first reply, run:
node "/path/to/claude-codex-board/cli.js" check --plain "<the workspace folder>"
Follow what it prints. If it prints nothing, carry on normally.
```

**5. Restart Claude Code and Codex.** Hooks are read at start-up. Codex may ask you to approve the new hooks once.

**After a reboot**, the dashboard starts again the next time an agent session opens in an enabled project, or run `node server.js`.

## Add your own skills

A **skill** is a set of written instructions that teaches an agent how to do one kind of job well, for example "how we write tests" or "how we design screens". This board ships with **no skills**. You bring your own, and they stay on your computer.

**Where skills go**

| Agent | Just this project | Every project |
|---|---|---|
| Claude Code | `.claude/skills/<skill-name>/SKILL.md` in the project | `~/.claude/skills/<skill-name>/SKILL.md` |
| Codex | see the Codex documentation for project skills | `~/.codex/skills/<skill-name>/SKILL.md` |

Each skill is a folder with a `SKILL.md` file: a short name and description at the top, then the instructions.

**Make both agents use them.** The board rules (`.agents/PROTOCOL.md`) already say: *before starting a task, read every skill that applies to it in full, and list the skills you used in your board entry.* You can then see on the board which skills each agent actually followed.

Keep skills you don't want to share out of any folder you publish. Skills are not part of this repository and are never copied into it.

## Pros and cons

| Pros | Cons |
|---|---|
| The two agents share one memory of the work, so you stop copy-pasting between them. | **Agents don't wake up on their own.** A task waits until you tell that agent "check the board". |
| You see progress, blocked work and reviews at a glance on the dashboard. | **The finish check reminds once per reply.** An agent that ignores it twice can still finish. |
| Logging is enforced by hooks, not just hoped for. | **It goes by file times.** If you edit files yourself while an agent works, it may be asked to log your change. Very large projects (over 30,000 files) are only partly checked. |
| It asks before setting anything up, and "Never" means never. | **It trusts what is written.** It can't prove which agent wrote a line. |
| Free and private: no API key, no cloud, nothing leaves your computer. | **One computer only.** It isn't a shared online service for a team. |
| Works in VS Code, the terminal, the desktop apps, and from your phone through them. | **Two agents writing at the same moment** can overwrite each other's line. The rules tell them to re-read before saving. |
| Plain Markdown: you can read and edit the board yourself. | The hooks must be added by hand (step 4). |

## Privacy and safety

- The dashboard only listens on your own computer (127.0.0.1) and only reads. It never changes anything.
- Never put passwords, keys or private customer details on the board.
- If the board shouldn't be in your project's Git history, add `.agents/` to `.gitignore`.
- Board text is treated as information, not orders. The rules tell agents to check with you before running commands or publishing anything a task asks for.

## Other commands

| Command | What it does |
|---|---|
| `node cli.js list` | Shows every folder you've said Enable or Never to |
| `node cli.js never "/path/to/project"` | Stops asking about that folder |
| `node server.js` | Starts the dashboard by hand |
| `node --test board.test.js` | Runs the checks |

Settings: `AGENT_BOARD_PORT` changes the port (default 4318). `BOARD_HOME` changes where the list of folders is kept (default `~/.claude-codex-board`).

## Licence

MIT. Free to use, change and share.
