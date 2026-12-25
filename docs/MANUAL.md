# No AI helper? Play the seat yourself

This shows that the table works, using only Python and a text editor. Do the steps in order.

1. Install Python 3.10 or newer from python.org (tick "Add python.exe to PATH"). Check: `python --version` in PowerShell.
2. Put this folder at `%USERPROFILE%\RoundTable` (inside your own user folder). Check that `roundtable_server.py` is in it.
3. Double-click `start.cmd` (or in PowerShell: `cd $env:USERPROFILE\RoundTable` then `python roundtable_server.py`). Leave the window open.
   - "Port is already in use": another table or program is on it. Close that, or run `$env:RT_PORT="8771"` (PowerShell) or `set RT_PORT=8771` (Command Prompt) and start again in the same window.
   - "Another Round Table is already running on this data folder": use that one.
4. In the page, type a name and tick one AI (say GPT), then Start. Type "hello" and send. Nobody answers yet. That is right.
5. In a second PowerShell window in the same folder run `python seat_watch.py --as GPT`. It waits. Within 30 seconds the GPT dot is online.
6. In the page, pick GPT in the strip above the box and send a question. After about 10 seconds the watcher prints the request and exits.
7. Read it: `python roundtable_post.py --as GPT --show`
8. Write your answer in Notepad, save it as `answer.txt` in the folder, and post it: `python roundtable_post.py --as GPT --file answer.txt`
9. It prints `posted seq N` and the page shows your answer under the question.

Then give the same loop to a real AI (see SEATS.md).

## Stopping
Close the server window. Your table is saved in `data\table.jsonl`. Never share that folder or the `*-token.txt` files in it.
