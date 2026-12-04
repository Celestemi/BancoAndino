const { z } = require('zod');
const authService = require('../services/auth.service');

const loginSchema = z.object({
    dni: z.string().regex(/^\d{8}$/),
    tarjeta: z.string().regex(/^\d{16}$/),
    contrasena: z.string().min(4).max(72)
});

async function login(req, res, next) {
    try {
        const validacion = loginSchema.safeParse(req.body);

        if (!validacion.success) {
            return res.status(400).json({
                codigo: 'DATOS_INVALIDOS',
                mensaje: 'Verifique el DNI, tarjeta y contraseña'
            });
        }

        const {
            dni,
            tarjeta,
            contrasena
        } = validacion.data;

        const resultado = await authService.iniciarSesion(
            dni,
            tarjeta,
            contrasena
        );

        if (!resultado) {
            return res.status(401).json({
                codigo: 'CREDENCIALES_INVALIDAS',
                mensaje: 'Credenciales incorrectas'
            });
        }

        return res.status(200).json(resultado);

    } catch (error) {
        next(error);
    }
}

async function perfil(req, res, next) {
    try {
        const cliente = await authService.obtenerPerfil(
            req.usuario.id
        );

        if (!cliente) {
            return res.status(404).json({
                codigo: 'CLIENTE_NO_ENCONTRADO',
                mensaje: 'Cliente no encontrado o inactivo'
            });
        }

        return res.status(200).json({
            ...cliente,
            rol: 'CLIENTE'
        });

    } catch (error) {
        next(error);
    }
}

module.exports = {
    login,
    perfil
};