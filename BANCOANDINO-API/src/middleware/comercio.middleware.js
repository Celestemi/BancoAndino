const crypto = require('crypto');
const { pool } = require('../config/database');

async function autenticarComercio(req, res, next) {
    try {
        const apiKey = req.get('X-API-Key');

        if (!apiKey) {
            return res.status(401).json({
                codigo: 'API_KEY_REQUERIDA',
                mensaje: 'Se requiere una API Key'
            });
        }

        if (!/^[a-f0-9]{64}$/.test(apiKey)) {
            return res.status(401).json({
                codigo: 'API_KEY_INVALIDA',
                mensaje: 'Credenciales de comercio invalidas'
            });
        }

        const hash = crypto
            .createHash('sha256')
            .update(apiKey)
            .digest('hex');

        const resultado = await pool.query(
            `SELECT
                co.id,
                co.codigo,
                co.nombre_comercial AS "nombreComercial",
                co.cuenta_id AS "cuentaId",
                c.moneda
            FROM comercios co
            INNER JOIN cuentas c
                ON c.id = co.cuenta_id
            WHERE co.api_key_hash = $1
              AND co.activo = TRUE
              AND c.estado = 'ACTIVA'`,
            [hash]
        );

        if (resultado.rowCount !== 1) {
            return res.status(401).json({
                codigo: 'API_KEY_INVALIDA',
                mensaje: 'Credenciales de comercio invalidas'
            });
        }

        req.comercio = resultado.rows[0];

        next();

    } catch (error) {
        next(error);
    }
}

module.exports = {
    autenticarComercio
};