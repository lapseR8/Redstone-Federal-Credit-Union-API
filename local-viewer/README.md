# Local balance + transaction viewer

The 2015 C# client can't log in any more (`redfcuonline.org` is behind a Cloudflare bot check and the site was rebuilt). So **you** log in normally, and a small browser extension reads your balances and transactions from your own logged-in session and hands them to a viewer running on this computer.

> **Unofficial and personal.** This is not affiliated with or endorsed by Redstone Federal Credit Union. It signs in as *you* and reads *your own* accounts; check that doing so is allowed by your credit union's terms. The Redstone shield in `launcher/icon.png` belongs to the credit union; swap in your own icon if you share builds.

**Scope:** this was set up, tested and verified only for Redstone Federal Credit Union (RFCU), and that is all it is intended for. It could likely be adapted to other banks, but that is entirely at your own risk: automated access to your accounts can violate your bank's terms of service, and you are responsible for any consequences.

## Windows
The desktop app runs on Windows too. With Node.js 18+ installed:
```powershell
powershell -ExecutionPolicy Bypass -File local-viewer\build_windows.ps1 -Desktop
```
This stages the app into `%LOCALAPPDATA%\Redstone Local\app`, installs Electron there (nothing global), and adds a Start Menu shortcut (plus Desktop with `-Desktop`). Re-run it after editing `desktop/` or `app/`.
- Data (ledger, prefs, model, bank cookies) lives in `%APPDATA%\Redstone Local`, log in `%APPDATA%\Redstone Local\RedstoneLocal.log`. Wherever this README says `~/Library/Application Support/Redstone Local/` or `~/Library/Logs/`, use those on Windows.
- Shortcuts are Ctrl+L / Ctrl+D / Ctrl+R. File modes (owner-only) do not apply on Windows; your user-profile folder permissions protect the data.
- `node local-viewer\tools\train.js file.csv` writes `model.json` to the Windows data folder.
- The extension + `python local-viewer\server.py` route needs no changes on Windows.
- Tested on Windows 11: the build script runs and the app window opens at the sign-in step. A real bank login and data fetch on Windows has not been tested.

## Requirements
- **macOS** for `build_app.sh` (the build uses `sips`, `iconutil`, `ditto`, `codesign`). On Windows use `build_windows.ps1` (above). The extension + server route works anywhere.
- **An Electron.app to copy** for the desktop app: `npm install --prefix "$HOME/.redstone-electron" electron` (needs Node.js 18+), or set `ELECTRON_APP=/path/to/Electron.app`. `./local-viewer/build_app.sh` finds it and builds `/Applications/Redstone Local.app` (set `APP_DIR=` to build somewhere else).
- **Python 3** only for `server.py`; **Node.js** only for `tools/train.js`.
- Your own Redstone online-banking login. No keys or accounts of the author's are needed or included.

## Your data stays on your computer
Nothing is sent anywhere except to the bank, from your own session. Everything the app saves lives in `~/Library/Application Support/Redstone Local/` (ledger, category choices, trained model, bank cookies) and a log at `~/Library/Logs/RedstoneLocal.log` (status messages only: no balances, descriptions or full URLs), all owner-only. These paths and `redstone-data*.json`, `.token`, `*.csv` are gitignored: never commit or share them.

## One-click refresh (extension + local server)

One-time setup
1. Start the server: `python3 local-viewer/server.py`. It prints a URL and a token.
2. Opera GX / Chrome / Edge / Brave: open `opera://extensions` (or `chrome://extensions`), turn on Developer mode, **Load unpacked**, choose `local-viewer/extension`.
3. Click the extension icon, paste the token, set auto-refresh if you want one, **Save**.

Each time
1. Log in at https://www.redfcuonline.org and leave that tab open.
2. Open the URL the server printed. Press **Refresh from bank** (or **Update now** in the extension popup). The page updates in a few seconds.

Security
- The server listens on 127.0.0.1 only, requires the secret token (`local-viewer/.token`) on every API call, and checks the Host header, so other websites can't read your data or trigger refreshes.
- The extension is limited to redfcuonline.org and 127.0.0.1:8765. It never sees your password; it reuses your existing session, and only when a refresh is requested (or on your auto-refresh interval).
- Data is saved to `local-viewer/redstone-data.json` (mode 600, gitignored). Don't commit or share it.
- Auto-refresh makes requests to the bank while the tab is open; the bank's own idle timeout still applies, so you'll need to log in again after it expires.

## Manual fallback (no extension)
Log in, paste `grab.js` into the console, then drop the downloaded `redstone-data.json` onto `viewer.html` (works opened straight from disk).

## If the bank changes its API again
`sniff.js` records endpoint paths and field names (no values) while you click around; the endpoints live in `grab.js` and `extension/content.js`.

## Budgeting app (app/)
The window after sign-in is a small budgeting app (`app/`, plain HTML/CSS/JS, no network access). First page: **Transactions**.
- Every fetch is merged into a local ledger (`~/Library/Application Support/Redstone Local/ledger.json`), so history keeps growing. The app asks the bank for a year at a time, falling back to 90 days if the bank refuses.
- Search, date range, money in/out, account, category chips with counts, sort (menu or column headers), CSV export of what is shown.
- Categories are automatic from the first launch, with no training needed. Built-in rules in `app/js/categories.js` are of two kinds: **confident** ones (specific brands and unambiguous phrases such as Kroger, Shell, Netflix, Payroll) are filed straight away and not flagged; **weak** ones (generic words such as coffee, store, power, or merchants that sell many things such as Costco) are filled in but flagged "Needs review". Anything no rule matches is also flagged. On the synthetic demo data a fresh install flags about 16% of transactions, down from nearly all; on real data expect more, since real merchants are more varied. Your corrections and any trained `model.json` always take priority over the built-in rules. Adjust the rules freely (`S(...)` = confident, `W(...)` = weak). Click a category pill to change it; tick "Always use this for…" to apply it to every transaction from that merchant. Select several rows for a bulk change. Your choices live in `prefs.json` next to the ledger and survive "Forget this device".
- Try it without a bank connection: serve `local-viewer/app` and open `index.html?demo`.
- Shortcuts: `/` focus search, Esc closes a menu or clears the selection.

## Dock app: sign in inside the app (direct mode)
`./local-viewer/build_app.sh` builds `/Applications/Redstone Local.app`, a small Electron app that reuses an Electron runtime already on this Mac (see Requirements). Click it: the window shows only the Redstone login form (everything else on the page is hidden and the window is sized to the form). Once you are signed in (including any one-time code), the bank page is hidden behind a "Fetching information…" panel while the app fetches your accounts and transactions in the background, then the same window swaps to the viewer. No server or extension is involved in this mode.

- The bank site runs in its own persistent session with a standard Chromium user-agent and no app bridge. The viewer is a separate view with a minimal bridge, so bank-page scripts can't read your data.
- The session is persistent so the bank can remember this device (fewer one-time codes). That keeps bank cookies in `~/Library/Application Support/Redstone Local`. Menu > "Forget this device and saved data…" wipes them and the saved data file.
- Refresh button re-fetches; if the session expired, the sign-in window comes back.
- Menu: Sign in again (Cmd+L), Show last saved data (Cmd+D), Reload viewer (Cmd+R).
- Links outside redfcu.org / redfcuonline.org are blocked inside the sign-in window (logged to `~/Library/Logs/RedstoneLocal.log`, not opened).
- Rebuild after editing anything in `desktop/` or `app/`.

The server + Opera extension setup above still works as an alternative.
