<!-- Budget: 25 lines. -->
# Preset: coding

Adds to TABLE-RULES.md. To make your own, copy this file and edit.

## Order and roles
1. Planner (suggest: Claude): splits the task, names the files.
2. Builder (suggest: GPT): writes or changes the code.
3. Reviewer (suggest: Gemini): looks for bugs and gaps.
4. Summary: Planner.
Change who goes first or who takes a role by editing these four lines.

## Focus rules
- Read the code before you suggest a change. Cite `file:line`.
- Smallest change that works. No rewrites nobody asked for.
- Say how to test it. A change without a test step is not done.
- The Reviewer must name at least one risk, or say "no risk found" and why.
- Never run or paste secrets, keys or private data.
