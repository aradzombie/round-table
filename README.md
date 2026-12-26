<div align="center">

<img src="icon-192.png" width="88" alt="">

# Round Table

### Ask once. Claude, GPT and Gemini all answer.

One chat page on your own Windows PC. They can check each other's answers, too.

<img src="docs/img/badge-version.svg" height="24" alt="version: 3.0"> <img src="docs/img/badge-windows.svg" height="24" alt="runs on: your Windows PC"> <img src="docs/img/badge-price.svg" height="24" alt="price: free"> <img src="docs/img/badge-license.svg" height="24" alt="license: MIT"> <img src="docs/img/badge-accounts.svg" height="24" alt="AI: your own accounts">

**[Start in 5 steps](#start-it-in-5-steps)** · **[What it is not](#what-it-is-not)** · **[Safety check](docs/safety-check.md)**

<img src="docs/img/product.png" width="860" alt="Video of the app. Josh asks if today is a good day to build a new computer, and GPT, Claude and Gemini each answer. Then Josh asks for suggested replies, and one answer ends in buttons to tap.">

<sub>Real chats, shortened</sub>

</div>

> [!WARNING]
> **Read this first.** It's new, it's Windows only, and nobody outside has tried it yet. AI wrote all of the code: Claude, GPT and Gemini, checking each other's work ([who did what](AUTHORSHIP.md)). An AI chat that can run commands can do what you can do on your PC, so only seat AI tools you trust.

## How it works
1. **Ask.** Type one question. Send it to one AI, or to all of them.
2. **Compare.** Each answer shows up under your question, in its own color.
3. **Check.** Press **Cross-check** and they look for mistakes in each other's answers. Press **Then discuss** and they talk it out.

## Before you start
**Round Table is free, and you bring your own AI.** Each AI is your own Claude, ChatGPT or Gemini, signed in by you on your own PC. Its price, limits and rules are between you and that company. No AI access is included, and nothing here connects to the author.

**Not in 3.0, planned next:** adding your own seats, such as a model that runs on your own PC or one from OpenRouter with your own key. Today there are three seats: Claude, GPT and Gemini.

## What it is
- A local web page plus a small Python server. Nothing is installed, nothing is uploaded by the app, and it needs no pip packages.
- Each AI is a **seat**. A seat is a chat window you open yourself (Claude Code, Codex, Google Antigravity). The app never logs in to anything and holds no AI keys. The window runs two scripts from this folder, `seat_watch.py` (waits to be asked) and `roundtable_post.py` (posts the answer).
- You can use one seat, two or three. Seats you do not use never show as offline.
- Features: ask One / All / Turns, pass, blind round and cross-check, choice buttons, replies, attachments, old tables, read-aloud and dictation in the browser, an optional phone link.

## What it is not
- Not an AI and not a way to get free AI. Each seat uses your own account with that company.
- Not a cloud service. It listens on this PC only (127.0.0.1).
- Not hardened for the open internet. Never put it on a public address.
- Not a wall between you and your AIs. A chat that can run commands can do what you can do on this PC, including post as you. Only seat AI tools you trust, and if the table says a new device was added and it was not you, remove it in Settings.
- Not private from other accounts on the same PC while it runs, unless you set `RT_DEVICE_TOKENS=1`.
- When you ask an AI, it can read the table so far, including earlier posts and the other AIs' answers. That text goes to its company. Do not post what you would not send to all of them.
- Windows only so far. Tested on Python 3.14.

## Before you connect an account
- Use each company's own, unmodified app and your own account. Never copy a sign-in file or token into Round Table or any other tool.
- Your seats are for you. Do not let other people use your AI accounts through your table.
- A seat that waits for questions is a form of automated use. We found no rule that plainly forbids this setup, but no company has approved it. Rules change, and a company can limit or suspend an account. Read its current terms, and stop the seat if it objects. (We last read them on December 25, 2026.)
- OpenAI recommends API keys for automated use of Codex.
- Do not use saved tables to train AI models. Anthropic, OpenAI and Google all restrict this.
- Round Table is an independent project. It is not made, approved or sponsored by Anthropic, OpenAI or Google. Claude, ChatGPT, GPT and Gemini are names of their owners' products.

## Start it in 5 steps
1. Install Python 3.10 or newer from python.org (tick "Add python.exe to PATH").
2. Press the green **Code** button at the top of this page, then **Download ZIP**. Unpack it inside your own user folder, for example in `%USERPROFILE%\RoundTable`. (A folder right on `C:\` can often be changed by every account on the PC.)
3. Double-click `start.cmd` (or run `python roundtable_server.py`). Leave the window open. Your browser opens the page.
4. On the first page, type your name (or keep "You") and tick **one** AI to start with.
5. Connect that AI: open its chat in this folder and give it the loop in `docs\SEATS.md`. Within 30 seconds its dot in the header turns online. Ask a question.

**Use it as an app.** The first time you open the page in a browser tab, a tip at the top offers step-by-step install instructions (you can dismiss it with **Not now**). In Chrome or Edge, open the browser's menu and choose Install (the wording differs a little by browser). The table then opens in its own window without the address bar, so you see more of the chat. It is the same page and the same data; nothing else is installed. On a phone, see `docs\PHONE.md`.

No AI helper at hand? `docs\MANUAL.md` shows how to play the seat yourself, by hand, to see that the table works.

## One seat first
Pick Claude, GPT or Gemini and follow only its section in `docs\SEATS.md`. Add the others later in Settings, Seats. Switching a seat on or off never deletes anything.

## Good to know
- Your table lives in the `data` folder beside the app (`data\table.jsonl`). It also holds one key file per seat (`*-token.txt`). Never share, copy or post those files.
- "Seats act on my table posts" is **off**. Your posts are only things to answer, never orders. Turning it on needs a signed-in device (Settings).
- Phone access is off. `docs\PHONE.md` says how to turn it on safely.
- If the port is busy, the start message says so. Set another before starting, in the same window: `$env:RT_PORT="8771"` (PowerShell) or `set RT_PORT=8771` (Command Prompt). The seat scripts read the same setting, so set it in their windows too.
- Voice: dictation and read-aloud use your browser. Browser dictation may send your voice to the browser's company (Google or Microsoft). Local Whisper and Kokoro voices are optional extras (`docs\OPTIONAL.md`); the page works quietly without them.
- Settings you can change by environment: `RT_DATA` (data folder), `RT_PORT`, `RT_MIRROR` (a plain-text copy of the table, off unless you set a file path), `RT_DEVICE_TOKENS=1`, `RT_EXTRA_HOSTS`.

## Files here
`start.cmd`, `roundtable_server.py` (the server), `seat_watch.py` and `roundtable_post.py` (the seat side), the page (`index.html`, `*.js`, `style.css`), `kit\` (rules and presets), `docs\`, `AUTHORSHIP.md`, `LICENSE` (MIT).

## Tests and safety check
- `tests\run_all.py` runs the app tests (it starts the app on test ports 18990 to 18995 with made-up data, and uses Edge).
- `docs\safety-check.md` says what an independent safety check found, what was fixed and what was not tested.

## More pictures
<img src="docs/img/chat.png" width="260" alt="The same chat on a phone-size screen"> <img src="docs/img/choices.png" width="260" alt="Choice buttons under an answer"> <img src="docs/img/settings.png" width="260" alt="Settings page">
