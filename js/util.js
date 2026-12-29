/* Utilidades: texto, datas e horários. Funciona no navegador e no Node. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.Util = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const DIAS_TEXTO = { domingo: 0, dom: 0, segunda: 1, seg: 1, terca: 2, ter: 2, quarta: 3, qua: 3, quinta: 4, qui: 4, sexta: 5, sex: 5, sabado: 6, sab: 6 };
  /** minúsculas, sem acento, sem pontuação (mantém : e / para horas e datas) */
  const normalizar = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s:\/]/g, ' ').replace(/\s+/g, ' ').trim();
  const minutos = (h) => { const m = /^(\d{1,2})h(\d{2})?$/.exec(h); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : NaN; };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  /** Date local de um horário da agenda */
  const quando = (slot) => { const d = deIso(slot.data); const m = minutos(slot.hora); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };
  const dd = (n) => String(n).padStart(2, '0');
  const diaCurto = (d) => `${DIAS[d.getDay()]} ${dd(d.getDate())}/${dd(d.getMonth() + 1)}`;
  const rotulo = (slot) => `${diaCurto(deIso(slot.data))} às ${slot.hora.replace(/h00$/, 'h')}`;
  const horas = (a, b) => (b - a) / 3600000;
  /** Desloca a agenda inteira para que a primeira segunda-feira dos dados caia na segunda da semana de `hoje`. Mantém o dia da semana. */
  function deslocar(dados, hoje) {
    const copia = JSON.parse(JSON.stringify(dados));
    const inicio = copia.agenda.map((a) => deIso(a.data)).sort((x, y) => x - y)[0];
    const alvo = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()); alvo.setDate(alvo.getDate() - ((alvo.getDay() + 6) % 7));
    const dias = Math.round((alvo - inicio) / 86400000);
    const mover = (s) => { const d = deIso(s); d.setDate(d.getDate() + dias); return iso(d); };
    copia.agenda.forEach((a) => { a.data = mover(a.data); });
    copia.lista_espera.forEach((e) => { e.desde = mover(e.desde); });
    return copia;
  }
  const temAlguma = (texto, lista) => lista.find((p) => texto.includes(p)) || null;
  return { DIAS, DIAS_TEXTO, normalizar, minutos, iso, deIso, quando, diaCurto, rotulo, horas, deslocar, temAlguma };
});
