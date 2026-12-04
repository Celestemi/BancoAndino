const { z } = require('zod');
const service = require('../services/devoluciones.service');

const schema = z.object({
    cobroId: z.string().uuid().transform(v => v.toLowerCase()),
    motivo: z.string().trim().min(5).max(500),
    uuidOperacion: z.string().uuid().transform(v => v.toLowerCase())
}).strict();

async function crear(req, res, next) {
    try {
        const datos = schema.safeParse(req.body);

        if (!datos.success) {
            return res.status(400).json({
                codigo: 'DATOS_INVALIDOS',
                detalles: datos.error.issues
            });
        }

        const resultado = await service.crearDevolucion(
            req.comercio,
            datos.data
        );

        return res.status(201).json(resultado);

    } catch (error) {
        if (error.codigo && error.status) {
            return res.status(error.status).json({
                codigo: error.codigo,
                mensaje: error.message
            });
        }

        next(error);
    }
}

async function consultar(req, res, next) {
    try {
        const id = z.string().uuid().safeParse(req.params.id);

        if (!id.success) {
            return res.status(400).json({
                codigo: 'ID_INVALIDO'
            });
        }

        const resultado = await service.consultarDevolucion(
            req.comercio.id,
            id.data
        );

        if (!resultado) {
            return res.status(404).json({
                codigo: 'DEVOLUCION_NO_ENCONTRADA'
            });
        }

        return res.json(resultado);

    } catch (error) {
        next(error);
    }
}

module.exports = { crear, consultar };
