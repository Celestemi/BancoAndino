const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');

async function iniciarSesion(dni, tarjeta, contrasena) {
    const resultado = await pool.query(
        `SELECT
            id,
            dni,
            nombres,
            apellidos,
            email,
            telefono,
            password_hash
        FROM clientes
        WHERE dni = $1
          AND activo = TRUE`,
        [dni]
    );

    if (resultado.rowCount === 0) {
        return null;
    }

    const cliente = resultado.rows[0];

    const passwordValido = await bcrypt.compare(
        contrasena,
        cliente.password_hash
    );

    if (!passwordValido) {
        return null;
    }

    const tarjetas = await pool.query(
        `SELECT
            t.id,
            t.numero_hash,
            t.ultimos_cuatro
        FROM tarjetas t
        INNER JOIN cuentas c
            ON c.id = t.cuenta_id
        WHERE c.cliente_id = $1
          AND c.estado = 'ACTIVA'
          AND t.estado = 'ACTIVA'
          AND t.fecha_vencimiento >= CURRENT_DATE
          AND t.ultimos_cuatro = $2`,
        [cliente.id, tarjeta.slice(-4)]
    );

    let tarjetaValida = false;

    for (const item of tarjetas.rows) {
        if (await bcrypt.compare(
            tarjeta,
            item.numero_hash
        )) {
            tarjetaValida = true;
            break;
        }
    }

    if (!tarjetaValida) {
        return null;
    }

    const token = jwt.sign(
        {
            dni: cliente.dni,
            rol: 'CLIENTE'
        },
        process.env.JWT_SECRET,
        {
            subject: String(cliente.id),
            expiresIn: process.env.JWT_EXPIRES_IN || '1h',
            issuer: 'bancoandino-api',
            audience: 'bancoandino',
            algorithm: 'HS256'
        }
    );

    return {
        token,
        tipo: 'Bearer',
        cliente: {
            id: cliente.id,
            dni: cliente.dni,
            nombres: cliente.nombres,
            apellidos: cliente.apellidos,
            email: cliente.email,
            telefono: cliente.telefono,
            rol: 'CLIENTE'
        }
    };
}

async function obtenerPerfil(clienteId) {
    const resultado = await pool.query(
        `SELECT
            id,
            dni,
            nombres,
            apellidos,
            email,
            telefono
        FROM clientes
        WHERE id = $1
          AND activo = TRUE`,
        [clienteId]
    );

    return resultado.rows[0] || null;
}

module.exports = {
    iniciarSesion,
    obtenerPerfil
};