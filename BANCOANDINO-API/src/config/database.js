require('dotenv').config();

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL no configurada');
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
});

pool.on('error', (error) => {
    console.error('Error en el pool:', error.message);
});

async function verificarConexion() {
    const resultado = await pool.query(`
        SELECT
            current_database() AS base_datos,
            NOW() AS fecha_servidor
    `);

    console.log('Banco Andino conectado a Neon');
    console.log(resultado.rows[0]);

    return resultado.rows[0];
}

module.exports = {
    pool,
    verificarConexion
};