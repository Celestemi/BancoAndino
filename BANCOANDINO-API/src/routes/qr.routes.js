const express = require('express');

const qrController = require('../controllers/qr.controller');

const { autenticar } = require('../middleware/auth.middleware');

const { autenticarComercio } = require('../middleware/comercio.middleware');

const router = express.Router();

// Rutas para comercios autorizados (CineMax).
router.post(
    '/cobros',
    autenticarComercio,
    qrController.crearCobro
);

router.get(
    '/cobros/:id',
    autenticarComercio,
    qrController.consultarCobro
);

// Rutas para clientes de Banco Andino.
router.get(
    '/:token',
    autenticar,
    qrController.consultarQR
);

router.post(
    '/pagar',
    autenticar,
    qrController.pagarQR
);

module.exports = router;