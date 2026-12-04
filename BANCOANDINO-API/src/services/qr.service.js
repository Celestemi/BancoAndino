const crypto = require('crypto');
const QRCode = require('qrcode');
const { pool } = require('../config/database');

function errorNegocio(codigo, mensaje, status = 400) {
    const error = new Error(mensaje);
    error.codigo = codigo;
    error.status = status;
    return error;
}

async function transaccion(operacion) {
    const db = await pool.connect();

    try {
        await db.query('BEGIN');

        const resultado = await operacion(db);

        await db.query('COMMIT');

        return resultado;

    } catch (error) {
        await db.query('ROLLBACK');
        throw error;

    } finally {
        db.release();
    }
}

function hashSolicitud(datos) {
    return crypto
        .createHash('sha256')
        .update(JSON.stringify(datos))
        .digest('hex');
}

async function buscarOperacion(
    db,
    uuid,
    tipo,
    actor,
    actorId,
    hash
) {
    await db.query(
        `SELECT pg_advisory_xact_lock(
            hashtextextended($1::text, 0)
        )`,
        [uuid]
    );

    const resultado = await db.query(
        `SELECT *
         FROM operaciones_procesadas
         WHERE uuid_operacion = $1`,
        [uuid]
    );

    if (resultado.rowCount === 0) {
        return null;
    }

    const anterior = resultado.rows[0];

    if (
        anterior.tipo !== tipo ||
        String(anterior[actor]) !== String(actorId) ||
        anterior.solicitud_hash !== hash
    ) {
        throw errorNegocio(
            'UUID_CONFLICTO',
            'La operacion ya fue utilizada',
            409
        );
    }

    return anterior.resultado_json;
}

async function generarImagenQR(token) {
    return QRCode.toDataURL(
        'BANCOANDINO:QR:' + token,
        {
            width: 300,
            margin: 2,
            errorCorrectionLevel: 'M'
        }
    );
}

async function crearCobro(comercio, datos) {
    const {
        referencia,
        monto,
        descripcion,
        uuidOperacion
    } = datos;

    const moneda = datos.moneda || 'PEN';
    const vigenciaMinutos = datos.vigenciaMinutos || 8;

    const hash = hashSolicitud([
        referencia,
        monto,
        moneda,
        descripcion || null,
        vigenciaMinutos
    ]);

    return transaccion(async (db) => {
        const anterior = await buscarOperacion(
            db,
            uuidOperacion,
            'CREAR_COBRO_QR',
            'comercio_id',
            comercio.id,
            hash
        );

        if (anterior) {
            return anterior;
        }

        if (comercio.moneda !== moneda) {
            throw errorNegocio(
                'MONEDA_INVALIDA',
                'La moneda no coincide con la cuenta'
            );
        }

        const resultado = await db.query(
            `INSERT INTO cobros_qr (
                comercio_id,
                referencia,
                monto,
                moneda,
                descripcion,
                vence_en,
                uuid_operacion
            )
            VALUES (
                $1, $2, $3, $4, $5,
                NOW() + ($6::int * INTERVAL '1 minute'),
                $7
            )
            ON CONFLICT (comercio_id, referencia)
            DO NOTHING
            RETURNING *`,
            [
                comercio.id,
                referencia,
                monto,
                moneda,
                descripcion || null,
                vigenciaMinutos,
                uuidOperacion
            ]
        );

        if (resultado.rowCount === 0) {
            throw errorNegocio(
                'REFERENCIA_DUPLICADA',
                'La referencia ya tiene un cobro',
                409
            );
        }

        const cobro = resultado.rows[0];

        const respuesta = {
            id: cobro.id,
            referencia: cobro.referencia,
            comercio: comercio.nombreComercial,
            monto: cobro.monto,
            moneda: cobro.moneda,
            estado: cobro.estado,
            qrToken: cobro.qr_token,
            qrContenido: 'BANCOANDINO:QR:' + cobro.qr_token,
            qrImagen: await generarImagenQR(cobro.qr_token),
            venceEn: cobro.vence_en
        };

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
            VALUES ($1, $2, $3, $4, $5, $6, 201)`,
            [
                uuidOperacion,
                'CREAR_COBRO_QR',
                comercio.id,
                cobro.id,
                hash,
                JSON.stringify(respuesta)
            ]
        );

        return respuesta;
    });
}

async function consultarCobro(comercioId, cobroId) {
    const resultado = await pool.query(
        `SELECT
            id,
            referencia,
            monto,
            moneda,
            descripcion,
            CASE
                WHEN estado = 'PENDIENTE'
                 AND vence_en <= NOW()
                THEN 'VENCIDO'
                ELSE estado
            END AS estado,
            nro_operacion AS "nroOperacion",
            vence_en AS "venceEn",
            confirmado_en AS "confirmadoEn"
         FROM cobros_qr
         WHERE id = $1
           AND comercio_id = $2`,
        [cobroId, comercioId]
    );

    return resultado.rows[0] || null;
}

async function consultarQR(token) {
    const resultado = await pool.query(
        `SELECT
            q.id,
            q.referencia,
            c.nombre_comercial AS comercio,
            q.monto,
            q.moneda,
            q.descripcion,
            CASE
                WHEN q.estado = 'PENDIENTE'
                 AND q.vence_en <= NOW()
                THEN 'VENCIDO'
                ELSE q.estado
            END AS estado,
            q.vence_en AS "venceEn"
         FROM cobros_qr q
         INNER JOIN comercios c
            ON c.id = q.comercio_id
         WHERE q.qr_token = $1
           AND c.activo = TRUE`,
        [token]
    );

    return resultado.rows[0] || null;
}

async function pagarQR(clienteId, datos) {
    const {
        qrToken,
        cuentaId,
        uuidOperacion
    } = datos;

    const hash = hashSolicitud([
        qrToken,
        String(cuentaId)
    ]);

    return transaccion(async (db) => {
        const anterior = await buscarOperacion(
            db,
            uuidOperacion,
            'PAGAR_QR',
            'cliente_id',
            clienteId,
            hash
        );

        if (anterior) {
            return anterior;
        }

        const consulta = await db.query(
            `SELECT
                q.*,
                c.cuenta_id AS cuenta_destino_id,
                c.nombre_comercial,
                c.activo AS comercio_activo,
                q.vence_en > NOW() AS vigente
             FROM cobros_qr q
             INNER JOIN comercios c
                ON c.id = q.comercio_id
             WHERE q.qr_token = $1
             FOR UPDATE OF q`,
            [qrToken]
        );

        if (consulta.rowCount === 0) {
            throw errorNegocio(
                'QR_NO_ENCONTRADO',
                'El codigo QR no existe',
                404
            );
        }

        const cobro = consulta.rows[0];

        if (cobro.estado !== 'PENDIENTE') {
            throw errorNegocio(
                'QR_NO_DISPONIBLE',
                'El cobro ya fue procesado',
                409
            );
        }

        if (!cobro.vigente) {
            throw errorNegocio(
                'QR_VENCIDO',
                'El codigo QR ha vencido',
                409
            );
        }

        if (!cobro.comercio_activo) {
            throw errorNegocio(
                'COMERCIO_INACTIVO',
                'El comercio no esta disponible',
                409
            );
        }

        if (
            String(cuentaId) ===
            String(cobro.cuenta_destino_id)
        ) {
            throw errorNegocio(
                'CUENTA_INVALIDA',
                'La cuenta de origen y destino coinciden'
            );
        }

        // Bloquear ambas cuentas en orden estable.
        const cuentas = await db.query(
            `SELECT *
             FROM cuentas
             WHERE id IN ($1, $2)
             ORDER BY id
             FOR UPDATE`,
            [cuentaId, cobro.cuenta_destino_id]
        );

        const origen = cuentas.rows.find(
            c => String(c.id) === String(cuentaId)
        );

        const destino = cuentas.rows.find(
            c => String(c.id) ===
                String(cobro.cuenta_destino_id)
        );

        if (
            !origen ||
            String(origen.cliente_id) !== String(clienteId)
        ) {
            throw errorNegocio(
                'CUENTA_NO_ENCONTRADA',
                'La cuenta solicitada no existe',
                404
            );
        }

        if (
            !destino ||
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
                'Las monedas no coinciden'
            );
        }

        // Descontar utilizando aritmetica NUMERIC de PostgreSQL.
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
                'SALDO_INSUFICIENTE',
                'No dispone de saldo suficiente',
                409
            );
        }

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
            'BA-' + crypto.randomUUID().toUpperCase();

        const transferencia = await db.query(
            `INSERT INTO transferencias (
                cuenta_origen_id,
                cuenta_destino_id,
                cobro_qr_id,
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
                $1, $2, $3, $4, $5, $6,
                'PAGO_QR', 'CONFIRMADA',
                $7, $8, NOW()
            )
            RETURNING id`,
            [
                origen.id,
                destino.id,
                cobro.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                cobro.descripcion,
                uuidOperacion
            ]
        );

        // Registrar cargo del cliente.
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
                $1, $2, 'PAGO_QR', 'CARGO',
                $3, $4, $5, $6, $7
            )`,
            [
                origen.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                origen.saldo,
                cargo.rows[0].saldo,
                'Pago QR a ' + cobro.nombre_comercial
            ]
        );

        // Registrar abono del comercio.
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
                $1, $2, 'PAGO_QR', 'ABONO',
                $3, $4, $5, $6, $7
            )`,
            [
                destino.id,
                nroOperacion,
                cobro.monto,
                cobro.moneda,
                destino.saldo,
                abono.rows[0].saldo,
                'Cobro QR ' + cobro.referencia
            ]
        );

        const confirmado = await db.query(
            `UPDATE cobros_qr
             SET estado = 'CONFIRMADO',
                 cuenta_pagadora_id = $1,
                 nro_operacion = $2,
                 confirmado_en = clock_timestamp(),
                 actualizado_en = clock_timestamp(),
                 version = version + 1
             WHERE id = $3
               AND estado = 'PENDIENTE'
               AND vence_en > clock_timestamp()
             RETURNING confirmado_en`,
            [origen.id, nroOperacion, cobro.id]
        );

        if (confirmado.rowCount === 0) {
            throw errorNegocio(
                'QR_VENCIDO',
                'El cobro ya no esta disponible',
                409
            );
        }

        const respuesta = {
            cobroId: cobro.id,
            transferenciaId: transferencia.rows[0].id,
            referencia: cobro.referencia,
            nroOperacion,
            comercio: cobro.nombre_comercial,
            monto: cobro.monto,
            moneda: cobro.moneda,
            estado: 'CONFIRMADO',
            saldoDisponible: cargo.rows[0].saldo,
            confirmadoEn:
                confirmado.rows[0].confirmado_en
        };

        await db.query(
            `INSERT INTO operaciones_procesadas (
                uuid_operacion,
                tipo,
                cliente_id,
                id_recurso,
                solicitud_hash,
                resultado_json,
                codigo_http
            )
            VALUES ($1, $2, $3, $4, $5, $6, 200)`,
            [
                uuidOperacion,
                'PAGAR_QR',
                clienteId,
                cobro.id,
                hash,
                JSON.stringify(respuesta)
            ]
        );

        return respuesta;
    });
}

module.exports = {
    crearCobro,
    consultarCobro,
    consultarQR,
    pagarQR
};