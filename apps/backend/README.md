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

**`listen EACCES 127.0.0.1:4000` on Windows:** Windows has reserved the port. Check with
`netsh interface ipv4 show excludedportrange protocol=tcp`.
