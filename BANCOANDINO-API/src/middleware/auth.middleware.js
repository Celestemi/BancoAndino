const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');

async function autenticar(req, res, next) {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
        return res.status(401).json({
            codigo: 'TOKEN_REQUERIDO',
            mensaje: 'Debe iniciar sesion'
        });
    }

    const token = authorization.substring(7);

    let payload;

    try {
        payload = jwt.verify(
            token,
            process.env.JWT_SECRET,
            {
                algorithms: ['HS256'],
                issuer: 'bancoandino-api',
                audience: 'bancoandino'
            }
        );
    } catch (error) {
        return res.status(401).json({
            codigo: 'TOKEN_INVALIDO',
            mensaje: 'Token invalido o expirado'
        });
    }

    if (
        payload.rol !== 'CLIENTE' ||
        !/^[1-9]\d*$/.test(String(payload.sub))
    ) {
        return res.status(403).json({
            codigo: 'ACCESO_DENEGADO',
            mensaje: 'No tiene permisos suficientes'
        });
    }

    try {
        const resultado = await pool.query(
            `SELECT id, dni
             FROM clientes
             WHERE id = $1
               AND activo = TRUE`,
            [payload.sub]
        );

        if (resultado.rowCount === 0) {
            return res.status(401).json({
                codigo: 'CLIENTE_INACTIVO',
                mensaje: 'Cliente no disponible'
            });
        }

        req.usuario = {
            id: resultado.rows[0].id,
            dni: resultado.rows[0].dni,
            rol: 'CLIENTE'
        };

        next();

    } catch (error) {
        next(error);
    }
}

module.exports = {
    autenticar
};