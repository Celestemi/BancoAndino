const express = require('express');
const controller = require('../controllers/devoluciones.controller');
const { autenticarComercio } = require('../middleware/comercio.middleware');

const router = express.Router();

router.use(autenticarComercio);
router.post('/', controller.crear);
router.get('/:id', controller.consultar);

module.exports = router;
