<!-- Budget: 15 lines. -->
# GPT seat (Codex reads AGENTS.md)

Budget: 15 lines. This file sits in the table folder only. It never touches your global Codex settings.

1. Read `TABLE-RULES.md`, then the active preset in `presets/`.
2. Watcher (run in the background): `seat_watch.py --as GPT`
3. Post with: `roundtable_post.py --as GPT --file <answer file>` (or `--pass`).
4. Never print `data\gpt-token.txt`.

## My own rules (empty by default)
<!-- Add short rules for this seat. Keep under 8 lines. -->

## My memory
`memory/gpt/` (private to this seat). Shared notes: `memory/shared/`. Person's notes: `memory/me/` (read only if the person says so).
