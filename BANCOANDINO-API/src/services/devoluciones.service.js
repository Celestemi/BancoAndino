const crypto = require('crypto');
const { pool } = require('../config/database');

function errorNegocio(codigo, mensaje, status = 400) {
    const error = new Error(mensaje);
    error.codigo = codigo;
    error.status = status;
    return error;
}

async function crearDevolucion(comercio, datos) {
    const {
        cobroId,
        motivo,
        uuidOperacion
    } = datos;

    const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify([cobroId, motivo]))
        .digest('hex');

    const db = await pool.connect();

    try {
        await db.query('BEGIN');

        // Proteger la operacion contra solicitudes duplicadas.
        await db.query(
            `SELECT pg_advisory_xact_lock(
                hashtextextended($1::text, 0)
            )`,
            [uuidOperacion]
        );

        const operacionAnterior = await db.query(
            `SELECT *
             FROM operaciones_procesadas
             WHERE uuid_operacion = $1`,
            [uuidOperacion]
        );

        if (operacionAnterior.rowCount > 0) {
            const anterior = operacionAnterior.rows[0];

            if (
                anterior.tipo !== 'DEVOLUCION' ||
                String(anterior.comercio_id) !==
                    String(comercio.id) ||
                anterior.solicitud_hash !== hash
            ) {
                throw errorNegocio(
                    'UUID_CONFLICTO',
                    'La operacion ya fue utilizada',
                    409
                );
            }

            await db.query('COMMIT');

            return anterior.resultado_json;
        }

        // Consultar y bloquear el cobro original.
        const consulta = await db.query(
            `SELECT
                q.*,
                t.id AS transferencia_original_id,
                t.cuenta_origen_id,
                t.cuenta_destino_id
             FROM cobros_qr q
             INNER JOIN transferencias t
                ON t.cobro_qr_id = q.id
             WHERE q.id = $1
               AND q.comercio_id = $2
               AND t.estado = 'CONFIRMADA'
               AND t.tipo = 'PAGO_QR'
             FOR UPDATE OF q`,
            [cobroId, comercio.id]
        );

        if (consulta.rowCount === 0) {
            throw errorNegocio(
                'COBRO_NO_ENCONTRADO',
                'El cobro solicitado no existe',
                404
            );
        }

        const cobro = consulta.rows[0];

        if (cobro.estado === 'DEVUELTO') {
            throw errorNegocio(
                'COBRO_YA_DEVUELTO',
                'El cobro ya fue devuelto',
                409
            );
        }

        if (cobro.estado !== 'CONFIRMADO') {
            throw errorNegocio(
                'COBRO_NO_CONFIRMADO',
                'Solo se pueden devolver pagos confirmados',
                409
            );
        }

        // Verificar devoluciones anteriores.
        const existente = await db.query(
            `SELECT id
             FROM devoluciones
             WHERE cobro_qr_id = $1`,
            [cobroId]
        );

        if (existente.rowCount > 0) {
            throw errorNegocio(
                'DEVOLUCION_EXISTENTE',
                'El cobro ya tiene una devolucion',
                409
            );
        }

        // Bloquear ambas cuentas en orden estable.
        const cuentas = await db.query(
            `SELECT *
             FROM cuentas
             WHERE id IN ($1, $2)
             ORDER BY id
             FOR UPDATE`,
            [
                cobro.cuenta_destino_id,
                cobro.cuenta_origen_id
            ]
        );

        const origen = cuentas.rows.find(
            c => String(c.id) ===
                String(cobro.cuenta_destino_id)
        );

        const destino = cuentas.rows.find(
            c => String(c.id) ===
                String(cobro.cuenta_origen_id)
        );

        if (!origen || !destino) {
            throw errorNegocio(
                'CUENTA_NO_ENCONTRADA',
                'No se encontraron las cuentas',
                404
            );
        }

        if (
            origen.estado !== 'ACTIVA' ||
            destino.estado !== 'ACTIVA'
        ) {
            throw errorNegocio(
                'CUENTA_INACTIVA',
                'Una cuenta no esta disponible',
                409
            );
        }

        if (
            origen.moneda !== cobro.moneda ||
            destino.moneda !== cobro.moneda
        ) {
            throw errorNegocio(
                'MONEDA_INVALIDA',
                'Las monedas no coinciden',
                409
            );
        }

        // Descontar el dinero de CineMax.
        const cargo = await db.query(
            `UPDATE cuentas
             SET saldo = saldo - $1::numeric,
                 actualizado_en = NOW(),
                 version = version + 1
             WHERE id = $2
               AND saldo >= $1::numeric
             RETURNING saldo`,
            [cobro.monto, origen.id]
        );

        if (cargo.rowCount === 0) {
            throw errorNegocio(
                'SALDO_COMERCIO_INSUFICIENTE',
                'El comercio no dispone de saldo suficiente',
                409
            );
        }

        // Devolver el dinero al cliente.
        const abono = await db.query(
            `UPDATE cuentas
             SET saldo = saldo + $1::numeric,
                 actualizado_en = NOW(),
                 version = version + 1
             WHERE id = $2
             RETURNING saldo`,
            [cobro.monto, destino.id]
        );

        const nroOperacion =
            'BA-DEV-' + crypto.randomUUID().toUpperCase();

        const referencia =
            'DEV-' + crypto.randomUUID().toUpperCase();

        // Registrar transferencia de devolucion.
        const transferencia = await db.query(
            `INSERT INTO transferencias (
                cuenta_origen_id,
                cuenta_destino_id,
                nro_operacion,
                monto,
                moneda,
                tipo,
                estado,
                descripcion,
                uuid_operacion,
                confirmado_en
            )
            VALUES (
                $1, $2, $3, $4, $5,
                'DEVOLUCION', 'CONFIRMADA',
                $6, $7, NOW()
            )
            RETURNING id`,
            [
                origen.id,
                destino.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                motivo,
                uuidOperacion
            ]
        );

        // Registrar cargo al comercio.
        await db.query(
            `INSERT INTO movimientos (
                cuenta_id,
                referencia,
                tipo,
                naturaleza,
                monto,
                moneda,
                saldo_anterior,
                saldo_posterior,
                descripcion
            )
            VALUES (
                $1, $2, 'DEVOLUCION', 'CARGO',
                $3, $4, $5, $6, $7
            )`,
            [
                origen.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                origen.saldo,
                cargo.rows[0].saldo,
                'Devolucion de cobro ' + cobro.referencia
            ]
        );

        // Registrar abono al cliente.
        await db.query(
            `INSERT INTO movimientos (
                cuenta_id,
                referencia,
                tipo,
                naturaleza,
                monto,
                moneda,
                saldo_anterior,
                saldo_posterior,
                descripcion
            )
            VALUES (
                $1, $2, 'DEVOLUCION', 'ABONO',
                $3, $4, $5, $6, $7
            )`,
            [
                destino.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                destino.saldo,
                abono.rows[0].saldo,
                'Devolucion de pago QR'
            ]
        );

        // Registrar devolucion.
        const devolucion = await db.query(
            `INSERT INTO devoluciones (
                cobro_qr_id,
                transferencia_original_id,
                transferencia_devolucion_id,
                referencia,
                monto,
                moneda,
                motivo,
                estado,
                uuid_operacion,
                confirmado_en
            )
            VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, 'CONFIRMADA', $8, NOW()
            )
            RETURNING id, confirmado_en`,
            [
                cobro.id,
                cobro.transferencia_original_id,
                transferencia.rows[0].id,
                referencia,
                cobro.monto,
                cobro.moneda,
                motivo,
                uuidOperacion
            ]
        );

        // Actualizar estado del cobro original.
        await db.query(
            `UPDATE cobros_qr
             SET estado = 'DEVUELTO',
                 actualizado_en = NOW(),
                 version = version + 1
             WHERE id = $1`,
            [cobro.id]
        );

        const respuesta = {
            id: devolucion.rows[0].id,
            cobroId: cobro.id,
            referencia,
            transferenciaOriginalId:
                cobro.transferencia_original_id,
            transferenciaDevolucionId:
                transferencia.rows[0].id,
            nroOperacion,
            monto: cobro.monto,
            moneda: cobro.moneda,
            motivo,
            estado: 'CONFIRMADA',
            confirmadoEn:
                devolucion.rows[0].confirmado_en
        };

        // Guardar resultado para garantizar idempotencia.
        await db.query(
            `INSERT INTO operaciones_procesadas (
                uuid_operacion,
                tipo,
                comercio_id,
                id_recurso,
                solicitud_hash,
                resultado_json,
                codigo_http
            )
            VALUES (
                $1, 'DEVOLUCION', $2,
                $3, $4, $5, 201
            )`,
            [
                uuidOperacion,
                comercio.id,
                devolucion.rows[0].id,
                hash,
                JSON.stringify(respuesta)
            ]
        );

        await db.query('COMMIT');

        return respuesta;

    } catch (error) {
        await db.query('ROLLBACK');
        throw error;

    } finally {
        db.release();
    }
}

async function consultarDevolucion(comercioId, devolucionId) {
    const resultado = await pool.query(
        `SELECT
            d.id,
            d.cobro_qr_id AS "cobroId",
            d.referencia,
            d.transferencia_original_id
                AS "transferenciaOriginalId",
            d.transferencia_devolucion_id
                AS "transferenciaDevolucionId",
            t.nro_operacion AS "nroOperacion",
            d.monto,
            d.moneda,
            d.motivo,
            d.estado,
            d.solicitado_en AS "solicitadoEn",
            d.confirmado_en AS "confirmadoEn"
         FROM devoluciones d
         INNER JOIN cobros_qr q
            ON q.id = d.cobro_qr_id
         LEFT JOIN transferencias t
            ON t.id = d.transferencia_devolucion_id
         WHERE d.id = $1
           AND q.comercio_id = $2`,
        [devolucionId, comercioId]
    );

    return resultado.rows[0] || null;
}

module.exports = {
    crearDevolucion,
    consultarDevolucion
};