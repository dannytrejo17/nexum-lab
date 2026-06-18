# Nexum — Staging

Lab de pentest web local. Simula una plataforma B2B de documentos, API y consola de administración.

**Solo para practicar en tu máquina. No lo expongas a internet.**

## Qué necesitas

- Node.js 18+
- Burp Suite (o similar) — muy recomendable
- Linux: `sudo apt install -y build-essential python3` (para compilar `better-sqlite3`)

## Cómo arrancarlo

```bash
cd nexum-lab
npm install
npm start
```

Abre **http://localhost:6100** (o **http://127.0.0.1:6100** si usas proxy).

Puerto por defecto: **6100**. Para otro: `PORT=8080 npm start`

Si quieres empezar de cero:

```bash
node server.js --reset-db
```

## Acceso de prueba

Te dan una cuenta de staging para el onboarding:

| Email | Password |
|-------|----------|
| morgan@acme.corp | Acme2025!Staging |

Hay más usuarios y roles en el entorno — no están todos documentados.

## Objetivo

Encuentra fallos reales, monta PoC y valora el impacto. Si completas la cadena principal del lab, hay una **flag**.

No hay pistas en la interfaz: toca recon, API y tráfico HTTP.

**Write-up (spoiler):** [security-writeups/nexum](https://github.com/dannytrejo17/security-writeups/tree/main/nexum)

---

*Entorno educativo local.*
