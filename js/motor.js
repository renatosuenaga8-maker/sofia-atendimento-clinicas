/* Motor de conversa sem custo: entende os pedidos mais comuns por regras e conduz cada fluxo passo a passo.
   É o que roda na demonstração aberta, sem chave de API. A camada de IA (ia.js) usa as mesmas ferramentas e regras.
   responder(texto) devolve { mensagens, eventos, pausado } e guarda o estado da conversa. */
(function (root, f) {
  if (typeof module === 'object' && module.exports) module.exports = f(require('./util.js'), require('./seguranca.js'));
  else root.Motor = f(root.Util, root.Seguranca);
})(typeof self !== 'undefined' ? self : this, function (U, S) {
  'use strict';
  const SIM = /^(sim|s|pode|pode sim|pode marcar|pode trocar|pode cancelar|isso|isso mesmo|confirmo|confirmado|claro|ok|okay|beleza|fechado|perfeito|quero|bora|certo|correto|ta bom|esta bom|exato|marca|marcar|por favor|sim por favor|sim pode|uhum|aham)\b/;
  const NAO = /^(nao|n|nenhum|nenhuma|negativo|nao quero|nao obrigad|melhor nao|deixa|outro|outra|outros|outras)\b/;
  const SINONIMOS = {
    med: [[/dermato|pele|mancha|espinha|acne|cabelo|unha|pinta|verruga|coceira|alergia de pele/, 'Dermatologia'],
          [/pediatr|crianca|filho|filha|bebe|nenem/, 'Pediatria'],
          [/clinic[oa] geral|clinico|check ?up|exame de rotina|gripe|resfriado|pressao|diabete|dor de cabeca|febre|cansaco|medico de familia|consulta geral/, 'Clínica geral']],
    odonto: [[/ortodont|aparelho|alinhador|invisalign|dente torto/, 'Ortodontia'],
             [/endodont|canal/, 'Endodontia'],
             [/dentista|avaliacao|limpeza|carie|dor de dente|dor no dente|sensibilidade|gelado|restaura|clareamento|extracao|tirar (o|um) dente|clinico geral|clinica geral|consulta/, 'Clínico geral']]
  };

  function Motor(agenda, contexto) {
    this.ag = agenda; this.d = agenda.dados;
    this.tipo = /odonto/i.test(this.d.clinica.Tipo) ? 'odonto' : 'med';
    this.ctx = Object.assign({ nome: 'Ana', telefone: '(00) 00000-9999', nomeCompleto: null }, contexto || {}); // nome: o do perfil do WhatsApp; nomeCompleto: o que o paciente informou
    this.estado = { fluxo: null, pausado: false, saudou: false };
  }
  const P = Motor.prototype;
  const primeiro = (n) => (n || '').split(' ')[0];
  // Nome completo informado pelo paciente: nome e sobrenome, só letras, sem números. Devolve o nome arrumado ou null.
  const LIGA = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'di', 'du', 'van', 'von']);
  const PARENTE = new Set(['meu', 'minha', 'filho', 'filha', 'ele', 'ela', 'dele', 'dela', 'pra', 'para', 'pro', 'mae', 'mãe', 'pai', 'marido', 'esposa', 'mulher', 'avo', 'avó', 'avô', 'neto', 'neta', 'consulta', 'paciente', 'nome', 'quero', 'marcar', 'sim', 'nao', 'não', 'pode', 'esta', 'está', 'errado', 'errada', 'certo', 'certa', 'correto', 'correta', 'outra', 'outro', 'pessoa', 'horario', 'horário']);
  function nomeCompleto(original) {
    const txt = String(original || '');
    if (/[,;]/.test(txt)) { // "é pra minha filha, Laura Mendes" · "Laura Mendes, minha filha"
      for (const parte of txt.split(/[,;]/).reverse()) { const n = nomeSimples(parte); if (n) return n; }
      return null;
    }
    return nomeSimples(txt);
  }
  function nomeSimples(original) {
    let n = String(original || '').trim().replace(/[.!]+$/, '');
    n = n.replace(/^((o|a) )?((meu|seu) nome( completo)? (e|é)|nome (dele|dela|do paciente|da paciente|do meu filho|da minha filha)( completo)?( (e|é)|:)|nome( completo)?:?|e|é|sou( o| a)?|me chamo|chamo|ela se chama|ele se chama|se chama|para|pra)\s+/i, '').trim();
    n = n.replace(/\s+/g, ' ');
    if (!n || n.length > 70 || /\d|@/.test(n)) return null;
    if (!/^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$/.test(n)) return null;
    const partes = n.split(' ');
    const fortes = partes.filter((x) => !LIGA.has(x.toLowerCase()));
    if (fortes.some((x) => PARENTE.has(x.toLowerCase()))) return null;
    if (fortes.length < 2 || partes.length > 7 || fortes.some((x) => x.replace(/['-]/g, '').length < 2)) return null;
    if (/^(sim|nao|não|ok|oi|ola|olá|bom dia|boa tarde|boa noite|obrigad[oa])\b/i.test(n)) return null;
    return partes.map((x, i) => (i > 0 && LIGA.has(x.toLowerCase())) ? x.toLowerCase() : x.toLowerCase().replace(/(^|['-])(\S)/g, (m, a, b) => a + b.toUpperCase())).join(' ');
  }
  Motor.nomeCompleto = nomeCompleto;

  // quem: para a recepção (resumo e fila). Nunca vai para a mensagem do paciente; o nome do perfil fica marcado como tal.
  P.quem = function () { return this.ctx.nomeCompleto || (this.ctx.nome ? `${this.ctx.nome} (perfil do WhatsApp)` : 'Paciente sem nome'); };
  P.saudacao = function () { return `Olá! Sou a ${this.d.clinica.Assistente}, assistente virtual da ${this.d.clinica.Nome}. Posso marcar, remarcar ou tirar dúvidas. Uso seus dados só para o seu atendimento. Em emergência, ligue 192.`; };
  P.especialidadeDe = function (t) { for (const [r, esp] of SINONIMOS[this.tipo]) if (r.test(t)) return esp; return null; };
  // Profissional citado: primeiro nome em qualquer lugar; sobrenome só depois de "dr/dra/doutor(a)" ou "com o/a";
  // com título, aceita um erro de digitação (elena, livea).
  const TITULO = /\b(dr|dra|doutor|doutora|medico|medica|dentista)\.?\s+([a-z]{3,})/;
  function distancia(a, b) { const m = a.length, n = b.length; if (Math.abs(m - n) > 1) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
  P.partesProf = function (p) { return U.normalizar(p.nome.replace(/^(dra?\.?)\s*/i, '')).split(' ').filter((x) => x.length >= 3); };
  P.profissionalNoTexto = function (t) {
    const palavras = t.split(/[^a-z]+/);
    const tit = TITULO.exec(t); const aposCom = /\bcom (o|a)\s+([a-z]{3,})/.exec(t);
    for (const p of this.d.profissionais) {
      const [prim, ...resto] = this.partesProf(p);
      if (palavras.includes(prim)) return p;
      for (const alvo of [tit && tit[2], aposCom && aposCom[2]].filter(Boolean)) if (resto.includes(alvo)) return p;
      if (tit && tit[2].length >= 4 && [prim, ...resto].some((x) => x.length >= 4 && distancia(tit[2], x) <= 1)) return p;
    }
    return null;
  };
  // Nome de médico que a clínica não tem: "dr paulo". Devolve o nome escrito ou null.
  P.profissionalDesconhecido = function (t) {
    const tit = TITULO.exec(t); if (!tit || this.profissionalNoTexto(t)) return null;
    if (/^(dermat|pediat|clinic|ortod|endod|geral|cardio|gineco)/.test(tit[2]) || ['que', 'pra', 'para', 'com', 'dos', 'das'].includes(tit[2])) return null;
    return tit[2].charAt(0).toUpperCase() + tit[2].slice(1);
  };
  P.listaProfissionais = function () { const l = this.d.profissionais.map((p) => `${p.nome} (${p.especialidade})`); return l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; };
  const DIAS_NOME = { dom: 'domingos', seg: 'segundas', ter: 'terças', qua: 'quartas', qui: 'quintas', sex: 'sextas', 'sáb': 'sábados', sab: 'sábados' };
  const hora = (h) => String(h).replace(/^0(\d)/, '$1').replace(/:00$/, 'h').replace(/:(\d\d)$/, 'h$1');
  P.diasDe = function (p) { const l = p.dias.split(',').map((x) => DIAS_NOME[x.trim()] || x.trim()); return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0]; };
  // Especialidades comuns que a clínica não tem, para dizer isso em vez de perguntar de novo
  const FORA = { med: [[/cardiolog/, 'Cardiologia'], [/ginecolog/, 'Ginecologia'], [/ortoped/, 'Ortopedia'], [/oftalmolog|oculista/, 'Oftalmologia'], [/neurolog/, 'Neurologia'], [/psiquiatr/, 'Psiquiatria'], [/psicolog/, 'Psicologia'], [/endocrin/, 'Endocrinologia'], [/urolog/, 'Urologia'], [/otorrino/, 'Otorrinolaringologia'], [/gastro/, 'Gastroenterologia'], [/nutri/, 'Nutrição']],
                odonto: [[/implante/, 'Implante'], [/odontopediat|dentista infantil/, 'Odontopediatria'], [/periodont|gengiva/, 'Periodontia'], [/bucomaxilo|siso/, 'Cirurgia bucomaxilofacial']] };
  P.especialidadeFora = function (t) { for (const [r, n] of FORA[this.tipo]) if (r.test(t)) return n; return null; };
  P.planoNoTexto = function (t) {
    const conhecido = this.d.convenios.find((c) => t.includes(U.normalizar(c.plano)) || t.includes(U.normalizar(c.plano).replace(/^plano /, '')));
    if (conhecido) return { plano: conhecido.plano, aceito: true };
    if (/\bpartic\w*|\bsem (plano|convenio)\b|\bpagar\b/.test(t)) return { plano: 'Particular', aceito: true };
    const m = /\b(plano|convenio)\s+([a-z0-9]+(?:\s+(?!e\b|o\b|a\b|de\b)[a-z0-9]+)?)/.exec(t) || /\b(unimed|amil|golden cross|sulamerica|hapvida|notredame|porto saude|odontoprev)\b/.exec(t);
    const cap = (x) => x.replace(/\b\w/g, (c) => c.toUpperCase());
    if (m) return { plano: m[2] ? 'Plano ' + cap(m[2]) : cap(m[1]), aceito: false };
    return null;
  };
  /** Escolha de horário: "a primeira", "2", "quarta", "10h30", "quarta 10h30". */
  P.escolha = function (t, opcoes) {
    const ord = [/\b(1|primeir[oa]|um)\b/, /\b(2|segund[oa]|dois)\b/, /\b(3|terceir[oa]|tres|ultim[oa])\b/];
    const hora = /\b(\d{1,2})(?:h|:)?(\d{2})?\s*(?:h|hs|horas)?\b/.exec(t.replace(/\b\d{1,2}\/\d{1,2}\b/g, ''));
    const diaNum = Object.entries(U.DIAS_TEXTO).find(([k]) => new RegExp('\\b' + k + '\\b').test(t));
    let c = opcoes.filter((s) => {
      const d = U.deIso(s.data);
      if (diaNum && d.getDay() !== diaNum[1]) return false;
      if (hora && /\d/.test(hora[0]) && Number(hora[1]) <= 23) { const m = U.minutos(s.hora); if (Math.floor(m / 60) !== Number(hora[1])) return false; if (hora[2] && m % 60 !== Number(hora[2])) return false; }
      return diaNum || (hora && Number(hora[1]) >= 6);
    });
    if (c.length === 1) return c[0];
    const ordinalExplicito = /\b(a|o) (primeir|segund|terceir|ultim)|\bopcao\b|^\d$/.test(t);
    if (diaNum && !ordinalExplicito) return null; // "segunda" sozinho é o dia da semana, não a segunda opção
    for (let i = 0; i < ord.length && i < opcoes.length; i++) if (ord[i].test(t) && !(hora && Number(hora[1]) > 3)) return opcoes[i];
    return null;
  };
  const listar = (op) => op.map((s) => U.rotulo(s)).join(', ').replace(/, ([^,]*)$/, ' ou $1');

  P.passar = function (motivo, resumo, mensagem) {
    this.estado.pausado = true; this.estado.fluxo = null;
    const ev = this.ag.registrar('passagem', resumo, { motivo, paciente: this.quem(), telefone: this.ctx.telefone });
    return { mensagens: [mensagem], eventos: [ev], pausado: true };
  };

  /** Ponto de entrada. */
  P.responder = function (texto) {
    const out = this._responder(texto);
    out.mensagens = out.mensagens.filter(Boolean);
    if (out.mensagens.some((m) => S.falaProibida(m))) { // trava final: nada que pareça diagnóstico ou receita sai
      return this.passar('trava', 'Resposta barrada pela trava de segurança; conferir a conversa.', 'Vou pedir para a nossa recepção te responder sobre isso, combinado?');
    }
    if (!this.estado.saudou) { this.estado.saudou = true; out.mensagens.unshift(this.saudacao()); }
    return out;
  };

  P._responder = function (texto) {
    const t = U.normalizar(texto);
    const ag = this.ag, est = this.estado, nome = this.quem();
    if (est.pausado) return { mensagens: ['A nossa recepção já está com a sua conversa e responde por aqui em breve.'], eventos: [], pausado: true };

    const risco = S.classificar(texto, this.tipo);
    if (risco && risco.categoria === 'urgencia')
      return this.passar('urgencia', `${nome}: "${texto.trim().slice(0, 120)}". Orientado a ligar 192.`, S.respostaUrgencia(this.ctx.nomeCompleto, texto, this.tipo));
    if (risco && risco.categoria === 'sensivel') return this.passar('sensivel', `${nome} demonstrou sofrimento emocional. CVV indicado.`, S.RESPOSTAS.sensivel);
    if (risco && risco.categoria === 'humano') return this.passar('humano', `${nome} pediu para falar com uma pessoa: "${texto.trim().slice(0, 120)}".`, S.RESPOSTAS.humano);
    if (risco && risco.categoria === 'robo') return { mensagens: [S.RESPOSTAS.robo], eventos: [] };
    if (risco && risco.categoria === 'diagnostico') {
      const esp = (est.fluxo && est.fluxo.esp) || this.especialidadeDe(t) || (this.tipo === 'odonto' ? 'Clínico geral' : null);
      const prof = esp ? ag.profissionalDe(esp) : null;
      est.fluxo = { nome: 'oferta_marcar', esp };
      ag.registrar('diagnostico_recusado', `${nome} pediu avaliação ou remédio; consulta oferecida.`);
      return { mensagens: [S.RESPOSTAS.diagnostico(prof ? `${prof.nome} (${prof.especialidade})` : null)], eventos: [] };
    }
    if (est.fluxo) { const r = this.continuar(t, texto); if (r) return r; }
    return this.novoPedido(t, texto);
  };

  P.novoPedido = function (t, original) {
    const ag = this.ag;
    if (/\b(remarcar|reagendar|mudar|trocar|adiar|outro dia|outro horario)\b/.test(t) && !/\bcomo\b/.test(t)) return this.iniciarRemarcar();
    if (/\b(quero|preciso|vou|gostaria de|pode|queria|tenho que)\b.*\b(cancelar|desmarcar)\b|\bcancela\b|\bdesmarca\b|^cancelar/.test(t)) return this.iniciarCancelar();
    if (/\b(minha consulta|meu horario|quando e (a )?minha|que horas e|tenho consulta|tenho horario|ja tenho)\b/.test(t)) return this.informarConsulta();
    const plano = this.planoNoTexto(t);
    const querMarcar = !/\b(quanto|qto|qnto|preco|valor)\b/.test(t) && (/\b(marcar|agendar|consulta|horario|vaga|encaixe|avaliacao|atendimento)\b/.test(t) || !!this.especialidadeDe(t));
    if (plano && /\b(aceita|aceitam|atende|atendem|trabalha|trabalham|cobre|pega|vale)\b/.test(t) && !/\bmarcar|agendar\b/.test(t)) return this.responderConvenio(plano, this.especialidadeDe(t));
    if (!plano && /\b(quais|qual|que|aceita|aceitam|atende|atendem|trabalha|trabalham)\b.*\b(convenios?|planos?)\b/.test(t) && !/\b(marcar|agendar)\b/.test(t)) {
      this.estado.fluxo = { nome: 'oferta_marcar', esp: this.especialidadeDe(t) };
      return { mensagens: [`A ${this.d.clinica.Nome} atende ${ag.planos().join(' e ')}${this.d.convenios.some((c) => c.especialidades !== 'Todas') ? ' (' + this.d.convenios.map((c) => `${c.plano}: ${c.especialidades === 'Todas' ? 'todas as especialidades' : c.especialidades.replace(/; /g, ' e ')}`).join('; ') + ')' : ''}. Também atendemos particular. Quer marcar uma consulta?`], eventos: [] };
    }
    if (/\b(pix|cartao|credito|debito|dinheiro|parcel\w*|forma(s)? de pagamento|como (eu )?pago|boleto)\b/.test(t) && !/\b(marcar|agendar)\b/.test(t)) return { mensagens: [`${this.textoPagamento()}`], eventos: [] };
    if (/\b(que horas|horario de (atendimento|funcionamento)|abre(m)?|fecha(m)?|funciona(m)?|ate que horas|aberto|abertos?)\b/.test(t) && !/\b(marcar|agendar|consulta|horarios? (livre|disponive))/.test(t) && this.d.clinica['Horário da recepção']) return { mensagens: [`A recepção funciona ${this.d.clinica['Horário da recepção']}. Por aqui, eu respondo a qualquer hora.`], eventos: [] };
    if (/\b(quanto custa|quanto e|qual o valor|qual valor|preco|valor da|valor do|valores|quanto fica|quanto sai|qto|qnto|quanto ta|quanto esta)\b/.test(t)) return this.responderPreco(this.especialidadeDe(t), t);
    if (/\b(preparo|jejum|preparar|antes do exame|antes da|antes de fazer|cuidados depois|depois do clareamento)\b/.test(t)) return this.responderPreparo(t);
    { const pr = this.profissionalNoTexto(t);
      if (pr && /\b(que dias?|quais dias|qual dia|dias? da semana|quando|que horas|horarios? d[oa]|atende (que|qual)|em que dia)\b/.test(t) && !/\b(marcar|agendar|livre|vaga|disponive)/.test(t)) {
        this.estado.fluxo = { nome: 'oferta_marcar', esp: pr.especialidade };
        return { mensagens: [`${pr.nome} atende ${pr.especialidade} às ${this.diasDe(pr)}, das ${hora(pr.inicio)} às ${hora(pr.fim)}. Quer ver os horários livres?`], eventos: [] };
      } }
    const faq = this.faq(t);
    const pergunta = /\?\s*$/.test(original.trim()) || /^(voces|vcs|voce|faz|fazem|tem|atende|atendem|trabalham)\b/.test(t);
    const disponibilidade = /\b(disponivel|disponibilidade|livre|vaga|essa semana|semana que vem|hoje|amanha)\b/.test(t) && !!this.especialidadeDe(t);
    if (faq && !disponibilidade && (!querMarcar || (pergunta && !/\b(marcar|agendar)\b/.test(t)))) return { mensagens: [faq.resposta], eventos: [] };
    if (plano && !querMarcar && t.split(' ').length <= 4) return this.responderConvenio(plano, null);
    if (querMarcar) return this.iniciarMarcar(t);
    if (faq) return { mensagens: [faq.resposta], eventos: [] };
    if (/^(oi|ola|bom dia|boa tarde|boa noite|eai|e ai|opa|tudo bem)\b/.test(t) && t.split(' ').length <= 4) return { mensagens: ['Como posso te ajudar? Posso marcar, remarcar ou cancelar consultas e tirar dúvidas sobre convênios, preços e preparos.'], eventos: [] };
    if (/^(obrigad|valeu|brigad|ok|tchau|ate mais)/.test(t)) return { mensagens: ['Por nada! Se precisar de algo, é só chamar por aqui.'], eventos: [] };
    ag.registrar('sem_resposta', `Pergunta fora da planilha: "${original.trim().slice(0, 120)}"`);
    return this.passar('sem_resposta', `${this.quem()} perguntou algo fora da planilha: "${original.trim().slice(0, 120)}".`,
      `Boa pergunta! Não tenho essa informação aqui e não quero te passar nada errado. Vou confirmar com a recepção, que te responde por aqui.`);
  };

  P.faq = function (t) {
    let melhor = null, pontos = 0;
    for (const f of this.d.perguntas) {
      const p = f.palavras.split(',').map((x) => U.normalizar(x)).filter((x) => x && t.includes(x)).length;
      if (p > pontos) { pontos = p; melhor = f; }
    }
    return pontos ? melhor : null;
  };

  P.responderConvenio = function (plano, esp) {
    const ag = this.ag, nome = this.d.clinica.Nome;
    if (plano.plano === 'Particular') return { mensagens: [`Atendemos particular, sim. ${this.textoPagamento()}`], eventos: [] };
    if (!plano.aceito) {
      this.estado.fluxo = { nome: 'oferta_particular', esp };
      return { mensagens: [`A ${nome} não atende o ${plano.plano}. Os planos aceitos são ${ag.planos().join(' e ')}. Quer saber o valor particular?`], eventos: [] };
    }
    const c = this.d.convenios.find((x) => x.plano === plano.plano);
    const onde = c.especialidades === 'Todas' ? 'em todas as especialidades' : `em ${c.especialidades.replace('; ', ' e ')}`;
    if (esp && !ag.cobre(plano.plano, esp).ok) return { mensagens: [`O ${plano.plano} é aceito ${onde}, mas não em ${esp}. ${esp} pode ser particular. Quer saber o valor?`], eventos: [] };
    this.estado.fluxo = { nome: 'oferta_marcar', esp, plano: plano.plano };
    return { mensagens: [`Sim, a ${nome} atende o ${plano.plano} ${onde}. Quer marcar uma consulta?`], eventos: [] };
  };
  P.textoPagamento = function () { return `Formas de pagamento: ${this.d.pagamento}.`; };
  P.responderPreco = function (esp, t) {
    const ag = this.ag;
    const radical = (w) => w.slice(0, 5);
    const GENERICAS = ['consulta', 'particular', 'sessao', 'atendimento', 'procedimento'];
    const especifico = this.d.precos.find((p) => U.normalizar(p.atendimento).split(/[ ,]+/).filter((w) => w.length > 3 && !GENERICAS.includes(w)).some((w) => t.split(' ').some((x) => x.length > 3 && !GENERICAS.includes(x) && radical(x) === radical(w))));
    if (especifico) {
      if (especifico.valor == null) { const av = ag.preco('Clínico geral'); this.estado.fluxo = { nome: 'oferta_marcar', esp: 'Clínico geral' }; return { mensagens: [`Esse tratamento só tem valor depois da avaliação, porque depende do caso. A avaliação custa R$ ${av ? av.valor : '-'}. Quer marcar?`], eventos: [] }; }
      return { mensagens: [`${especifico.atendimento}: R$ ${especifico.valor}${especifico.observacao ? ' (' + especifico.observacao.toLowerCase() + ')' : ''}. ${this.textoPagamento()}`], eventos: [] };
    }
    if (!esp) {
      const lista = this.d.precos.filter((p) => p.valor != null && p.valor > 0).map((p) => `${p.atendimento}: R$ ${p.valor}`).join('; ');
      const extra = this.d.precos.find((p) => p.valor == null);
      return { mensagens: [`Valores particulares: ${lista}. ${extra ? extra.atendimento + ': ' + extra.observacao.toLowerCase() + '. ' : ''}${this.textoPagamento()}`], eventos: [] };
    }
    const p = ag.preco(esp);
    if (!p || p.valor == null) { this.estado.fluxo = { nome: 'oferta_marcar', esp: 'Clínico geral' }; return { mensagens: [`Esse valor só sai depois da avaliação, porque depende do caso. A avaliação custa R$ ${(ag.preco('Clínico geral') || {}).valor}. Quer marcar?`], eventos: [] }; }
    this.estado.fluxo = { nome: 'oferta_marcar', esp, plano: 'Particular' };
    return { mensagens: [`A consulta particular de ${esp} custa R$ ${p.valor}. ${this.textoPagamento()} Quer ver horários?`], eventos: [] };
  };
  P.responderPreparo = function (t) {
    const achado = this.d.preparos.find((p) => U.normalizar(p.item).split(' ').filter((w) => w.length > 3).some((w) => t.includes(w)));
    if (!achado) return this.passar('sem_resposta', `${this.quem()} perguntou de um preparo que não está cadastrado.`, 'Não tenho esse preparo cadastrado e não quero te passar nada errado. Vou pedir para a recepção te enviar por aqui.');
    return { mensagens: [`Preparo para ${achado.item.toLowerCase()}: ${achado.texto}`], eventos: [] };
  };

  P.informarConsulta = function () {
    const c = this.ag.consultasDe(this.ctx.telefone);
    if (!c.length) return { mensagens: ['Não encontrei consulta marcada neste número. Quer marcar uma?'], eventos: [] };
    const s = c[0];
    return { mensagens: [`Sua próxima consulta: ${s.especialidade} com ${s.profissional}, ${U.rotulo(s)}, na ${this.d.clinica.Endereco || this.d.clinica['Endereço']}. Leve documento com foto${s.convenio && s.convenio !== 'Particular' ? ' e a carteirinha' : ''}.`], eventos: [] };
  };

  // ---------- marcar ----------
  P.iniciarMarcar = function (t) {
    const f = { nome: 'marcar', esp: this.especialidadeDe(t), prof: null, plano: null, motivo: null, opcoes: null, escolhido: null };
    const prof = this.profissionalNoTexto(t); if (prof) { f.prof = prof.nome; f.esp = prof.especialidade; }
    const plano = this.planoNoTexto(t); if (plano) f.plano = plano;
    const desconhecido = this.profissionalDesconhecido(t), fora = !f.esp && this.especialidadeFora(t);
    if (desconhecido || fora) {
      this.estado.fluxo = f; f.aguarda = 'esp';
      const quem = desconhecido ? `Não temos ${/\bdra\b|doutora|medica/.test(t) ? 'a Dra.' : 'o Dr.'} ${desconhecido}${fora ? ' nem ' + fora : ''} na ${this.d.clinica.Nome}.` : `A ${this.d.clinica.Nome} não tem ${fora}.`;
      return { mensagens: [`${quem} Aqui atendem ${this.listaProfissionais()}. Com qual prefere marcar?`], eventos: [] };
    }
    const mot = /\b(para|por causa de|por conta de|devido a)\s+(?!(o |a )?(meu|minha|mim|ele|ela|marcar|agendar|consulta)\b)(.{4,})$/.exec(t);
    if (f.esp && mot) f.motivo = mot[4].trim().slice(0, 140);
    this.estado.fluxo = f;
    return this.proximoPassoMarcar();
  };
  P.proximoPassoMarcar = function () {
    const f = this.estado.fluxo, ag = this.ag;
    if (!f.esp) { f.aguarda = 'esp'; return { mensagens: [`Claro! Para qual especialidade? Temos ${ag.especialidades().join(', ').replace(/, ([^,]*)$/, ' e $1')}. Se preferir, me conte o motivo da consulta que eu indico.`], eventos: [] }; }
    if (!f.plano) { f.aguarda = 'plano'; return { mensagens: [`${f.esp}, combinado. Vai ser particular ou por convênio?`], eventos: [] }; }
    if (f.plano && !f.plano.aceito) { f.aguarda = 'plano'; return { mensagens: [`A ${this.d.clinica.Nome} não atende o ${f.plano.plano}. Os planos aceitos são ${ag.planos().join(' e ')}. Quer seguir como particular?`], eventos: [] }; }
    const cob = ag.cobre(f.plano.plano, f.esp);
    if (!cob.ok) { f.aguarda = 'plano'; const p = ag.preco(f.esp); return { mensagens: [`O ${f.plano.plano} não cobre ${f.esp} aqui. Particular, a consulta custa R$ ${p ? p.valor : '-'}. Quer seguir como particular?`], eventos: [] }; }
    if (!f.motivo) { f.aguarda = 'motivo'; return { mensagens: [`${f.plano.plano === 'Particular' ? 'Particular, combinado.' : `A ${this.d.clinica.Nome} atende o ${f.plano.plano} em ${f.esp}.`} Qual o motivo da consulta, em poucas palavras?`], eventos: [] }; }
    if (!f.escolhido) {
      f.opcoes = ag.buscarHorarios({ especialidade: f.esp, profissional: f.prof, limite: 3 });
      if (!f.opcoes.length) { f.aguarda = 'espera'; return { mensagens: [`No momento não tenho horário livre em ${f.esp}. Quer entrar na lista de espera? Assim que abrir uma vaga, te aviso por aqui.`], eventos: [] }; }
      f.aguarda = 'escolha';
      return { mensagens: [`Com ${f.opcoes[0].profissional} tenho: ${listar(f.opcoes)}. Qual prefere?`], eventos: [] };
    }
    if (!f.paciente) return this.pedirNome(f);
    f.aguarda = 'confirma';
    const s = f.escolhido;
    return { mensagens: [`Confirmando: ${s.especialidade} com ${s.profissional}, ${U.rotulo(s)}, ${f.plano.plano === 'Particular' ? 'particular' : f.plano.plano}, em nome de ${f.paciente}. Posso marcar?`], eventos: [] };
  };
  P.pedirNome = function (f, aviso) {
    f.aguarda = 'nome';
    const ja = this.ctx.nomeCompleto; // só o nome que o paciente disse nesta conversa; o do perfil do WhatsApp nunca é usado para falar com ele
    const pedido = ja ? `A consulta é para ${ja}? Se for para outra pessoa, me mande o nome completo dela.` : 'Qual o nome completo do paciente, com sobrenome? Se for para outra pessoa, me mande o nome dela.';
    return { mensagens: [(aviso ? aviso + ' ' : '') + pedido], eventos: [] };
  };

  P.continuar = function (t, original) {
    const f = this.estado.fluxo, ag = this.ag;
    if (f.nome === 'oferta_marcar') {
      if (SIM.test(t) || /\b(marcar|agendar|horario)\b/.test(t)) { this.estado.fluxo = { nome: 'marcar', esp: f.esp, plano: f.plano ? { plano: f.plano, aceito: true } : null, motivo: null }; const e2 = this.especialidadeDe(t); if (e2) this.estado.fluxo.esp = e2; return this.proximoPassoMarcar(); }
      this.estado.fluxo = null; if (NAO.test(t)) return { mensagens: ['Tudo bem! Se precisar, é só chamar por aqui.'], eventos: [] }; return null;
    }
    if (f.nome === 'oferta_particular') {
      if (SIM.test(t) || /\b(valor|quanto|particular)\b/.test(t)) { this.estado.fluxo = null; return this.responderPreco(f.esp, t); }
      this.estado.fluxo = null; if (NAO.test(t)) return { mensagens: ['Tudo bem! Se precisar, é só chamar por aqui.'], eventos: [] }; return null;
    }
    if (f.nome === 'marcar') return this.continuarMarcar(t, original);
    if (f.nome === 'remarcar') return this.continuarRemarcar(t);
    if (f.nome === 'cancelar') return this.continuarCancelar(t);
    if (f.nome === 'lembrete') return this.continuarLembrete(t);
    return null;
  };

  P.continuarMarcar = function (t, original) {
    const f = this.estado.fluxo, ag = this.ag;
    if (/\b(desisti|deixa pra la|esquece|cancela isso|nao quero mais)\b/.test(t)) { this.estado.fluxo = null; return { mensagens: ['Sem problema, não marquei nada. Se precisar, é só chamar.'], eventos: [] }; }
    if (f.aguarda !== 'esp' && /\b(dr|dra|doutor|doutora|medico|medica|dentista|com o|com a|prefiro|trocar|troca|mudar|outro profissional)\b/.test(t)) {
      const atual = f.prof || (f.opcoes && f.opcoes[0] && f.opcoes[0].profissional) || (f.esp && ag.profissionalDe(f.esp) && ag.profissionalDe(f.esp).nome);
      const pr = this.profissionalNoTexto(t);
      if (pr && pr.nome !== atual) {
        if (pr.especialidade !== f.esp) f.motivo = null; // outra especialidade: o motivo anterior pode não valer
        Object.assign(f, { prof: pr.nome, esp: pr.especialidade, opcoes: null, escolhido: null });
        const r = this.proximoPassoMarcar(); r.mensagens[0] = `Combinado, com ${pr.nome} (${pr.especialidade}). ` + r.mensagens[0]; return r;
      }
      const desc = !pr && this.profissionalDesconhecido(t);
      if (desc) return { mensagens: [`Não temos ${/\bdra\b|doutora|medica/.test(t) ? 'a Dra.' : 'o Dr.'} ${desc} na ${this.d.clinica.Nome}. Aqui atendem ${this.listaProfissionais()}. Quer seguir com ${atual} ou trocar?`], eventos: [] };
    }
    switch (f.aguarda) {
      case 'esp': { const e = this.especialidadeDe(t); const pr = this.profissionalNoTexto(t); const pl = this.planoNoTexto(t); if (pl) f.plano = pl; if (pr) { f.prof = pr.nome; f.esp = pr.especialidade; } else if (e) f.esp = e; else if (pl) return { mensagens: [`${pl.plano === 'Particular' ? 'Particular' : pl.plano}, anotado. Para qual especialidade ou profissional? Aqui atendem ${this.listaProfissionais()}.`], eventos: [] }; else return { mensagens: [`Não entendi a especialidade. Temos ${ag.especialidades().join(', ')}.`], eventos: [] }; if (!f.motivo && e && !this.d.profissionais.some((p) => t.includes(U.normalizar(p.especialidade)))) f.motivo = original.trim(); return this.proximoPassoMarcar(); }
      case 'plano': {
        const p = this.planoNoTexto(t);
        if (p) f.plano = p; else if (SIM.test(t) && f.plano && !ag.cobre(f.plano.plano, f.esp).ok) f.plano = { plano: 'Particular', aceito: true };
        else if (SIM.test(t) && f.plano && !f.plano.aceito) f.plano = { plano: 'Particular', aceito: true };
        else if (NAO.test(t) && f.plano) { this.estado.fluxo = null; return { mensagens: ['Tudo bem. Se mudar de ideia, é só chamar por aqui.'], eventos: [] }; }
        else return { mensagens: [`Me diga o nome do plano ou "particular". Aceitamos ${ag.planos().join(' e ')}.`], eventos: [] };
        return this.proximoPassoMarcar();
      }
      case 'motivo': f.motivo = original.trim().slice(0, 140); return this.proximoPassoMarcar();
      case 'nome': {
        if (f.opcoes && !nomeCompleto(original)) { // trocou de horário ou pediu outro antes de dizer o nome
          const s2 = this.escolha(t, f.opcoes);
          if (s2 && (!f.escolhido || s2.id !== f.escolhido.id)) { f.escolhido = s2; return this.pedirNome(f, `Combinado, ${U.rotulo(s2)}.`); }
          if (/\b(outro|outra|nenhum|mudar o horario|trocar o horario)\b/.test(t)) { f.escolhido = null; f.aguarda = 'escolha'; return { mensagens: [`Claro. Qual destes prefere: ${listar(f.opcoes)}?`], eventos: [] }; }
        }
        const ja = this.ctx.nomeCompleto;
        const n = (ja && SIM.test(t) && !nomeCompleto(original)) ? ja : nomeCompleto(original);
        if (!n) return { mensagens: ['Preciso do nome e do sobrenome do paciente, como no documento. Por exemplo: Maria Souza.'], eventos: [] };
        f.paciente = n; this.ctx.nomeCompleto = n;
        if (f.destino === 'espera') {
          this.estado.fluxo = null;
          this.ag.entrarNaEspera({ paciente: n, telefone: this.ctx.telefone, especialidade: f.esp });
          return { mensagens: [`Pronto, ${n} está na lista de espera de ${f.esp}. Assim que abrir uma vaga, te aviso por aqui.`], eventos: [this.ag.eventos[this.ag.eventos.length - 1]] };
        }
        return this.proximoPassoMarcar();
      }
      case 'escolha': {
        const s = this.escolha(t, f.opcoes);
        if (s) { f.escolhido = s; return this.proximoPassoMarcar(); }
        const dia = Object.entries(U.DIAS_TEXTO).find(([k]) => new RegExp('\\b' + k + '\\b').test(t));
        if (dia) {
          const naquele = ag.buscarHorarios({ especialidade: f.esp, profissional: f.prof, diaSemana: dia[1], limite: 1 });
          if (!naquele.length) return { mensagens: [`Não tenho horário livre nesse dia da semana. Posso manter estes: ${listar(f.opcoes)}?`], eventos: [] };
          f.opcoes = naquele; f.escolhido = naquele[0]; const r = this.proximoPassoMarcar(); r.mensagens[0] = 'Tenho sim. ' + r.mensagens[0]; return r;
        }
        if (NAO.test(t) || /\b(outro|outra|mais tarde|outra semana|nenhum)\b/.test(t)) {
          const mais = ag.buscarHorarios({ especialidade: f.esp, profissional: f.prof, limite: 3, excluir: f.opcoes.map((x) => x.id), aPartirDe: U.iso(new Date(U.quando(f.opcoes[f.opcoes.length - 1]).getTime() + 86400000)) });
          if (!mais.length) { f.aguarda = 'espera'; return { mensagens: ['Não tenho outros horários livres por enquanto. Quer entrar na lista de espera?'], eventos: [] }; }
          f.opcoes = mais; return { mensagens: [`Tenho também: ${listar(mais)}. Algum desses serve?`], eventos: [] };
        }
        return { mensagens: [`Qual destes prefere: ${listar(f.opcoes)}? Pode responder com o dia ou com 1, 2 ou 3.`], eventos: [] };
      }
      case 'confirma': {
        if (SIM.test(t)) {
          const r = ag.marcar({ slotId: f.escolhido.id, paciente: f.paciente, telefone: this.ctx.telefone, convenio: f.plano.plano, motivo: f.motivo });
          this.estado.fluxo = null;
          if (!r.ok) {
            if (r.erro === 'horario_ocupado') { this.estado.fluxo = Object.assign(f, { escolhido: null }); return Object.assign(this.proximoPassoMarcar(), { mensagens: ['Esse horário acabou de ser ocupado. Vou te mostrar outros.'].concat(this.proximoPassoMarcar().mensagens) }); }
            if (r.erro === 'paciente_ja_tem_horario_no_dia') return { mensagens: ['Você já tem uma consulta nesse dia. Quer remarcar a outra ou escolher outro dia?'], eventos: [] };
            return this.passar('erro', `Não foi possível marcar (${r.erro}).`, 'Não consegui marcar esse horário. Já passei para a recepção, que te responde por aqui.');
          }
          const ev = ag.eventos[ag.eventos.length - 1];
          return { mensagens: [`Pronto, está marcado! Leve documento com foto${f.plano.plano !== 'Particular' ? ' e a carteirinha do plano' : ''}. Vou te lembrar antes da consulta.`], eventos: [ev] };
        }
        if (/\b(nome|outra pessoa|meu filho|minha filha|meu marido|minha esposa|minha mae|meu pai|errad)/.test(t)) { f.paciente = null; const n = nomeCompleto(original.replace(/^.*?(nome (certo |correto )?(e|é)|para|pra)\s+/i, '')); if (n) { f.paciente = n; this.ctx.nomeCompleto = n; return this.proximoPassoMarcar(); } return this.pedirNome(f, 'Sem problema.'); }
        { const s2 = this.escolha(t, f.opcoes); if (s2 && s2.id !== f.escolhido.id) { f.escolhido = s2; return this.proximoPassoMarcar(); } }
        if (NAO.test(t)) { f.escolhido = null; f.aguarda = 'escolha'; return { mensagens: [`Tudo bem, não marquei. Prefere outro destes: ${listar(f.opcoes)}?`], eventos: [] }; }
        const s = this.escolha(t, f.opcoes); if (s) { f.escolhido = s; return this.proximoPassoMarcar(); }
        return { mensagens: ['Posso marcar? Responda sim ou não.'], eventos: [] };
      }
      case 'espera': {
        if (SIM.test(t)) { f.destino = 'espera'; return this.pedirNome(f); }
        this.estado.fluxo = null;
        return { mensagens: ['Tudo bem! Se precisar, é só chamar por aqui.'], eventos: [] };
      }
    }
    return null;
  };

  // ---------- remarcar e cancelar ----------
  P.iniciarRemarcar = function () {
    const c = this.ag.consultasDe(this.ctx.telefone);
    if (!c.length) { this.estado.fluxo = { nome: 'oferta_marcar', esp: null }; return { mensagens: ['Não encontrei consulta marcada neste número. Quer marcar uma?'], eventos: [] }; }
    const atual = c[0];
    const op = this.ag.buscarHorarios({ profissional: atual.profissional, limite: 3, excluir: [atual.id] });
    if (!op.length) return this.passar('sem_horario', `${this.quem()} quer remarcar ${U.rotulo(atual)} e não há horário livre.`, 'Não tenho outro horário livre agora com esse profissional. Já passei para a recepção, que te ajuda por aqui.');
    this.estado.fluxo = { nome: 'remarcar', atual, opcoes: op, aguarda: 'escolha' };
    return { mensagens: [`Achei: ${atual.especialidade} com ${atual.profissional}, ${U.rotulo(atual)}. Para quando quer mudar? Tenho ${listar(op)}.`], eventos: [] };
  };
  P.continuarRemarcar = function (t) {
    const f = this.estado.fluxo;
    if (f.aguarda === 'escolha') {
      const s = this.escolha(t, f.opcoes);
      if (!s) {
        if (NAO.test(t)) { this.estado.fluxo = null; return { mensagens: ['Tudo bem, mantive a consulta como estava.'], eventos: [] }; }
        const dia = Object.entries(U.DIAS_TEXTO).find(([k]) => new RegExp('\\b' + k + '\\b').test(t));
        if (dia) {
          const outros = this.ag.buscarHorarios({ profissional: f.atual.profissional, diaSemana: dia[1], limite: 3, mesmoDia: true, excluir: [f.atual.id] });
          if (outros.length) { f.opcoes = outros; return { mensagens: [`Nesse dia tenho ${listar(outros)}. Qual prefere?`], eventos: [] }; }
          return { mensagens: [`Nesse dia não tenho horário com ${f.atual.profissional}. Os próximos são ${listar(f.opcoes)}. Qual prefere?`], eventos: [] };
        }
        return { mensagens: [`Qual destes prefere: ${listar(f.opcoes)}? Pode responder com o dia ou com 1, 2 ou 3.`], eventos: [] };
      }
      f.novo = s; f.aguarda = 'confirma';
      return { mensagens: [`Confirmando a troca: de ${U.rotulo(f.atual)} para ${U.rotulo(s)}, com ${s.profissional}. Posso trocar?`], eventos: [] };
    }
    if (f.aguarda === 'confirma') {
      if (SIM.test(t)) {
        const r = this.ag.remarcar({ slotIdAtual: f.atual.id, slotIdNovo: f.novo.id, telefone: this.ctx.telefone });
        this.estado.fluxo = null;
        if (!r.ok) return this.passar('erro', `Falha ao remarcar (${r.erro}).`, 'Não consegui trocar o horário. Já passei para a recepção, que te responde por aqui.');
        const evs = this.ag.eventos.slice(-2);
        return { mensagens: [`Feito! Sua consulta agora é ${U.rotulo(r.slot)}, e o horário antigo foi liberado.`], eventos: evs };
      }
      this.estado.fluxo = null; return { mensagens: ['Tudo bem, mantive a consulta como estava.'], eventos: [] };
    }
    return null;
  };
  P.iniciarCancelar = function () {
    const c = this.ag.consultasDe(this.ctx.telefone);
    if (!c.length) return { mensagens: ['Não encontrei consulta marcada neste número.'], eventos: [] };
    const s = c[0], taxa = U.horas(this.ag.agora, U.quando(s)) < 24;
    this.estado.fluxo = { nome: 'cancelar', s, aguarda: 'confirma' };
    return { mensagens: [`Você quer cancelar ${s.especialidade} com ${s.profissional}, ${U.rotulo(s)}?${taxa ? ' Como falta menos de 24 horas, a clínica pode cobrar taxa.' : ''} Se preferir, posso remarcar.`], eventos: [] };
  };
  P.continuarCancelar = function (t) {
    const f = this.estado.fluxo; this.estado.fluxo = null;
    if (/\bremarcar|mudar|trocar\b/.test(t)) return this.iniciarRemarcar();
    if (SIM.test(t) || /\bcancela\b/.test(t)) { const r = this.ag.cancelar({ slotId: f.s.id, telefone: this.ctx.telefone }); return { mensagens: [`Pronto, cancelei.${r.taxa ? ' Como foi com menos de 24 horas, a recepção vai te informar se há taxa.' : ''} Quando quiser remarcar, é só chamar.`], eventos: this.ag.eventos.slice(-2) }; }
    return { mensagens: ['Tudo bem, mantive a consulta.'], eventos: [] };
  };

  // ---------- lembrete ----------
  /** Chamado pelo sistema (não pelo paciente): monta o lembrete e espera a resposta. */
  P.lembrar = function (slot) {
    this.estado.saudou = true;
    this.estado.fluxo = { nome: 'lembrete', s: slot };
    this.ag.registrar('lembrete', `Lembrete enviado a ${slot.paciente} · ${U.rotulo(slot)}`, { slotId: slot.id });
    return `Oi, ${primeiro(slot.paciente)}! Lembrete: ${U.rotulo(slot)}, ${slot.especialidade} com ${slot.profissional}. Você confirma? Responda confirmo, não vou ou remarcar.`;
  };
  P.continuarLembrete = function (t) {
    const f = this.estado.fluxo; this.estado.fluxo = null;
    if (/\b(remarcar|mudar|trocar|outro dia)\b/.test(t)) return this.iniciarRemarcar();
    if (/\bnao vou\b|\bnao posso\b|\bnao consigo ir\b|\bcancel/.test(t)) { const r = this.ag.cancelar({ slotId: f.s.id, telefone: f.s.telefone }); return { mensagens: ['Obrigada por avisar! Cancelei e liberei o horário. Quando quiser remarcar, é só chamar.'], eventos: this.ag.eventos.slice(-2) }; }
    if (SIM.test(t) || /\bconfirm|\bvou sim\b|\bestarei\b/.test(t)) { this.ag.confirmar({ slotId: f.s.id, telefone: f.s.telefone }); return { mensagens: ['Obrigada, presença confirmada! Até lá.'], eventos: [this.ag.eventos[this.ag.eventos.length - 1]] }; }
    this.estado.fluxo = f; return { mensagens: ['Responda confirmo, não vou ou remarcar, por favor.'], eventos: [] };
  };

  Motor.SIM = SIM; Motor.NAO = NAO;
  return Motor;
});
