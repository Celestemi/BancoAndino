const movimientosService = require('../services/movimientos.service');
const cuentasService = require('../services/cuentas.service');

async function listar(req, res, next) {
    try {
        const clienteId = req.usuario.id;
        const cuentaId = req.query.cuentaId ?? null;

        if (cuentaId !== null) {
            if (
                typeof cuentaId !== 'string' ||
                !/^[1-9]\d{0,18}$/.test(cuentaId) ||
                BigInt(cuentaId) > 9223372036854775807n
            ) {
                return res.status(400).json({
                    codigo: 'ID_INVALIDO',
                    mensaje: 'Identificador de cuenta invalido'
                });
            }

            const cuenta = await cuentasService.obtenerCuenta(
                clienteId,
                cuentaId
            );

            if (!cuenta) {
                return res.status(404).json({
                    codigo: 'CUENTA_NO_ENCONTRADA',
                    mensaje: 'La cuenta solicitada no existe'
                });
            }
        }

        const movimientos =
            await movimientosService.listarMovimientos(
                clienteId,
                cuentaId
            );

        return res.status(200).json(movimientos);

    } catch (error) {
        next(error);
    }
}

module.exports = {
    listar
};
