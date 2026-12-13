# Claude + Codex Board

Give Claude Code and Codex a shared task list in one local workspace. See who is working, what is blocked and who reviewed each change. The agents write Markdown. The dashboard reads it.

## Start in a minute

Install Node.js 22 or newer. Download and extract this repository outside the project you want to coordinate. From the extracted folder run

```sh
node cli.js enable "../my-project"
```

Replace `../my-project` with an existing, trusted project folder. Open [the dashboard](http://127.0.0.1:4318) and start fresh Claude Code and Codex sessions in that project. No dependency installation or API key is needed for the board. The agents use their own accounts.

1. Ask Claude to “Post a task for Codex to review the README for missing setup steps. Put it under Documentation.”
2. Tell Codex “Check the board and report your findings there.”
3. Ask Claude to “Check the board and summarize the handoff.”

The dashboard refreshes on file changes. Agents read assignments when prompted. A task does not launch a worker or synchronize chat history.

## How it fits together

```text
Claude Code  <-->  .agents/BOARD.md  <-->  Codex
                         |
                    server.js
                         |
                 browser dashboard
```

- `cli.js enable` creates the board and [protocol](template/PROTOCOL.md) if missing and appends a short pointer to CLAUDE.md and AGENTS.md. Review existing files first. The command also starts the local server.
- `lib.js` reads the tables. Keep the header rows and trailing pipes. Use unique task IDs, one line per entry, and no pipes inside cells. Match the project title across tables. ETA shows elapsed time, and review names are manually recorded.
- `server.js` serves the read-only dashboard. Run `node server.js` to restart after reboot. Set AGENT_BOARD_PORT consistently to change ports. Use unique folder names across projects.
- `node cli.js list` shows the local registry in ~/.claude-codex-board. Set BOARD_HOME to use a separate state directory. Run one registration at a time.
- `node cli.js never "../my-project"` hides the folder and silences future startup prompts. Existing files remain. To fully opt out, remove the added Agent coordination sections from both instruction files.

## Optional session integration

No global settings are installed. In your own startup instructions ask the agent to run `node "/absolute/path/to/cli.js" check --plain "."` from the project root and follow the prompt. New folders have three choices — enable, skip this session or never ask again.

For clients supporting JSON hooks, configure commands using the absolute path to cli.js. Hook input is JSON on standard input.

| Event | Command suffix | Effect |
| --- | --- | --- |
| SessionStart | check | Returns Claude-style context using cwd |
| UserPromptSubmit | turn-start | Records the time for cwd and session_id |
| Stop | stop-check | Requests a progress entry when project files changed |

The optional reminder compares timestamps on up to 30,000 files. Concurrent edits can cause extra or missed reminders. It never verifies who wrote an entry.

## Privacy and limits

Use trusted folders on a single-user machine. Local processes can read enabled boards and paths. Keep the port private. Review changes before committing project files and exclude .agents/ from project Git tracking if the board should stay private. Never put credentials on the board. Coordinate edits to avoid simultaneous writes. This is file-based coordination without an MCP service or automatic worker launcher.

Run `node --test board.test.js` from this folder to check the parser and setup. No build step is required.
