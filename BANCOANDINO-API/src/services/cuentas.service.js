const { pool } = require('../config/database');

async function listarCuentas(clienteId) {
    const resultado = await pool.query(
        `SELECT
            id,
            numero_cuenta AS "numeroCuenta",
            cci,
            tipo_cuenta AS "tipoCuenta",
            moneda,
            saldo,
            estado,
            creado_en AS "creadoEn"
        FROM cuentas
        WHERE cliente_id = $1
        ORDER BY id`,
        [clienteId]
    );

    return resultado.rows;
}

async function obtenerCuenta(clienteId, cuentaId) {
    const resultado = await pool.query(
        `SELECT
            id,
            numero_cuenta AS "numeroCuenta",
            cci,
            tipo_cuenta AS "tipoCuenta",
            moneda,
            saldo,
            estado,
            creado_en AS "creadoEn"
        FROM cuentas
        WHERE cliente_id = $1
          AND id = $2`,
        [clienteId, cuentaId]
    );

    return resultado.rows[0] || null;
}

module.exports = {
    listarCuentas,
    obtenerCuenta
};