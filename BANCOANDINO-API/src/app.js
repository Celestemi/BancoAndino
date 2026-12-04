const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { pool } = require('./config/database');

const authRoutes = require('./routes/auth.routes');
const cuentasRoutes = require('./routes/cuentas.routes');
const movimientosRoutes = require('./routes/movimientos.routes');
const qrRoutes = require('./routes/qr.routes');
const devolucionesRoutes = require('./routes/devoluciones.routes');

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Render/proxies: respetar X-Forwarded-Proto para construir URLs https
app.set('trust proxy', 1);

// Imagen QR publica: codifica el enlace de la banca web para pagar ese cobro.
const QRCode = require('qrcode');
app.get('/qr/:token.png', async (req, res) => {
    const token = String(req.params.token || '');
    if (!/^[0-9a-f-]{36}$/i.test(token)) {
        return res.status(400).json({ codigo: 'QR_INVALIDO', mensaje: 'Token invalido' });
    }
    const base = process.env.BANCO_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    const png = await QRCode.toBuffer(`${base}/pagar?token=${token}`, { width: 360, margin: 2 });
    res.set('Cache-Control', 'no-store').type('png').send(png);
});

// Banca web de pago QR (demo que usa la API real)
app.use(express.static(require('path').join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.get('/', (req, res) => {
    res.json({
        aplicacion: 'Banco Andino API',
        version: '1.0.0',
        estado: 'ACTIVO'
    });
});

app.get('/api/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');

        res.json({
            estado: 'OK',
            servidor: 'Banco Andino',
            baseDatos: 'CONECTADA',
            fecha: new Date().toISOString()
        });
    } catch (error) {
        res.status(503).json({
            estado: 'ERROR',
            baseDatos: 'DESCONECTADA'
        });
    }
});

app.use('/api/auth', authRoutes);
app.use('/api/cuentas', cuentasRoutes);
app.use('/api/movimientos', movimientosRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/devoluciones', devolucionesRoutes);

app.use((req, res) => {
    res.status(404).json({
        codigo: 'RUTA_NO_ENCONTRADA',
        mensaje: 'La ruta solicitada no existe'
    });
});

app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({
            codigo: 'JSON_INVALIDO',
            mensaje: 'El cuerpo de la solicitud no es valido'
        });
    }

    console.error(error.message);

    res.status(500).json({
        codigo: 'ERROR_INTERNO',
        mensaje: 'Ocurrio un error interno'
    });
});

module.exports = app;
