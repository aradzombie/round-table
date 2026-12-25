# Using the table from a phone (optional, off by default)

The server listens on this PC only (127.0.0.1). A phone cannot reach it until you put a safe door in front of it. Two things stay true whatever you choose:
- A request that arrives with a phone's address, or through a tool that marks it as forwarded, needs a device key. There is no setting that turns this off.
- Some tools pass requests on without marking them, and those look like this PC: `ssh -R`, Windows `netsh portproxy`, `tailscale serve --tcp`, and a plain nginx `proxy_pass`. Do not use them with this. The steps below set `RT_DEVICE_TOKENS=1`, which asks every browser for a key, this PC too, and closes that gap.
- Never make the table public (no "funnel", no port forwarding on your router).

## One way: a private network tool such as Tailscale
1. Install the tool on the PC and the phone and sign in to the same account.
2. Find the PC's private HTTPS name. The tool shows it on its admin page.
3. Start the table with that name allowed and a key asked for everywhere (in the window you start it from):
   PowerShell: `$env:RT_EXTRA_HOSTS="<that-https-name>"; $env:RT_DEVICE_TOKENS="1"; python roundtable_server.py`
   Command Prompt: `set RT_EXTRA_HOSTS=<that-https-name>`, then `set RT_DEVICE_TOKENS=1`, then `python roundtable_server.py`
4. Sign this PC's browser in once. In a second window with the same two settings, run `python roundtable_server.py --enrol` and open the link it prints for this PC.
5. In another window, share the local address privately, for example:
   `tailscale serve --bg --https=443 http://127.0.0.1:8770`
6. On the PC page open Settings, **New phone link**. A one-time link appears (good for 10 minutes, one use).
7. Open that link on the phone. It saves a device key in the phone's browser and says the phone is enrolled.
8. Put it on the phone as an app: the first time you open the page in a browser tab, a tip at the top offers **Show me how** steps. On Android (Chrome or Edge), open the browser menu (⋮) and tap **Add to Home screen** or **Install app**. On iPhone or iPad (Safari), tap **Share** and then **Add to Home Screen**. From then on open it from that icon. There is no address bar, so you see more of the chat.
9. To remove a phone: Settings, the phone's name, **Revoke**.

## Also
- The two settings last only for that window. If you later double-click `start.cmd`, the table starts without phone access; that is safe, just start it the way step 3 says to get it back.
- A phone you sign in can do almost everything the PC page can: post as you, change your name, the seats and the settings, and start a new table. Only sign in your own phone. It cannot add or remove devices.
- Microphone and "Add to Home screen" need the https address.
- Posts from a phone count as yours (the `[own post]` mark) only from an enrolled device.
