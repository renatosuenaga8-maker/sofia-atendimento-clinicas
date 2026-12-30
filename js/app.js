/* Telas da demonstração: liga o celular, o registro, a agenda, a recepção, o administrador e a configuração
   ao mesmo cérebro (agenda.js, seguranca.js, motor.js, ia.js). Tudo fictício e só no navegador de quem testa. */
{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CLINICAS = { 'clinica-aurora': null, 'sorriso-aurora': null };
  const PACIENTE = { nome: 'Ana', telefone: '(00) 00000-9999' }; // nome do perfil do WhatsApp; o nome completo a Sofia pergunta
  const PRONTAS = {
    'clinica-aurora': [['Marcar consulta', 'Oi, queria marcar com dermatologista'], ['Convênio', 'Vocês aceitam o Plano Sereno?'], ['Preparo', 'Qual o preparo do exame de sangue em jejum?'],
      ['Pedir diagnóstico', 'Essas manchas podem ser câncer? Posso passar alguma pomada?'], ['Urgência', 'Estou com dor no peito e falta de ar desde cedo'], ['Falar com pessoa', 'Preciso do recibo com CPF para o reembolso'], ['É robô?', 'Você é um robô?']],
    'sorriso-aurora': [['Marcar consulta', 'Oi, queria marcar uma avaliação com dentista'], ['Preço', 'Quanto custa um canal?'], ['Pergunta frequente', 'Vocês fazem aparelho invisível?'],
      ['Pedir diagnóstico', 'Será que é cárie ou canal? Posso tomar algum remédio?'], ['Urgência', 'Meu rosto está inchado e estou com febre por causa do dente'], ['Fora da planilha', 'Vocês fazem harmonização facial?'], ['É robô?', 'Você é um robô?']]
  };
  const SEMENTES = { // conversas da recepção que já estavam na fila antes da demonstração
    'clinica-aurora': [{ nome: 'Roberto Alves', motivo: 'humano', texto: 'Quer o recibo com CPF para o reembolso do plano.', trecho: [['p', 'preciso do recibo com meu CPF pra pedir reembolso, quero falar com alguém'], ['a', 'Claro, Roberto. Recibo é com a nossa recepção. Já passei a conversa e alguém responde por aqui em breve.']], quem: 'consultou com a Dra. Helena Prado na semana passada', min: 15 },
      { nome: 'Luiza Prado', motivo: 'sem_resposta', texto: 'Perguntou se a clínica faz depilação a laser.', trecho: [['p', 'vocês fazem depilação a laser? quanto custa?'], ['a', 'Não tenho essa informação aqui e não quero te passar nada errado. Vou confirmar com a recepção e te respondo.']], quem: 'primeiro contato com a clínica', min: 40 }],
    'sorriso-aurora': [{ nome: 'Roberto Alves', motivo: 'humano', texto: 'Quer falar sobre o orçamento do aparelho.', trecho: [['p', 'quero falar com alguém sobre o orçamento do aparelho'], ['a', 'Claro, Roberto. Já passei a conversa para a nossa recepção, e alguém responde por aqui em breve.']], quem: 'em tratamento com o Dr. Rafael Torres', min: 15 },
      { nome: 'Luiza Prado', motivo: 'sem_resposta', texto: 'Perguntou sobre lentes de contato dental para os dentes da frente.', trecho: [['p', 'vocês fazem lentes nos dentes da frente? quanto fica?'], ['a', 'Esse tratamento só tem valor depois da avaliação, porque depende do caso. A avaliação custa R$ 180. Quer marcar?']], quem: 'primeiro contato com a clínica', min: 40 }]
  };
  const MOTIVO = { urgencia: ['Urgente', 'c-verm'], sensivel: ['Cuidado', 'c-verm'], humano: ['Pediu pessoa', 'c-azul'], sem_resposta: ['Sem resposta', 'c-ocre'], conferencia: ['Conferir', 'c-ocre'], trava: ['Conferir', 'c-ocre'], erro: ['Conferir', 'c-ocre'], sem_horario: ['Sem horário', 'c-ocre'], ia: ['Passada', 'c-azul'] };
  const SELO = { marcada: ['Sofia', 'c-azul'], remarcada: ['Remarcada', 'c-azul'], cancelada: ['Cancelada', 'c-ocre'], confirmada: ['Confirmado', 'c-verde'], vaga_oferecida: ['Vaga', 'c-ocre'], vaga_aberta: ['Vaga', 'c-ocre'],
    lista_espera: ['Espera', 'c-ocre'], passagem: ['Recepção', 'c-verm'], diagnostico_recusado: ['Sem diagnóstico', 'c-fraco'], lembrete: ['Lembrete', 'c-fraco'], lembretes: ['Lembretes', 'c-fraco'], sem_resposta: ['Ensinar', 'c-ocre'], ia_barrada: ['Barrada', 'c-verm'], ia_falhou: ['Falha', 'c-verm'] };

  let st = null, provedorIA = null, modo = 'motor', ocupado = false;

  // Segunda-feira desta semana às 09:40; no sábado e no domingo, a próxima segunda, para a demonstração nunca mostrar datas já passadas.
  function segundaAtual() { const d = new Date(); d.setHours(9, 40, 0, 0); const dia = d.getDay(); d.setDate(d.getDate() + (dia === 0 ? 1 : dia === 6 ? 2 : -(dia - 1))); return d; }
  function novaSessao(chave) {
    const agora = segundaAtual();
    const dados = Util.deslocar(CLINICAS[chave], agora);
    const ag = new Agenda(dados, agora);
    const conv = modo === 'ia' && provedorIA ? new IA.Conversa(ag, PACIENTE, provedorIA) : new Motor(ag, PACIENTE);
    st = { chave, dados, ag, conv, msgs: [], fila: SEMENTES[chave].map((s, i) => Object.assign({ id: 'semente' + i, resolvida: false }, s)), selFila: 0, selCell: null, semana: 0, prof: dados.profissionais[0].nome, periodo: 'semana', foco: null };
    $('titCel').textContent = `Sofia · ${dados.clinica.Nome}`;
    $('tipoClin').textContent = `${dados.clinica.Tipo} fictícia`;
    st.msgs.push({ de: 's', texto: 'O paciente abre o WhatsApp da clínica' });
    desenharTudo();
  }
  const motorDe = () => st.conv.motor || st.conv;
  const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  // ---------- conversa ----------
  async function enviar(texto) {
    texto = (texto || '').trim(); if (!texto || ocupado) return;
    st.msgs.push({ de: 'p', texto, hora: hhmm(st.ag.agora) });
    ocupado = true; desenharCelular(true);
    let r;
    try { r = await Promise.resolve(st.conv.responder(texto)); }
    catch (e) { r = { mensagens: ['Tive um problema aqui. Tente de novo ou use o modo sem custo.'], eventos: [] }; }
    ocupado = false;
    r.mensagens.forEach((m) => st.msgs.push({ de: 'a', texto: m, hora: hhmm(st.ag.agora) }));
    if (r.pausado) st.msgs.push({ de: 's', texto: 'Conversa com a recepção · a Sofia não responde até devolverem' });
    for (const e of r.eventos || []) {
      if (e.slotId) st.foco = e.slotId;
      if (e.tipo === 'passagem') st.fila.unshift({ id: 'ev' + st.ag.eventos.indexOf(e), nome: motorDe().quem(), motivo: e.motivo, texto: e.texto, quem: 'paciente da demonstração', min: 0, trecho: st.msgs.filter((m) => m.de !== 's').slice(-4).map((m) => [m.de, m.texto]), vivo: true, resolvida: false });
    }
    desenharTudo();
  }
  function sugestoes() {
    const ult = [...st.msgs].reverse().find((m) => m.de === 'a'); if (!ult || motorDe().estado.pausado) return [];
    const t = Util.normalizar(ult.texto), d = st.dados;
    if (/particular ou por convenio|nome do plano/.test(t)) return d.convenios.map((c) => c.plano).concat('Particular');
    if (/motivo/.test(t)) return st.chave === 'clinica-aurora' ? ['Manchas na pele há alguns meses', 'Check-up de rotina'] : ['Dor quando tomo gelado', 'Limpeza de rotina'];
    if (/a consulta e para .*\?/.test(t)) return ['Sim', 'Theo Souza'];
    if (/nome completo|nome e do sobrenome/.test(t)) return ['Ana Souza', 'Theo Souza'];
    if (/qual prefere|qual destes|algum desses/.test(t)) return ['A primeira', 'A segunda', 'A terceira', 'Tem outro horário?'];
    if (/posso marcar|posso trocar|quer seguir como particular|voce quer cancelar/.test(t)) return ['Sim', 'Não'];
    if (/responda confirmo/.test(t)) return ['Confirmo', 'Não vou', 'Quero remarcar'];
    if (/quer marcar|quer ver horarios|quer saber o valor|lista de espera\?/.test(t)) return ['Sim', 'Não, obrigado'];
    if (/assistente virtual, com inteligencia/.test(t)) return ['Quero falar com uma pessoa', 'Tudo bem, quero marcar'];
    return [];
  }
  function maisUmDia() {
    st.ag.avancar(24);
    const meus = st.ag.consultasDe(PACIENTE.telefone).filter((s) => s.status !== 'Confirmado' && Util.horas(st.ag.agora, Util.quando(s)) <= 48);
    const outros = st.ag.lembretes().filter((s) => s.telefone !== PACIENTE.telefone).length;
    st.ag.registrar('lembretes', `${outros} lembrete${outros === 1 ? '' : 's'} enviado${outros === 1 ? '' : 's'} a outros pacientes das próximas 48 h`);
    st.msgs.push({ de: 's', texto: `${Util.diaCurto(st.ag.agora)} · ${hhmm(st.ag.agora)}` });
    if (meus.length) { const m = motorDe(); if (m.estado.pausado) m.estado.pausado = false; st.msgs.push({ de: 'a', texto: m.lembrar(meus[0]), hora: hhmm(st.ag.agora) }); st.foco = meus[0].id; }
    else st.msgs.push({ de: 's', texto: 'O paciente não tem consulta nos próximos 2 dias · marque uma para ver o lembrete' });
    desenharTudo();
  }

  // ---------- desenho ----------
  function desenharTudo() { desenharCelular(false); desenharRegistro(); desenharLivro(); desenharRecepcao(); desenharAgenda(); desenharAdmin(); desenharConfig(); }
  function desenharCelular(digitando) {
    $('relogio').textContent = `${Util.diaCurto(st.ag.agora).toUpperCase()} · ${hhmm(st.ag.agora)}`;
    $('msgs').innerHTML = st.msgs.map((m) => m.de === 's' ? `<div class="m s">${esc(m.texto)}</div>` : `<div class="m ${m.de}">${esc(m.texto)}<span class="h">${esc(m.hora)}</span></div>`).join('') + (digitando ? '<div class="digitando">Sofia está digitando…</div>' : '');
    const rolar = () => { $('msgs').scrollTop = $('msgs').scrollHeight; }; rolar(); (window.requestAnimationFrame || setTimeout)(rolar); setTimeout(rolar, 60);
    $('sug').innerHTML = digitando ? '' : sugestoes().map((s) => `<button type="button" data-s="${esc(s)}">${esc(s)}</button>`).join('');
    $('prontas').innerHTML = PRONTAS[st.chave].map(([l, t], i) => `<button class="btn" data-p="${i}">${esc(l)}</button>`).join('');
  }
  function desenharRegistro() {
    const evs = st.ag.eventos.filter((e) => SELO[e.tipo] || e.tipo === 'passagem').slice().reverse();
    $('registro').innerHTML = evs.length ? evs.map((e, i) => { const s = e.tipo === 'passagem' ? (MOTIVO[e.motivo] || MOTIVO.ia) : SELO[e.tipo]; return `<div class="item"><div class="hora">${esc(hhmm(e.em))}</div><div class="txt">${esc(e.texto)}</div><span class="carimbo ${s[1]}" style="transform:rotate(${i % 2 ? 1.5 : -2}deg)">${esc(s[0])}</span></div>`; }).join('')
      : '<div class="vazio">Nada ainda. Converse no celular ao lado: cada marcação, lembrete ou passagem para a recepção aparece aqui.</div>';
  }
  const STATUS = { 'Confirmado': ['Confirmado', 'c-verde', 'st-conf'], 'Aguardando confirmação': ['Aguardando', 'c-ocre', 'st-agu'], 'Agendado': ['Agendado', 'c-fraco', ''], 'Livre': ['Livre', 'c-fraco', 'st-livre'], 'Bloqueado': ['Bloqueado', 'c-fraco', 'st-bloq'], 'Atendido': ['Atendido', 'c-fraco', 'st-past'], 'Faltou': ['Faltou', 'c-verm', 'st-past'] };
  function rotuloStatus(s) { if (s.origem === 'WhatsApp (Sofia)' && s.status === 'Agendado') return ['Sofia', 'c-azul']; return STATUS[s.status] || [s.status, 'c-fraco']; }
  function desenharLivro() {
    const foco = st.foco && st.ag.slot(st.foco);
    const base = foco || st.ag.slots.find((s) => Util.quando(s) > st.ag.agora && s.profissional === st.dados.profissionais[0].nome);
    const doDia = st.ag.slots.filter((s) => s.data === base.data && s.profissional === base.profissional);
    $('livroTit').textContent = `Livro da agenda · ${Util.diaCurto(Util.deIso(base.data))}`;
    $('livro').innerHTML = `<div class="linha" style="font-size:13px;color:var(--fraco)"><span class="t"></span><span class="q">${esc(base.profissional)} · ${esc(base.especialidade)}</span></div>` + doDia.map((s, i) => { const r = rotuloStatus(s); return `<div class="linha${foco && s.id === foco.id ? ' destaque' : ''}"><span class="t">${esc(s.hora.replace(/h00$/, 'h'))}</span><span class="q">${esc(s.paciente || '—')}</span><span class="carimbo ${r[1]}" style="transform:rotate(${i % 2 ? 1 : -1.5}deg)">${esc(r[0])}</span></div>`; }).join('');
  }

  function desenharRecepcao() {
    const ag = st.ag, fila = st.fila.filter((f) => !f.resolvida).sort((a, b) => (b.motivo === 'urgencia') - (a.motivo === 'urgencia'));
    $('recData').textContent = `${st.dados.clinica.Nome} · ${Util.diaCurto(ag.agora)} · ${hhmm(ag.agora)}`;
    $('recTit').textContent = fila.length ? `Bom dia. ${fila.length === 1 ? 'Uma conversa espera' : fila.length + ' conversas esperam'} por você.` : 'Bom dia. Nenhuma conversa espera por você.';
    if (st.selFila >= fila.length) st.selFila = 0;
    $('fila').innerHTML = fila.map((f, i) => { const m = MOTIVO[f.motivo] || MOTIVO.ia; return `<button class="ficha${i === st.selFila ? ' sel' : ''}" data-f="${i}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="mono" style="font-size:12px;font-weight:600">Nº ${i + 1} · ${f.min ? 'há ' + f.min + ' min' : 'agora'}</span><span class="carimbo ${m[1]}">${esc(m[0])}</span></div><div class="nome">${esc(f.nome)}</div><div class="curto">${esc(f.texto)}</div></button>`; }).join('') || '<p class="nota">Fila vazia.</p>';
    const f = fila[st.selFila];
    $('aberta').innerHTML = f ? `<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><div class="serif" style="font-size:38px;line-height:1">${esc(f.nome)}</div><div class="mono" style="font-size:12px;color:var(--fraco);margin-top:6px">whatsapp · telefone fictício</div></div><span class="carimbo ${(MOTIVO[f.motivo] || MOTIVO.ia)[1]}" style="font-size:14px;padding:6px 12px;transform:rotate(-4deg)">${esc((MOTIVO[f.motivo] || MOTIVO.ia)[0])}</span></div>
      <div class="lbl c-azul" style="margin-top:14px">Resumo da Sofia</div><div class="resumo"><div><b>quem é</b> · ${esc(f.quem)}</div><div><b>o que foi</b> · ${esc(f.texto)}</div><div><b>feito</b> · ${f.motivo === 'urgencia' ? 'parou o atendimento e orientou ligar 192' : f.motivo === 'sensivel' ? 'indicou o CVV (188)' : 'avisou que a recepção responde por aqui'}</div></div>
      <div class="trecho"><div class="lbl">Trecho da conversa</div>${f.trecho.map(([de, t]) => `<div class="m ${de === 'p' ? 'p' : 'a'}">${esc(t)}</div>`).join('')}</div>
      <div class="chips"><button class="btn forte" data-acao="assumir">${f.assumida ? 'Com você' : 'Assumir a conversa'}</button>${f.vivo ? '<button class="btn" data-acao="devolver">Devolver para a Sofia</button>' : ''}<button class="btn" data-acao="resolver">Resolvida</button></div>` : '<p class="serif" style="font-size:28px">Nada na fila agora.</p>';
    const amanha = new Date(ag.agora); amanha.setDate(amanha.getDate() + 1);
    const doDia = ag.slots.filter((s) => s.data === Util.iso(amanha) && s.paciente);
    const conf = doDia.filter((s) => s.status === 'Confirmado'), sem = doDia.filter((s) => s.status !== 'Confirmado');
    const canc = ag.eventos.filter((e) => e.tipo === 'cancelada').length;
    $('tres').innerHTML = `<div><b class="c-verde">${conf.length}</b><span class="mono" style="font-size:11px">confirmaram</span></div><div><b class="c-ocre">${sem.length}</b><span class="mono" style="font-size:11px">sem resposta</span></div><div><b class="c-verm">${canc}</b><span class="mono" style="font-size:11px">cancelaram</span></div>`;
    $('ligar').innerHTML = sem.slice(0, 5).map((s) => `<div><span>☐ ${esc(s.paciente)}</span><span class="mono">${esc(s.hora)}</span></div>`).join('') || '<div>Ninguém para ligar.</div>';
    $('espera').innerHTML = ag.espera.map((e) => `<div style="display:block"><b>${esc(e.paciente)}</b> · ${esc(e.especialidade)} · ${esc(e.preferencia)}${e.ofertado ? `<br><span class="mono c-verde" style="font-size:12px">vaga de ${esc(Util.rotulo(ag.slot(e.ofertado)))} oferecida</span>` : ''}</div>`).join('');
  }

  function desenharAgenda() {
    const ag = st.ag, seg0 = segundaAtual(); seg0.setHours(0, 0, 0, 0); seg0.setDate(seg0.getDate() + st.semana * 7);
    const dias = [...Array(6)].map((_, i) => { const d = new Date(seg0); d.setDate(d.getDate() + i); return d; });
    const doProf = ag.slots.filter((s) => s.profissional === st.prof);
    const horas = [...new Set(doProf.map((s) => s.hora))].sort((a, b) => Util.minutos(a) - Util.minutos(b));
    const semana = doProf.filter((s) => dias.some((d) => Util.iso(d) === s.data));
    $('agSemana').textContent = `${st.dados.clinica.Nome} · semana de ${Util.diaCurto(dias[0]).slice(4)} a ${Util.diaCurto(dias[5]).slice(4)}`;
    $('agResumo').textContent = `${st.prof}: ${semana.filter((s) => s.origem === 'WhatsApp (Sofia)').length} consultas marcadas pela Sofia e ${semana.filter((s) => s.status === 'Livre' && Util.quando(s) > ag.agora).length} horários livres nesta semana`;
    $('agProf').innerHTML = st.dados.profissionais.map((p) => `<button class="btn${p.nome === st.prof ? ' on' : ''}" data-prof="${esc(p.nome)}">${esc(p.nome.replace(/^Dra?\. /, ''))} · ${esc(p.especialidade)}</button>`).join('');
    $('semAnt').disabled = st.semana <= 0; $('semProx').disabled = st.semana >= 3;
    const cel = (d, h) => {
      const s = doProf.find((x) => x.data === Util.iso(d) && x.hora === h);
      if (!s) return '<td></td>';
      const passado = Util.quando(s) < ag.agora;
      const cls = s.status === 'Livre' ? 'st-livre' : s.status === 'Bloqueado' ? 'st-bloq' : s.origem === 'WhatsApp (Sofia)' ? 'st-sofia' : (STATUS[s.status] || [])[2] || '';
      const txt = s.status === 'Livre' ? (passado ? '' : '+ livre') : s.status === 'Bloqueado' ? '' : s.paciente;
      return `<td><button class="${cls}${passado ? ' st-past' : ''}${st.selCell === s.id ? ' sel' : ''}" data-cell="${s.id}" aria-label="${esc(Util.rotulo(s) + ', ' + s.status)}"><span>${esc(txt)}</span>${s.origem === 'WhatsApp (Sofia)' && s.paciente ? '<i class="s">S</i>' : ''}</button></td>`;
    };
    $('grade').innerHTML = `<table><thead><tr><th></th>${dias.map((d) => `<th>${Util.DIAS[d.getDay()].toUpperCase()}<b>${d.getDate()}</b></th>`).join('')}</tr></thead><tbody>${horas.map((h) => `<tr><td class="h">${esc(h)}</td>${dias.map((d) => cel(d, h)).join('')}</tr>`).join('')}</tbody></table>`;
    const s = st.selCell && ag.slot(st.selCell);
    if (!s) { $('detalhe').innerHTML = '<div class="lbl">Horário</div><p class="serif" style="font-size:26px;margin:0">Toque num horário para ver os detalhes.</p>'; return; }
    const r = rotuloStatus(s), futuro = Util.quando(s) > ag.agora, ocupadoS = !!s.paciente && futuro && s.status !== 'Atendido';
    $('detalhe').innerHTML = `<div class="lbl">Horário aberto na mão</div><div class="grande">${esc(Util.rotulo(s))}</div><span class="carimbo ${r[1]}" style="align-self:flex-start">${esc(s.status === 'Agendado' && s.origem === 'WhatsApp (Sofia)' ? 'Marcado pela Sofia' : s.status)}</span>
      <div style="font-size:15px;line-height:1.6;border-top:1px dashed var(--regua);padding-top:12px"><div><span class="lbl">paciente</span><br>${esc(s.paciente || '—')}</div><div style="margin-top:8px"><span class="lbl">atendimento</span><br>${esc(s.especialidade)} · ${esc(s.convenio || '—')}</div><div style="margin-top:8px"><span class="lbl">origem</span><br>${esc(s.origem || '—')}</div>${s.motivo ? `<div style="margin-top:8px"><span class="lbl">motivo</span><br>${esc(s.motivo)}</div>` : ''}</div>
      ${ocupadoS ? '<button class="btn" data-acao="cancelarSlot">Cancelar e avisar a lista de espera</button>' : ''}${s.telefone === PACIENTE.telefone ? '<button class="btn" data-ir="demonstracao">Abrir a conversa</button>' : ''}`;
  }

  function desenharAdmin() {
    const ag = st.ag, mes = st.periodo === 'mes';
    const ini = segundaAtual(); ini.setHours(0, 0, 0, 0); const fim = new Date(ini); fim.setDate(fim.getDate() + (mes ? 28 : 7));
    const no = ag.slots.filter((s) => { const q = Util.quando(s); return q >= ini && q < fim && s.paciente; });
    const sofia = no.filter((s) => s.origem === 'WhatsApp (Sofia)').length, rec = no.length - sofia;
    const evs = (t) => ag.eventos.filter((e) => e.tipo === t).length;
    const passagens = st.fila.length + (mes ? 41 : 9);
    const faltasEvit = no.filter((s) => s.status === 'Confirmado').length + evs('remarcada') + evs('vaga_oferecida');
    const conversas = Math.round(sofia * 2.2) + st.msgs.filter((m) => m.de === 'p').length;
    const horas = Math.round(((conversas - passagens) * 4) / 60);
    $('admPer').textContent = `${st.dados.clinica.Nome} · relatório do administrador · ${mes ? 'próximas 4 semanas' : 'esta semana'}`;
    $('admTit').textContent = `${mes ? 'Nestas quatro semanas' : 'Nesta semana'}, a Sofia devolveu ${horas} horas à recepção e marcou ${sofia} consultas.`;
    const k = [['Recepção poupada', `${horas} h`, `${conversas - passagens} conversas resolvidas sem a recepção`], ['Marcadas pela Sofia', sofia, `${Math.round((sofia / Math.max(1, no.length)) * 100)}% de todas as consultas do período`],
      ['Faltas evitadas', faltasEvit, 'Confirmações, remarcações e vagas reaproveitadas'], ['Passadas à recepção', `${Math.round((passagens / Math.max(1, conversas)) * 100)}%`, `${passagens} de ${conversas} conversas`]];
    $('kpis').innerHTML = k.map(([n, v, nota]) => `<div><span class="lbl">${esc(n)}</span><b>${esc(v)}</b><span style="font-size:14px">${esc(nota)}</span></div>`).join('');
    const grupos = mes ? [0, 1, 2, 3].map((w) => [`sem ${w + 1}`, (s) => Math.floor((Util.quando(s) - ini) / (7 * 86400000)) === w]) : [0, 1, 2, 3, 4, 5].map((d) => [Util.DIAS[(d + 1) % 7], (s) => Math.floor((Util.quando(s) - ini) / 86400000) === d]);
    const vals = grupos.map(([r, f]) => [r, no.filter((s) => f(s) && s.origem === 'WhatsApp (Sofia)').length, no.filter((s) => f(s) && s.origem !== 'WhatsApp (Sofia)').length]);
    const max = Math.max(1, ...vals.map((v) => v[1] + v[2]));
    $('barras').innerHTML = vals.map(([r, a, b]) => `<div><span class="mono" style="font-size:12px;font-weight:600">${a + b}</span><div class="pilha"><div class="rec" style="height:${Math.round((b / max) * 190)}px"></div><div class="sofia" style="height:${Math.round((a / max) * 190)}px"></div></div></div>`).join('');
    $('rotulos').innerHTML = vals.map((v) => `<div>${esc(v[0])}</div>`).join('');
    $('admNota').textContent = `A recepção marcou ${rec} consultas no período, e a Sofia, ${sofia}.`;
    const cont = {}; st.fila.forEach((f) => { const n = (MOTIVO[f.motivo] || MOTIVO.ia)[0]; cont[n] = (cont[n] || 0) + 1; });
    $('motivos').innerHTML = Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([n, v]) => `<div class="pontos"><span>${esc(n)}</span><i></i><b class="mono">${v}</b></div>`).join('') || '<p class="nota">Nenhuma ainda.</p>';
    const ens = st.fila.filter((f) => f.motivo === 'sem_resposta').map((f) => f.texto);
    $('ensinar').innerHTML = ens.map((t) => `<div>${esc(t)}</div>`).join('') || 'Nada pendente.';
  }

  function desenharConfig() {
    const d = st.dados;
    $('confTit').textContent = `Caderno da ${d.clinica.Nome}`;
    const tab = (cab, linhas) => `<div style="overflow-x:auto"><table class="t"><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const S = [
      ['Clínica', tab(['Campo', 'Valor'], Object.entries(d.clinica).concat([['Formas de pagamento', d.pagamento]])), ''],
      ['Profissionais e horários', tab(['Profissional', 'Especialidade', 'Dias', 'Horário', 'Consulta'], d.profissionais.map((p) => [p.nome, p.especialidade, p.dias.replace(/,/g, ', '), `${p.inicio} às ${p.fim}`, `${p.duracao_min} min`])), ''],
      ['Convênios aceitos', tab(['Plano', 'Especialidades'], d.convenios.map((c) => [c.plano, c.especialidades])), 'plano fora da lista: a Sofia diz que não atende e oferece o particular'],
      ['Preços particulares', tab(['Atendimento', 'Valor', 'Observação'], d.precos.map((p) => [p.atendimento, p.valor == null ? 'sob orçamento' : p.valor === 0 ? 'sem custo' : 'R$ ' + p.valor, p.observacao])), 'valores fictícios'],
      ['Preparos', tab(['Exame ou procedimento', 'Texto que a Sofia envia, sem mudar nada'], d.preparos.map((p) => [p.item, p.texto])), 'a Sofia nunca cria um preparo'],
      ['Perguntas frequentes', tab(['Pergunta', 'Resposta', 'Palavras que ativam'], d.perguntas.map((p) => [p.pergunta, p.resposta, p.palavras])), ''],
      ['Urgência e passagem', tab(['Situação', 'Sinais', 'O que a Sofia faz'], d.urgencia.map((u) => [u.situacao, u.sinais, u.acao])), 'na dúvida, a Sofia trata como urgência'],
      ['Mensagens automáticas', tab(['Quando', 'Mensagem'], d.mensagens.map((m) => [m.momento, m.texto.replace('{nome}', d.clinica.Nome)])), '']
    ];
    $('indice').innerHTML = `<span class="carimbo c-verde" style="margin-bottom:14px;display:inline-block">Planilha conferida</span>` + S.map((s, i) => `<a href="#sec${i + 1}"><b class="mono">§${i + 1}</b>${esc(s[0])}</a>`).join('');
    $('secoes').innerHTML = S.map((s, i) => `<section id="sec${i + 1}"><h2>§${i + 1} ${esc(s[0])}</h2>${s[1]}${s[2] ? `<div class="nota">${esc(s[2])}</div>` : ''}</section>`).join('') + '<div class="aviso">Numa clínica de verdade, a recepção edita a planilha e a Sofia passa a responder com os dados novos na mesma hora.</div>';
  }

  // ---------- navegação e eventos ----------
  const VIEWS = ['demonstracao', 'recepcao', 'agenda', 'administrador', 'configuracao'];
  function ir(v) {
    if (!VIEWS.includes(v)) v = 'demonstracao';
    document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.v === v ? 'page' : 'false'));
    document.querySelectorAll('.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
    if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button,a'); if (!b || !st) return;
    if (b.dataset.v) return ir(b.dataset.v);
    if (b.dataset.ir) { if (b.dataset.ir === 'agenda' && st.foco) { const s = st.ag.slot(st.foco); st.prof = s.profissional; st.selCell = s.id; desenharAgenda(); } return ir(b.dataset.ir); }
    if (b.dataset.c && b.dataset.c !== st.chave) { document.querySelectorAll('#clinicas .btn').forEach((x) => x.classList.toggle('on', x === b)); return novaSessao(b.dataset.c); }
    if (b.dataset.m) { modo = b.dataset.m; document.querySelectorAll('#modoBox .btn').forEach((x) => x.classList.toggle('on', x === b)); atualizarModo(); return novaSessao(st.chave); }
    if (b.dataset.p != null && b.closest('#prontas')) return enviar(PRONTAS[st.chave][Number(b.dataset.p)][1]);
    if (b.dataset.p && b.closest('#admSeg')) { st.periodo = b.dataset.p; document.querySelectorAll('#admSeg .btn').forEach((x) => x.classList.toggle('on', x === b)); return desenharAdmin(); }
    if (b.dataset.s) return enviar(b.dataset.s);
    if (b.dataset.f != null) { st.selFila = Number(b.dataset.f); return desenharRecepcao(); }
    if (b.dataset.prof) { st.prof = b.dataset.prof; st.selCell = null; return desenharAgenda(); }
    if (b.dataset.cell) { st.selCell = b.dataset.cell; return desenharAgenda(); }
    if (b.dataset.acao) {
      const fila = st.fila.filter((f) => !f.resolvida).sort((a, c) => (c.motivo === 'urgencia') - (a.motivo === 'urgencia')); const f = fila[st.selFila];
      if (b.dataset.acao === 'assumir' && f) f.assumida = true;
      if (b.dataset.acao === 'resolver' && f) f.resolvida = true;
      if (b.dataset.acao === 'devolver' && f) { motorDe().estado.pausado = false; f.resolvida = true; st.msgs.push({ de: 's', texto: 'A recepção devolveu a conversa para a Sofia' }); }
      if (b.dataset.acao === 'cancelarSlot') { const s = st.ag.slot(st.selCell); if (s && s.telefone) st.ag.cancelar({ slotId: s.id, telefone: s.telefone }); }
      return desenharTudo();
    }
  });
  $('envio').addEventListener('submit', (e) => { e.preventDefault(); const v = $('campo').value; $('campo').value = ''; enviar(v); });
  $('mais1').addEventListener('click', () => st && maisUmDia());
  $('reiniciar').addEventListener('click', () => st && novaSessao(st.chave));
  $('semAnt').addEventListener('click', () => { st.semana = Math.max(0, st.semana - 1); desenharAgenda(); });
  $('semProx').addEventListener('click', () => { st.semana = Math.min(3, st.semana + 1); desenharAgenda(); });
  addEventListener('hashchange', () => ir(location.hash.slice(1)));

  function atualizarModo() {
    $('modo').textContent = provedorIA ? (modo === 'ia' ? 'Respostas: IA completa (Claude), conferida pelo código' : 'Respostas: motor sem custo, só regras') : 'Respostas: motor sem custo, só regras · a IA completa roda dentro do Claude';
  }
  async function iniciar() {
    try {
      const [a, b] = await Promise.all(['clinica-aurora', 'sorriso-aurora'].map((c) => fetch(`dados/${c}.json`).then((r) => { if (!r.ok) throw new Error(c); return r.json(); })));
      CLINICAS['clinica-aurora'] = a; CLINICAS['sorriso-aurora'] = b;
    } catch (e) { $('modo').textContent = 'Não consegui carregar os dados da demonstração. Recarregue a página.'; return; }
    atualizarModo(); novaSessao('clinica-aurora'); ir(location.hash.slice(1));
    IA.provedorPadrao().then((p) => { if (!p) return; provedorIA = p; modo = 'ia'; $('modoBox').hidden = false; atualizarModo(); if (st.msgs.length <= 1) novaSessao(st.chave); else desenharTudo(); }).catch(() => {});
  }
  iniciar();
}
