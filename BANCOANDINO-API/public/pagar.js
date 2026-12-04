// Banca web de demostracion: usa la API REAL de Banco Andino (login JWT, consulta de QR y pago).
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let qrToken = (params.get('token') || '').replace(/^BANCOANDINO:QR:/, '');
  let jwt = null;

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  }
  async function api(metodo, ruta, cuerpo) {
    const r = await fetch(ruta, {
      method: metodo,
      headers: Object.assign({ 'Content-Type': 'application/json' }, jwt ? { Authorization: 'Bearer ' + jwt } : {}),
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.mensaje || ('Error HTTP ' + r.status));
    return datos;
  }
  function error(msg) { $('error').textContent = msg || ''; }
  function mostrarCobro(c) {
    $('cobro').classList.remove('oculto');
    $('cobro').innerHTML = '<h2>' + (c.comercio || 'Comercio') + '</h2>' +
      '<div class="monto">' + c.moneda + ' ' + Number(c.monto).toFixed(2) + '</div>' +
      '<div>Ref: ' + c.referencia + '</div><div>Estado: <b>' + c.estado + '</b></div>';
  }

  $('btn-login').onclick = async () => {
    error('');
    if (!qrToken) { error('Falta el token del QR en el enlace'); return; }
    $('btn-login').disabled = true;
    try {
      const login = await api('POST', '/api/auth/login', {
        dni: $('dni').value.trim(), tarjeta: $('tarjeta').value.trim(), contrasena: $('clave').value
      });
      jwt = login.token;
      const cobro = await api('GET', '/api/qr/' + encodeURIComponent(qrToken));
      mostrarCobro(cobro);
      if (cobro.estado !== 'PENDIENTE') { error('Este cobro ya no esta pendiente (' + cobro.estado + ')'); return; }
      const cuentas = await api('GET', '/api/cuentas');
      const lista = Array.isArray(cuentas) ? cuentas : (cuentas.cuentas || []);
      $('cuenta').innerHTML = lista.map((c) =>
        '<option value="' + c.id + '">' + c.tipoCuenta + ' ' + c.numeroCuenta + ' - ' + c.moneda + ' ' + Number(c.saldo).toFixed(2) + '</option>').join('');
      $('paso-login').classList.add('oculto');
      $('paso-pago').classList.remove('oculto');
    } catch (e) { error(e.message); } finally { $('btn-login').disabled = false; }
  };

  const operacion = uuid(); // un UUID por intento: reintentos no duplican el cargo
  $('btn-pagar').onclick = async () => {
    error('');
    $('btn-pagar').disabled = true;
    try {
      const pago = await api('POST', '/api/qr/pagar', {
        qrToken: qrToken, cuentaId: Number($('cuenta').value), uuidOperacion: operacion
      });
      $('paso-pago').classList.add('oculto');
      $('resultado').classList.remove('oculto');
      $('resultado').innerHTML = '<h2 class="ok">Pago confirmado por Banco Andino</h2>' +
        '<div>Operacion: ' + (pago.nroOperacion || pago.numeroOperacion || pago.id || '-') + '</div>' +
        '<p>Vuelve a la app CineMax: el pedido se actualizara a PAGADO.</p>';
    } catch (e) { error(e.message); $('btn-pagar').disabled = false; }
  };
})();
