# BANCOANDINO-API

API REST del **Banco Andino** (Node.js + Express + PostgreSQL en Neon), usada por CineMax para cobrar con QR.

## Tecnologias
Express 5, pg, jsonwebtoken (JWT), bcryptjs, zod (validacion), helmet, cors, express-rate-limit, qrcode.

## Funcionalidades
- Login de clientes (DNI + tarjeta + contrasena) con JWT y limite de intentos.
- Cuentas y movimientos del cliente.
- **Cobros QR para comercios** autenticados con `X-API-Key` (hash SHA-256 en BD).
- Pago QR, confirmacion y devoluciones con **transacciones** e **idempotencia** (`uuidOperacion`).
- Banca web de pago: `GET /pagar?token=<qrToken>` y QR escaneable `GET /qr/<qrToken>.png`.

## Endpoints
| Metodo | Ruta | Auth |
|---|---|---|
| GET | /api/health | - |
| POST | /api/auth/login | - |
| GET | /api/auth/perfil | JWT |
| GET | /api/cuentas, /api/cuentas/:id | JWT |
| GET | /api/movimientos | JWT |
| POST | /api/qr/cobros | X-API-Key |
| GET | /api/qr/cobros/:id | X-API-Key |
| GET | /api/qr/:token | JWT |
| POST | /api/qr/pagar | JWT |
| POST | /api/devoluciones, GET /api/devoluciones/:id | X-API-Key |

## Ejecucion local
```powershell
cd BANCOANDINO-API
npm install
copy .env.example .env   # completar valores
node server.js           # http://127.0.0.1:3000/api/health
```

## Despliegue en Render
Web Service · Root Directory `BANCOANDINO-API` · Build `npm install` · Start `node server.js` ·
Health check `/api/health` · Variables: `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV=production`, `BANCO_PUBLIC_URL`.
