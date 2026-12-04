require('dotenv').config();

const app = require('./src/app');
const {
    pool,
    verificarConexion
} = require('./src/config/database');

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
    try {
        await verificarConexion();

        const server = app.listen(
            PORT,
            '0.0.0.0',
            () => {
                console.log('==============================');
                console.log('BANCO ANDINO API');
                console.log('Servidor iniciado correctamente');
                console.log(`Puerto: ${PORT}`);
                console.log(`URL: http://localhost:${PORT}`);
                console.log('==============================');
            }
        );

        function cerrarServidor() {
            server.close(async () => {
                await pool.end();
                process.exit(0);
            });
        }

        process.on('SIGINT', cerrarServidor);
        process.on('SIGTERM', cerrarServidor);

    } catch (error) {
        console.error(
            'Error al iniciar el servidor:',
            error.message
        );

        await pool.end();
        process.exit(1);
    }
}

iniciarServidor();