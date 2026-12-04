const express = require('express');
const { rateLimit } = require('express-rate-limit');

const authController = require('../controllers/auth.controller');
const { autenticar } = require('../middleware/auth.middleware');

const router = express.Router();

const limitarLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        codigo: 'DEMASIADOS_INTENTOS',
        mensaje: 'Intente nuevamente en 15 minutos'
    }
});

router.post(
    '/login',
    limitarLogin,
    authController.login
);

router.get(
    '/perfil',
    autenticar,
    authController.perfil
);

module.exports = router;