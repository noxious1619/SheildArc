# ShieldArc Windows lock scripts (Task 3.1)

These scripts lock the browser at the OS level, so the extension can't be switched off from inside Chrome
(D14, D18, D19, D31). The backend only **reads** these values (`apps/backend/src/tamper.ts`). It never runs as
admin and never writes the registry.

> **On a dev laptop, lock only for drills and rehearsal, and run `unlock.ps1` straight after (D19).**

## One-time demo setup (by hand)

1. Make Chrome the default browser and the default PDF handler (Windows Settings → Apps → Default apps).
2. The child uses a **Standard** Windows account. The parent's admin account runs the scripts (D18, D20).
   Changing policies or the clock needs admin, which the child doesn't have.
3. Open an **admin** PowerShell (right-click → Run as administrator) in the repo folder.

## Scripts

| Script | Admin | What it does |
|---|---|---|
| `lock.ps1 [-EnableFamilyDns]` | yes | Under `HKLM\SOFTWARE\Policies\Google\Chrome`: `IncognitoModeAvailability=1`, `BrowserGuestModeEnabled=0`, `ForceGoogleSafeSearch=1`, and `URLBlocklist` entries `chrome://extensions` and `chrome://settings/reset`. Under `HKLM\SOFTWARE\Policies\Microsoft\Edge\URLBlocklist`: `*`, so Edge opens nothing. With `-EnableFamilyDns` (off by default, D14), it sets the DNS of adapters that are up to `1.1.1.3` / `1.0.0.3`. |
| `unlock.ps1` | yes | Asks for the Parent PIN, then starts a 5-minute graceful pause on the backend, so no tamper alert fires. Then it undoes exactly what `lock.ps1` recorded. If the backend is down or the PIN is wrong, it warns and carries on, and the tamper alert that may follow is expected. |
| `verify.ps1 -Expect Locked\|Unlocked` | no | Read-only check. Exits 0 on a match and 1 on a mismatch. "Locked" uses the backend's own rule. |
| `selftest.ps1` | no | Runs lock → verify → unlock against a throwaway `HKCU` key, never `HKLM`. Re-run it after any change to these scripts. |

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\lock.ps1
powershell -ExecutionPolicy Bypass -File scripts\windows\verify.ps1 -Expect Locked
powershell -ExecutionPolicy Bypass -File scripts\windows\unlock.ps1
powershell -ExecutionPolicy Bypass -File scripts\windows\verify.ps1 -Expect Unlocked
```

Add `-WhatIf` to `lock.ps1` or `unlock.ps1` for a dry run that lists every change and makes none.

### Safe on a machine that already has policies

- List entries go to the next free index; existing entries are never overwritten.
- The lock record (`HKLM\SOFTWARE\ShieldArc`, value `LockState`) holds each value `lock.ps1` set and the value that was there before. It also holds each list entry it added, and each adapter's earlier DNS.
- `unlock.ps1` restores the earlier values and removes only its own entries (and only if they still hold its value). It removes a key only if that key is left empty.
- Running `lock.ps1` twice is safe.
- If the lock record is missing, `unlock.ps1` removes only the values that equal ShieldArc's own.
- `DeveloperToolsAvailability` is never written. `verify.ps1` warns if anything else set it.

### Hardening (security review, 19 Dec)

- **The lock record can't be planted.**
  - It lives under `HKLM\SOFTWARE`, where Standard users (the child) can only read. So it can't be planted or swapped, and there are no file links to follow.
  - Every entry is still checked against the policy spec: it can name only ShieldArc's own values, earlier values must be whole numbers, and DNS entries must be IP addresses on an existing adapter.
  - An earlier version kept `state.json` in `C:\ProgramData`, where Standard users can create folders. Two review rounds of junction and race fixes there were replaced by this.
  - `selftest.ps1` plants a hostile record to check the spec filter.
- **The PIN goes only to the real backend.** Right before sending, `unlock.ps1` checks every IPv4 and IPv6 listener on `127.0.0.1:4000`. It sends the PIN only if all of them run as the same Windows user as the unlocking admin. Anything else gets nothing: `unlock.ps1` warns and continues without the pause, and the tamper alert that follows is expected.
- **D18 setup** (the parent's admin account runs `unlock.ps1` while the backend runs as the child): the child's account controls that process, and a process name or path can't prove it's the real backend, so the PIN is **not** sent. `unlock.ps1` says so and skips the graceful pause; the tamper alert that follows is expected (dismiss it in the Alert Feed). Sending the pause safely here needs the backend to prove itself with a secret only an admin can read (a challenge, not the raw PIN): planned together with "Fake backend on :4000".
- **Known limit:** a program running as the parent's own account could still pose as the backend, and a tiny race remains between the check and the send (see "Fake backend on :4000" in Task 7.1).
- Started from a PowerShell 7 window, Windows PowerShell can fail to load its own built-in modules. `policy-spec.ps1` drops PowerShell 7's module folders for its own process.

## Manual checks after locking (restart Chrome first)

- Incognito is greyed out; Guest mode is gone.
- `chrome://extensions` shows the blocked page.
- Edge opens nothing.
- Google search has SafeSearch locked on.
- `chrome://policy` lists the values above.
- The dashboard shows `policyLocked: true` within 15 s.

After `unlock.ps1`: Edge works again, and no tamper alert fired (graceful pause).
