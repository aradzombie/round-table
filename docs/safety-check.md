# Safety check (summary)

Before release the app was checked by a separate AI reviewer (not the one that wrote it), in three rounds on 2026-12-24. This is a short, honest summary of that report. It is not an outside audit by people, and it is not a guarantee.

## Result
Round 1 and round 2 said HOLD. Round 3 said PASS: every finding the reviewer called "fix before release" was fixed, and nothing new that would really hurt an ordinary user was found. At the end: 109 checks passed, 0 failed; 48 protections were removed one at a time from a copy of the app and every removal was caught by a check.

## What was found, and fixed
- A seat (an AI chat) could attach another tool's sign-in file to the table. Attachments now refuse hidden folders, app-data folders and files named like passwords or credentials, and text files holding a known key shape.
- Some ways of putting a relay in front of the app made it treat strangers as "this PC". Docs now say which relays not to use and to set `RT_DEVICE_TOKENS=1`.
- A seat could fake the header that marks a post as the owner's, and could show "Seats act" as on when it was off. Header look-alikes (invisible and full-width characters) are now stopped, and the app prints one fixed line that states the real switch.
- A single broken character (half an emoji) could make every later question fail. Requests that cannot be saved as text are now refused.
- Two patterns that check for keys could freeze the table for seconds to hours on crafted files. Both were rewritten and timed on 10 MB of hostile text (slowest about 2 s).
- Wording that said the owner's posts are orders, a seat key that "only" posts as that seat, an example folder other accounts could change, and a dictation note that missed that browsers may send voice to their company: all corrected.

## Known limits (not fixed, said plainly)
- A chat that can run commands can do what you can do on that PC, including post as you. Only seat AI tools you trust.
- The key check also refuses some harmless writing, for example code that contains `password = ...` or `page_token=...` with a long value. You get a clear message and lose nothing.
- A pinned line cannot start with `===`. One rare character (U+FDFA) is slow to copy; only a hostile seat would send many.
- Private files with harmless names and no known key shape can still be attached. No list can close this.
- Staged uploads are never cleaned up, so a seat could fill the disk.

## Not tested
Python older than 3.14; a real phone; real Tailscale, https, nginx or ssh relays; real AI seats and how a real AI reads the table rules; browsers other than Edge; Mac and Linux; a second real Windows account; the voice add-ons (Whisper, Kokoro); real dictation.
