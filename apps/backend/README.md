# ShieldArc backend

```
npm run dev -w apps/backend
```

Serves `http://127.0.0.1:4000` (REST, WebSocket `/ws`, and the sandbox pages at `<name>.localhost:4000`).

| Variable | Default | Use |
|---|---|---|
| `SHIELDARC_PIN` | `1234` (demo PIN) | Parent PIN, read only when the database is first created |
| `SHIELDARC_DB` | `data/shieldarc.db` | Database file, relative to `apps/backend` |
| `SANDBOX_DIR` | `../sandbox` | Sandbox pages, relative to `apps/backend` |

## Setup: reserve the ports (every demo laptop)

If port 4000 gives EACCES, reserve it: see `netsh int ipv4 add excludedportrange`. Windows picks its
reserved ranges at each boot, so also pin 3000 (dashboard) and 11434 (Ollama). Quit Ollama from the tray
first, then run these three commands in an **admin** PowerShell (WSL/Docker networking drops for a few seconds):

```powershell
net stop winnat
foreach ($p in 4000, 3000, 11434) { netsh int ipv4 add excludedportrange protocol=tcp startport=$p numberofports=1 store=persistent }
net start winnat
```

Check with `netsh interface ipv4 show excludedportrange protocol=tcp`: each port should be listed with a `*`.
