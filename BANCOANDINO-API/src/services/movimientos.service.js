const { pool } = require('../config/database');

async function listarMovimientos(clienteId, cuentaId = null) {
    const parametros = [clienteId];

    let consulta = `
        SELECT
            m.id,
            m.cuenta_id AS "cuentaId",
            c.numero_cuenta AS "numeroCuenta",
            m.referencia,
            m.tipo,
            m.naturaleza,
            m.monto,
            m.moneda,
            m.saldo_anterior AS "saldoAnterior",
            m.saldo_posterior AS "saldoPosterior",
            m.descripcion,
            m.fecha_hora AS "fechaHora"
        FROM movimientos m
        INNER JOIN cuentas c
            ON c.id = m.cuenta_id
        WHERE c.cliente_id = $1
    `;

    if (cuentaId !== null) {
        parametros.push(cuentaId);
        consulta += ` AND m.cuenta_id = $2`;
    }

    consulta += `
        ORDER BY m.fecha_hora DESC, m.id DESC
        LIMIT 100
    `;

    const resultado = await pool.query(
        consulta,
        parametros
    );

    return resultado.rows;
}

module.exports = {
    listarMovimientos
};