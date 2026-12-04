const cuentasService = require('../services/cuentas.service');

async function listar(req, res, next) {
    try {
        const cuentas = await cuentasService.listarCuentas(
            req.usuario.id
        );

        return res.status(200).json(cuentas);

    } catch (error) {
        next(error);
    }
}

async function obtener(req, res, next) {
    try {
        const cuentaId = req.params.id;

        if (
            !/^[1-9]\d{0,18}$/.test(cuentaId) ||
            BigInt(cuentaId) > 9223372036854775807n
        ) {
            return res.status(400).json({
                codigo: 'ID_INVALIDO',
                mensaje: 'Identificador de cuenta invalido'
            });
        }

        const cuenta = await cuentasService.obtenerCuenta(
            req.usuario.id,
            cuentaId
        );

        if (!cuenta) {
            return res.status(404).json({
                codigo: 'CUENTA_NO_ENCONTRADA',
                mensaje: 'La cuenta solicitada no existe'
            });
        }

        return res.status(200).json(cuenta);

    } catch (error) {
        next(error);
    }
}

module.exports = {
    listar,
    obtener
};