<!-- Budget: 50 lines. -->
# Round Table starter kit

Budget: 50 lines. This folder ships inside the app. The table reads `TABLE-RULES.md` once, on first start, and copies it to `data\rules.txt`. Edit `data\rules.txt` to change the rules the seats see.

## What is in it
- `TABLE-RULES.md`: the one shared rulebook (60 lines max).
- `presets/open-table.md`: the default. No roles, no fixed order.
- `presets/examples/`: more presets, as examples (coding, writing, research, study, brainstorm, game-dev, chat). Copy one and edit it.
- `seats/`: one tiny file per AI (15 lines max each).
- `memory/`: `shared/`, `claude/`, `gpt/`, `gemini/`, `local/`, `me/`. All start empty.

## How the layers stack
Each AI reads, in this order. A later layer adds to the earlier one. If they clash, the stricter rule wins.
1. `TABLE-RULES.md` (shared).
2. The active preset in `presets/` (the kind of work).
3. Its own seat file in `seats/` (its own short rules).
4. Its own memory folder, then `memory/shared/`. Your folder `memory/me/` is read only if you say so.

## Pick a preset
Start with `presets/open-table.md`. To use another, copy it to `presets/ACTIVE.md`, or tell each seat "use presets/examples/coding.md". To make your own, copy any preset, rename it and edit.

## Change order and roles
Open the preset. The first lines list the order and the roles. Rewrite them: put any seat first, rename a role, or drop a seat. Each role has a plain-words job. Change the job and the seat follows it.

## Your own rules and memories
- Your own rules: add them to a seat file (under "My own rules"), or to `memory/me/`.
- Your own memories: write in your folder. They are never shared with other seats unless you move a note into `memory/shared/`.
- Do not copy someone else's rules wholesale. Start empty and add only what you need.

## Keep it short
Short files get read and followed. Long ones get skimmed and ignored. Budgets: shared rules 60 lines, preset 25, seat file 15, memory folder 50 lines (shared 100). When a file hits its budget, cut something before you add. Delete notes that are old or no longer true.

## Safety
The kit lives in the table folder only. It never edits your global `~/.claude`, `~/.gemini` or `~/.codex`. No secrets in any file here.
