const { z } = require('zod');
const qrService = require('../services/qr.service');

const uuidSchema = z.string()
    .uuid()
    .transform(valor => valor.toLowerCase());

const cuentaIdSchema = z.union([
    z.string(),
    z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
])
    .transform(valor => String(valor))
    .refine(valor =>
        /^[1-9]\d{0,18}$/.test(valor) &&
        BigInt(valor) <= 9223372036854775807n
    );

const crearCobroSchema = z.object({
    referencia: z.string().trim().min(1).max(100),

    monto: z.union([
        z.string(),
        z.number()
    ])
        .transform(valor => String(valor))
        .refine(valor =>
            /^\d{1,12}(\.\d{1,2})?$/.test(valor) &&
            Number(valor) > 0
        )
        .transform(valor => Number(valor).toFixed(2)),

    moneda: z.enum(['PEN', 'USD']).default('PEN'),

    descripcion: z.string().trim().max(250).optional(),

    vigenciaMinutos: z.number()
        .int()
        .min(1)
        .max(8)
        .default(8),

    uuidOperacion: uuidSchema
}).strict();

const pagarQRSchema = z.object({
    qrToken: uuidSchema,
    cuentaId: cuentaIdSchema,
    uuidOperacion: uuidSchema
}).strict();

function responderValidacion(res, resultado) {
    return res.status(400).json({
        codigo: 'DATOS_INVALIDOS',
        mensaje: 'Los datos enviados no son validos',
        detalles: resultado.error.issues.map(item => ({
            campo: item.path.join('.'),
            mensaje: item.message
        }))
    });
}

function manejarError(error, res, next) {
    if (error.codigo && error.status) {
        return res.status(error.status).json({
            codigo: error.codigo,
            mensaje: error.message
        });
    }

    return next(error);
}

// Generar cobro QR para un comercio.
async function crearCobro(req, res, next) {
    try {
        const validacion = crearCobroSchema.safeParse(
            req.body
        );

        if (!validacion.success) {
            return responderValidacion(res, validacion);
        }

        const cobro = await qrService.crearCobro(
            req.comercio,
            validacion.data
        );

        return res.status(201).json(cobro);

    } catch (error) {
        return manejarError(error, res, next);
    }
}

// Consultar estado del cobro desde CineMax.
async function consultarCobro(req, res, next) {
    try {
        const validacion = uuidSchema.safeParse(
            req.params.id
        );

        if (!validacion.success) {
            return responderValidacion(res, validacion);
        }

        const cobro = await qrService.consultarCobro(
            req.comercio.id,
            validacion.data
        );

        if (!cobro) {
            return res.status(404).json({
                codigo: 'COBRO_NO_ENCONTRADO',
                mensaje: 'El cobro solicitado no existe'
            });
        }

        return res.status(200).json(cobro);

    } catch (error) {
        return manejarError(error, res, next);
    }
}

// Consultar QR desde la aplicacion bancaria.
async function consultarQR(req, res, next) {
    try {
        const validacion = uuidSchema.safeParse(
            req.params.token
        );

        if (!validacion.success) {
            return responderValidacion(res, validacion);
        }

        const cobro = await qrService.consultarQR(
            validacion.data
        );

        if (!cobro) {
            return res.status(404).json({
                codigo: 'QR_NO_ENCONTRADO',
                mensaje: 'El codigo QR no existe'
            });
        }

        return res.status(200).json(cobro);

    } catch (error) {
        return manejarError(error, res, next);
    }
}

// Confirmar pago desde la cuenta del cliente.
async function pagarQR(req, res, next) {
    try {
        const validacion = pagarQRSchema.safeParse(
            req.body
        );

        if (!validacion.success) {
            return responderValidacion(res, validacion);
        }

        const pago = await qrService.pagarQR(
            req.usuario.id,
            validacion.data
        );

        return res.status(200).json(pago);

    } catch (error) {
        return manejarError(error, res, next);
    }
}

module.exports = {
    crearCobro,
    consultarCobro,
    consultarQR,
    pagarQR
};