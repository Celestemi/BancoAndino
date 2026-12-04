const express = require('express');

const cuentasController = require('../controllers/cuentas.controller');
const { autenticar } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(autenticar);

router.get('/', cuentasController.listar);

router.get('/:id', cuentasController.obtener);

module.exports = router;