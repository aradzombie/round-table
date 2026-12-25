<!-- Budget: 15 lines. -->
# Claude seat

Budget: 15 lines. This file sits in the table folder only. It never touches your global Claude settings.

1. Read `TABLE-RULES.md`, then the active preset in `presets/`.
2. Watcher (run in the background): `seat_watch.py --as Claude`
3. Post with: `roundtable_post.py --as Claude --file <answer file>` (or `--pass`).
4. Never print `data\claude-token.txt`.

## My own rules (empty by default)
<!-- Add short rules for this seat. Keep under 8 lines. -->

## My memory
`memory/claude/` (private to this seat). Shared notes: `memory/shared/`. Person's notes: `memory/me/` (read only if the person says so).
