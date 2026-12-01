(function () {
  'use strict';
  var reloj = document.getElementById('reloj');
  var titulo = document.getElementById('titulo');
  var mensaje = document.getElementById('mensaje');
  var nota = document.getElementById('nota');
  var restante = 0;
  var fin = false;

  function dos(n) { return (n < 10 ? '0' : '') + n; }

  function pintar() {
    var s = Math.max(0, restante);
    reloj.textContent = dos(Math.floor(s / 60)) + ':' + dos(s % 60);
  }

  function terminar() {
    if (fin) return;
    fin = true;
    titulo.textContent = 'Ya estamos de vuelta';
    mensaje.textContent = 'El mantenimiento terminó.';
    nota.textContent = 'Te llevamos al panel…';
    reloj.textContent = '00:00';
    setTimeout(function () { window.location.href = '/admin/index.html'; }, 1500);
  }

  function consultar() {
    if (fin) return;
    fetch('/api/v1/mantenimiento', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.activo) { restante = d.segundosRestantes; pintar(); } else { terminar(); }
      })
      .catch(function () { /* sin conexión: se reintenta en el siguiente ciclo */ });
  }

  setInterval(function () {
    if (fin) return;
    restante -= 1;
    pintar();
    if (restante <= 0) consultar();
  }, 1000);
  setInterval(consultar, 10000);
  consultar();
})();