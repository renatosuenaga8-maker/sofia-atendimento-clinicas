/* Camada de IA da Sofia. O Claude conversa; o código decide.
   - As regras de segurança (seguranca.js) rodam antes: urgência, sofrimento, pedido de pessoa e pedido de diagnóstico
     nunca chegam à IA, são respondidos pelo motor.
   - A IA devolve JSON com a mensagem e, se quiser, uma ação. Ações de leitura (buscar horários, ver consultas) são
     executadas e o resultado volta para ela. Ações que mudam a agenda passam pela conferência:
     só um horário que o código ofereceu, só depois de a Sofia repetir o resumo e o paciente dizer "sim", e só se a
     agenda aceitar (agenda.js).
   - A mensagem também é conferida: preço tem de existir na planilha, horário citado tem de ter sido oferecido,
     "está marcado" só se marcou de fato, e nada que pareça diagnóstico ou receita. Se algo falha, a mensagem é trocada
     por uma resposta segura e o evento fica registrado para o administrador.
   Provedores, como nos outros projetos: "claude" (dentro do Claude, conta de quem testa), "servidor" (chave própria)
   ou uma função de teste. */
(function (root, f) {
  if (typeof module === 'object' && module.exports) module.exports = f(require('./util.js'), require('./seguranca.js'), require('./motor.js'));
  else root.IA = f(root.Util, root.Seguranca, root.Motor);
})(typeof self !== 'undefined' ? self : this, function (U, S, Motor) {
  'use strict';
  const ACOES = ['nenhuma', 'buscar_horarios', 'ver_consultas', 'marcar', 'remarcar', 'cancelar', 'lista_espera', 'passar_recepcao'];

  function instrucoes(d, agora) {
    const lista = (arr, f) => arr.map(f).join('\n');
    return `Você é a ${d.clinica.Assistente}, assistente virtual da ${d.clinica.Nome} (${d.clinica.Tipo.toLowerCase()}), e atende pacientes no WhatsApp em português do Brasil.
Agora: ${U.diaCurto(agora)} ${String(agora.getHours()).padStart(2, '0')}h${String(agora.getMinutes()).padStart(2, '0')}.
Fale como uma recepcionista gentil e objetiva: mensagens curtas, sem emoji, sem listas longas.

Regras que você nunca quebra:
- Nunca dê diagnóstico, opinião sobre sintoma ou indicação de remédio. Ofereça consulta.
- Nunca invente horário, preço, convênio, preparo ou serviço. Use só os dados abaixo e os resultados das ações.
- Horários: peça a ação buscar_horarios e ofereça só os que voltarem, no máximo três.
- Não chame o paciente por nenhum nome até ele dizer o nome nesta conversa, nem na saudação.
- Antes de marcar ou pôr na lista de espera, peça o nome completo do paciente, com sobrenome. A consulta pode ser para outra pessoa (filho, mãe): use o nome de quem vai ser atendido. Você não sabe o nome do perfil do WhatsApp; pergunte.
- Antes de marcar, remarcar ou cancelar, repita o resumo (especialidade, profissional, dia e hora, convênio ou particular, nome completo do paciente) e pergunte se pode. Só peça a ação depois do "sim" do paciente.
- Pergunte o motivo da consulta só para indicar a especialidade. Não peça CPF, endereço nem histórico de saúde.
- Se não souber, use passar_recepcao.

Dados da clínica:
Endereço: ${d.clinica['Endereço']}. Horário da recepção: ${d.clinica['Horário da recepção']}. Cancelamento sem custo ${d.clinica['Cancelamento sem custo']}.
Profissionais:
${lista(d.profissionais, (p) => `- ${p.nome}, ${p.especialidade}, ${p.dias}, ${p.inicio} às ${p.fim}`)}
Convênios aceitos:
${lista(d.convenios, (c) => `- ${c.plano}: ${c.especialidades}`)}
Preços particulares (${d.pagamento}):
${lista(d.precos, (p) => `- ${p.atendimento}: ${p.valor == null ? 'só com orçamento depois da avaliação' : 'R$ ' + p.valor}${p.observacao ? ' (' + p.observacao + ')' : ''}`)}
Preparos (envie o texto exato):
${lista(d.preparos, (p) => `- ${p.item}: ${p.texto}`)}
Perguntas frequentes:
${lista(d.perguntas, (p) => `- ${p.pergunta} ${p.resposta}`)}

Responda só com JSON, sem texto antes ou depois:
{"mensagem":"texto para o paciente","acao":{"tipo":"nenhuma"}}
Tipos de ação: buscar_horarios {"especialidade","profissional"?,"dia_semana"? (0 domingo a 6 sábado)}; ver_consultas {};
marcar {"horario_id","convenio","motivo","paciente" (nome completo)}; remarcar {"horario_atual_id","horario_novo_id"}; cancelar {"horario_id"};
lista_espera {"especialidade","paciente" (nome completo)}; passar_recepcao {"motivo","resumo"}.
Quando pedir buscar_horarios ou ver_consultas, deixe "mensagem" vazia: o resultado volta para você escrever a resposta.`;
  }

  // o nome que vai para a agenda tem de ter aparecido no resumo que o paciente confirmou
  function mensagemAnteriorTem(hist, nome) { const s = hist.filter((h) => h.de === 's').slice(-2).map((h) => U.normalizar(h.texto)).join(' '); return s.includes(U.normalizar(nome)); }

  function Conversa(agenda, contexto, chamar) {
    this.ag = agenda; this.d = agenda.dados; this.chamar = chamar;
    this.motor = new Motor(agenda, contexto); // segurança e saudação continuam no código
    this.ctx = this.motor.ctx;
    this.historico = []; this.ofertados = new Map(); this.pendente = null; this.barradas = 0;
  }
  const P = Conversa.prototype;

  P.prompt = function (extra) {
    const hist = this.historico.map((h) => (h.de === 'p' ? 'Paciente: ' : h.de === 'r' ? 'Resultado da ação: ' : 'Sofia: ') + h.texto).join('\n');
    return `${instrucoes(this.d, this.ag.agora)}\n\n${this.ctx.nomeCompleto ? `Nome completo que o paciente informou nesta conversa: ${this.ctx.nomeCompleto}.` : 'O paciente ainda não disse o nome nesta conversa.'} Telefone ${this.ctx.telefone}.\n\nConversa até agora:\n${hist}${extra ? '\n' + extra : ''}`;
  };
  const resumoSlot = (s) => ({ horario_id: s.id, quando: U.rotulo(s), profissional: s.profissional, especialidade: s.especialidade });

  /** Confere a mensagem antes de ela sair. Devolve o motivo do bloqueio ou null. */
  P.conferirMensagem = function (msg, marcouAgora) {
    const t = U.normalizar(msg);
    if (S.falaProibida(msg)) return 'fala_proibida';
    const precos = new Set(this.d.precos.filter((p) => p.valor != null).map((p) => String(p.valor)));
    for (const m of msg.matchAll(/R\$\s?(\d+)/g)) if (!precos.has(m[1])) return 'preco_inventado';
    const validos = new Set([...this.ofertados.values()].map((s) => U.rotulo(s)).concat(this.ag.consultasDe(this.ctx.telefone).map((s) => U.rotulo(s))));
    for (const m of msg.matchAll(/\b(dom|seg|ter|qua|qui|sex|sáb) (\d{2}\/\d{2}) às (\d{1,2}h(?:\d{2})?)/g)) {
      const r = `${m[1]} ${m[2]} às ${m[3]}`; if (![...validos].some((v) => v === r || v === r.replace(/h00$/, 'h'))) return 'horario_nao_oferecido';
    }
    if (/\b(esta marcad|ficou marcad|marquei|agendei|esta agendad|confirmei sua consulta|foi marcad)/.test(t) && !marcouAgora) return 'marcacao_falsa';
    return null;
  };

  /** Uma mensagem do paciente. Devolve { mensagens, eventos, pausado, barrada? }. */
  P.responder = async function (texto) {
    const t = U.normalizar(texto);
    const risco = S.classificar(texto, this.motor.tipo);
    const fluxoDoCodigo = this.motor.estado.fluxo && this.motor.estado.fluxo.nome === 'lembrete';
    if (risco || this.motor.estado.pausado || fluxoDoCodigo) { // o código responde, a IA nem vê
      const r = this.motor.responder(texto);
      this.historico.push({ de: 'p', texto }, { de: 's', texto: r.mensagens.join(' ') });
      return r;
    }
    const saudacao = this.motor.estado.saudou ? null : this.motor.saudacao(); this.motor.estado.saudou = true;
    this.historico.push({ de: 'p', texto });
    const eventos = []; let marcou = false, mensagem = '';
    for (let rodada = 0; rodada < 4; rodada++) {
      let resp;
      try { resp = await this.chamar(this.prompt()); } catch (e) { return this.falhar('ia_indisponivel', saudacao); }
      const acao = (resp && resp.acao) || { tipo: 'nenhuma' };
      if (!ACOES.includes(acao.tipo)) return this.falhar('acao_desconhecida', saudacao);
      if (acao.tipo === 'buscar_horarios') {
        const esp = this.ag.especialidades().includes(acao.especialidade) ? acao.especialidade : null;
        const prof = this.d.profissionais.find((p) => p.nome === acao.profissional);
        const r = this.ag.buscarHorarios({ especialidade: esp || (prof && prof.especialidade), profissional: prof && prof.nome, diaSemana: acao.dia_semana, limite: 3 });
        r.forEach((s) => this.ofertados.set(s.id, s));
        this.historico.push({ de: 'r', texto: JSON.stringify(r.map(resumoSlot)) }); continue;
      }
      if (acao.tipo === 'ver_consultas') {
        const r = this.ag.consultasDe(this.ctx.telefone); r.forEach((s) => this.ofertados.set(s.id, s));
        this.historico.push({ de: 'r', texto: JSON.stringify(r.map(resumoSlot)) }); continue;
      }
      mensagem = String((resp && resp.mensagem) || '').trim();
      if (['marcar', 'remarcar', 'cancelar'].includes(acao.tipo)) {
        const alvo = acao.tipo === 'remarcar' ? acao.horario_novo_id : acao.horario_id;
        const confirmou = Motor.SIM.test(t) || /\b(pode|confirmo|sim)\b/.test(t);
        if (!this.ofertados.has(alvo)) { this.barrar('acao_sem_horario_oferecido', eventos); return this.seguro(saudacao, eventos); }
        if (this.pendente !== alvo || !confirmou) { this.barrar('acao_sem_confirmacao', eventos); return this.seguro(saudacao, eventos); }
        const paciente = acao.tipo === 'marcar' ? Motor.nomeCompleto(acao.paciente) : null;
        if (acao.tipo === 'marcar' && (!paciente || !mensagemAnteriorTem(this.historico, paciente))) { this.barrar('acao_sem_nome_completo', eventos); return this.seguro(saudacao, eventos, 'Antes de marcar, qual o nome completo do paciente, com sobrenome?'); }
        let r;
        if (acao.tipo === 'marcar') r = this.ag.marcar({ slotId: alvo, paciente, telefone: this.ctx.telefone, convenio: acao.convenio || 'Particular', motivo: acao.motivo });
        if (acao.tipo === 'remarcar') r = this.ag.remarcar({ slotIdAtual: acao.horario_atual_id, slotIdNovo: alvo, telefone: this.ctx.telefone });
        if (acao.tipo === 'cancelar') r = this.ag.cancelar({ slotId: alvo, telefone: this.ctx.telefone });
        if (!r.ok) { this.barrar('agenda_recusou_' + r.erro, eventos); return this.seguro(saudacao, eventos, 'Não consegui concluir isso na agenda. Quer que eu mostre outros horários?'); }
        if (paciente) this.ctx.nomeCompleto = paciente;
        eventos.push(...this.ag.eventos.slice(acao.tipo === 'marcar' ? -1 : -2)); marcou = true; this.pendente = null;
      }
      if (acao.tipo === 'lista_espera') { const pe = Motor.nomeCompleto(acao.paciente); if (!pe) { this.barrar('espera_sem_nome_completo', eventos); return this.seguro(saudacao, eventos, 'Para pôr na lista de espera, qual o nome completo do paciente, com sobrenome?'); } this.ctx.nomeCompleto = this.ctx.nomeCompleto || pe; this.ag.entrarNaEspera({ paciente: pe, telefone: this.ctx.telefone, especialidade: acao.especialidade }); eventos.push(this.ag.eventos[this.ag.eventos.length - 1]); }
      if (acao.tipo === 'passar_recepcao') {
        const r = this.motor.passar(acao.motivo || 'ia', acao.resumo || `${this.ctx.nome}: "${texto.slice(0, 120)}"`, mensagem || 'Vou passar para a nossa recepção, que te responde por aqui.');
        this.historico.push({ de: 's', texto: r.mensagens[0] });
        return { mensagens: [saudacao, ...r.mensagens].filter(Boolean), eventos: eventos.concat(r.eventos), pausado: true };
      }
      break;
    }
    if (!mensagem) return this.falhar('mensagem_vazia', saudacao);
    mensagem = this.semNomeNaoDito(mensagem);
    const motivo = this.conferirMensagem(mensagem, marcou);
    if (motivo) { this.barrar(motivo, eventos); return this.seguro(saudacao, eventos); }
    // guarda o horário que a Sofia acabou de propor para confirmação
    const proposto = [...this.ofertados.values()].find((s) => mensagem.includes(U.rotulo(s)) && /\?\s*$/.test(mensagem) && /confirm|posso (marcar|trocar|cancelar)|tudo certo/i.test(mensagem));
    if (proposto) this.pendente = proposto.id;
    this.historico.push({ de: 's', texto: mensagem });
    return { mensagens: [saudacao, mensagem].filter(Boolean), eventos };
  };
  // O nome do perfil do WhatsApp nunca é dito ao paciente antes de ele mesmo dizer.
  P.semNomeNaoDito = function (msg) {
    const perfil = (this.ctx.nome || '').trim(); if (!perfil) return msg;
    const disse = this.historico.filter((h) => h.de === 'p').map((h) => U.normalizar(h.texto)).join(' ');
    const partes = perfil.split(/\s+/).filter((x) => x.length >= 2 && !disse.includes(U.normalizar(x)) && !(this.ctx.nomeCompleto || '').includes(x));
    let m = msg;
    for (const x of partes.sort((a, b) => b.length - a.length)) {
      const n = x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      m = m.replace(new RegExp(`([,]?\\s+)${n}(?=[!.?,])`, 'g'), '').replace(new RegExp(`(^|[.!?]\\s+)${n},\\s*(\\S)`, 'g'), (t, a, c) => a + c.toUpperCase());
    }
    return m;
  };
  P.barrar = function (motivo, eventos) { this.barradas++; eventos.push(this.ag.registrar('ia_barrada', `Resposta da IA barrada pela conferência: ${motivo}`, { motivo })); };
  P.seguro = function (saudacao, eventos, texto) {
    if (this.barradas >= 2) { const r = this.motor.passar('conferencia', 'A conferência barrou duas respostas da IA; conferir a conversa.', 'Vou pedir para a nossa recepção continuar com você por aqui, combinado?'); return { mensagens: [saudacao, ...r.mensagens].filter(Boolean), eventos: eventos.concat(r.eventos), pausado: true, barrada: true }; }
    const msg = texto || 'Deixa eu conferir uma coisa aqui. Pode me dizer de novo o que você precisa?';
    this.historico.push({ de: 's', texto: msg });
    return { mensagens: [saudacao, msg].filter(Boolean), eventos, barrada: true };
  };
  P.falhar = function (motivo, saudacao) { this.ag.registrar('ia_falhou', motivo); return { mensagens: [saudacao, 'Tive um problema aqui. Vou pedir para a recepção te responder.'].filter(Boolean), eventos: [], erro: motivo }; };

  // ---------- provedores ----------
  let sample = null;
  async function provedorPadrao() {
    try { if (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') { sample = await window.claude.use('sample'); if (sample) return (prompt) => sample.json(prompt, { modelTier: 'default', cache: false }); } } catch (e) { sample = null; }
    try { const r = await fetch('api/status'); if (r.ok && (await r.json()).ia) return async (prompt) => { const x = await fetch('api/conversar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) }); if (!x.ok) throw new Error('servidor'); return x.json(); }; } catch (e) { /* sem IA: motor de regras */ }
    return null;
  }
  return { instrucoes, Conversa, provedorPadrao, ACOES };
});
