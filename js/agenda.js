/* Ferramentas de agenda da Sofia. Toda mudança na agenda passa por aqui, e cada regra do escopo é conferida no código:
   só horário livre, antecedência mínima de 2 h, convênio aceito na especialidade, um horário por paciente por dia,
   cancelamento sem custo até 24 h, vaga liberada oferecida à lista de espera. A IA nunca mexe na agenda diretamente. */
(function (root, f) {
  if (typeof module === 'object' && module.exports) module.exports = f(require('./util.js'));
  else root.Agenda = f(root.Util);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';
  const ANTECEDENCIA_H = 2, CANCELAMENTO_H = 24;

  function Agenda(dados, agora) {
    this.dados = dados;
    this.agora = agora;
    this.slots = dados.agenda.map((a, i) => Object.assign({ id: 'h' + i }, a));
    this.espera = dados.lista_espera.map((e) => Object.assign({}, e));
    this.eventos = [];
  }
  const P = Agenda.prototype;
  P.registrar = function (tipo, texto, extra) { const e = Object.assign({ tipo, texto, em: new Date(this.agora) }, extra || {}); this.eventos.push(e); return e; };
  P.especialidades = function () { return this.dados.profissionais.map((p) => p.especialidade); };
  P.profissionalDe = function (esp) { return this.dados.profissionais.find((p) => p.especialidade === esp) || null; };
  P.planos = function () { return this.dados.convenios.map((c) => c.plano); };

  /** O plano atende a especialidade? Particular sempre pode. */
  P.cobre = function (plano, esp) {
    if (!plano || plano === 'Particular') return { ok: true };
    const c = this.dados.convenios.find((x) => U.normalizar(x.plano) === U.normalizar(plano));
    if (!c) return { ok: false, motivo: 'plano_nao_aceito' };
    if (c.especialidades === 'Todas' || c.especialidades.split('; ').includes(esp)) return { ok: true };
    return { ok: false, motivo: 'especialidade_fora_do_plano', aceitas: c.especialidades };
  };
  P.preco = function (esp) {
    const n = U.normalizar(esp);
    return this.dados.precos.find((p) => U.normalizar(p.atendimento).includes(n)) || (n === 'clinico geral' ? this.dados.precos.find((p) => U.normalizar(p.atendimento) === 'avaliacao') : null) || null;
  };

  /** Até `limite` horários livres, com a antecedência mínima, na especialidade ou com o profissional. */
  P.buscarHorarios = function (o) {
    const minimo = new Date(this.agora.getTime() + ANTECEDENCIA_H * 3600000);
    const desde = o.aPartirDe ? U.deIso(o.aPartirDe) : null;
    const lista = this.slots.filter((s) => s.status === 'Livre'
      && (!o.especialidade || s.especialidade === o.especialidade)
      && (!o.profissional || s.profissional === o.profissional)
      && (o.diaSemana == null || U.deIso(s.data).getDay() === o.diaSemana)
      && U.quando(s) >= minimo && (!desde || U.quando(s) >= desde)
      && (!o.excluir || !o.excluir.includes(s.id)));
    lista.sort((a, b) => U.quando(a) - U.quando(b));
    // espalha as opções: no máximo uma por dia, para o paciente ter escolha de verdade
    const out = [], dias = new Set();
    for (const s of lista) { if (out.length >= (o.limite || 3)) break; if (o.mesmoDia || !dias.has(s.data)) { out.push(s); dias.add(s.data); } }
    return out;
  };
  P.slot = function (id) { return this.slots.find((s) => s.id === id) || null; };
  P.consultasDe = function (telefone) {
    return this.slots.filter((s) => s.telefone === telefone && ['Agendado', 'Confirmado', 'Aguardando confirmação'].includes(s.status) && U.quando(s) > this.agora)
      .sort((a, b) => U.quando(a) - U.quando(b));
  };

  P.marcar = function (o) {
    const s = this.slot(o.slotId);
    if (!s) return { ok: false, erro: 'horario_inexistente' };
    if (s.status !== 'Livre') return { ok: false, erro: 'horario_ocupado' };
    if (U.horas(this.agora, U.quando(s)) < ANTECEDENCIA_H) return { ok: false, erro: 'antecedencia_minima' };
    if (!o.paciente || !o.telefone) return { ok: false, erro: 'dados_do_paciente' };
    const cob = this.cobre(o.convenio, s.especialidade);
    if (!cob.ok) return { ok: false, erro: cob.motivo };
    if (this.slots.some((x) => x !== s && x.telefone === o.telefone && x.data === s.data && x.id !== o.ignorar && ['Agendado', 'Confirmado', 'Aguardando confirmação'].includes(x.status)))
      return { ok: false, erro: 'paciente_ja_tem_horario_no_dia' };
    Object.assign(s, { paciente: o.paciente, telefone: o.telefone, convenio: o.convenio || 'Particular', status: 'Agendado', origem: o.origem || 'WhatsApp (Sofia)', motivo: o.motivo || '' });
    this.registrar('marcada', `${o.paciente} · ${s.especialidade} · ${s.profissional} · ${U.rotulo(s)}`, { slotId: s.id });
    return { ok: true, slot: s };
  };

  P.liberar = function (s) {
    const ant = { paciente: s.paciente };
    Object.assign(s, { paciente: '', telefone: '', convenio: '', status: 'Livre', origem: '', motivo: '' });
    const idx = this.espera.findIndex((e) => e.especialidade === s.especialidade && !e.ofertado);
    let oferta = null;
    if (idx >= 0) { this.espera[idx].ofertado = s.id; oferta = this.espera[idx]; this.registrar('vaga_oferecida', `${U.rotulo(s)} oferecida a ${oferta.paciente}, da lista de espera`, { slotId: s.id }); }
    else this.registrar('vaga_aberta', `${U.rotulo(s)} · ${s.profissional} ficou livre`, { slotId: s.id });
    return { anterior: ant, oferta };
  };

  P.remarcar = function (o) {
    const velho = this.slot(o.slotIdAtual);
    if (!velho || velho.telefone !== o.telefone) return { ok: false, erro: 'consulta_nao_encontrada' };
    const r = this.marcar({ slotId: o.slotIdNovo, paciente: velho.paciente, telefone: velho.telefone, convenio: velho.convenio, motivo: velho.motivo, ignorar: velho.id });
    if (!r.ok) return r;
    this.eventos.pop();
    this.registrar('remarcada', `${velho.paciente} · de ${U.rotulo(velho)} para ${U.rotulo(r.slot)}`, { slotId: r.slot.id });
    const lib = this.liberar(velho);
    return { ok: true, slot: r.slot, oferta: lib.oferta };
  };

  P.cancelar = function (o) {
    const s = this.slot(o.slotId);
    if (!s || s.telefone !== o.telefone) return { ok: false, erro: 'consulta_nao_encontrada' };
    const taxa = U.horas(this.agora, U.quando(s)) < CANCELAMENTO_H;
    const nome = s.paciente, rot = U.rotulo(s);
    this.registrar('cancelada', `${nome} · ${rot}${taxa ? ' · menos de 24 h' : ''}`, { slotId: s.id });
    const lib = this.liberar(s);
    return { ok: true, taxa, oferta: lib.oferta };
  };

  P.confirmar = function (o) {
    const s = this.slot(o.slotId);
    if (!s || s.telefone !== o.telefone) return { ok: false, erro: 'consulta_nao_encontrada' };
    s.status = 'Confirmado';
    this.registrar('confirmada', `${s.paciente} · ${U.rotulo(s)} · ${s.profissional}`, { slotId: s.id });
    return { ok: true, slot: s };
  };

  P.entrarNaEspera = function (o) {
    if (this.espera.some((e) => e.paciente === o.paciente && e.especialidade === o.especialidade)) return { ok: true, repetido: true };
    this.espera.push({ paciente: o.paciente, telefone: o.telefone, especialidade: o.especialidade, preferencia: o.preferencia || 'qualquer horário', desde: U.iso(this.agora) });
    this.registrar('lista_espera', `${o.paciente} entrou na lista de espera de ${o.especialidade}`);
    return { ok: true };
  };

  /** Consultas que precisam de lembrete agora: entre 24 h e 48 h à frente, ainda sem confirmação. */
  P.lembretes = function () {
    return this.slots.filter((s) => ['Agendado', 'Aguardando confirmação'].includes(s.status)).filter((s) => { const h = U.horas(this.agora, U.quando(s)); return h > 0 && h <= 48; });
  };
  P.avancar = function (horas) { this.agora = new Date(this.agora.getTime() + horas * 3600000); };

  Agenda.ANTECEDENCIA_H = ANTECEDENCIA_H; Agenda.CANCELAMENTO_H = CANCELAMENTO_H;
  return Agenda;
});
