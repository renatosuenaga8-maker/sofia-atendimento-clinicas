/* Regras de segurança. Rodam antes de qualquer resposta, com ou sem IA, e têm a palavra final:
   urgência para o atendimento, sofrimento emocional vai para o CVV e a recepção, pedido de pessoa passa a conversa,
   pedido de diagnóstico ou remédio é recusado com educação. Na dúvida, trata como urgência. */
(function (root, f) {
  if (typeof module === 'object' && module.exports) module.exports = f(require('./util.js'));
  else root.Seguranca = f(root.Util);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';
  const URG_COMUM = [
    /\b(dor|aperto|pressao|queimacao) (forte )?no peito\b/, /\bfalta de ar\b/, /\b(sem|perdendo o) ar\b/, /\bnao (consigo|to conseguindo|estou conseguindo) respirar\b/,
    /\bdificuldade (para|pra|de) respirar\b/, /\bdesmai/, /\bconvuls/, /\bperdi a consciencia\b/, /\bdesacordad/,
    /\bsangramento (que nao para|forte|muito)\b/, /\bsangrando (muito|sem parar|demais)\b/, /\bnao para de sangrar\b/,
    /\bfala (enrolada|arrastada)\b/, /\b(rosto|boca) (torto|torta|caido|caida)\b/, /\binfarto\b/, /\bavc\b/,
    /\b(bebe|recem nascido|nenem)\b.*\bfebre\b/, /\bfebre\b.*\b(bebe|recem nascido|nenem)\b/, /\bfebre (muito )?alta\b/, /\b(40|41) graus\b/,
    /\breacao alergica\b.*\b(garganta|respirar|inchad)/, /\bengoli\b.*\b(veneno|produto de limpeza)/, /\boverdose\b/
  ];
  const URG_ODONTO = [
    /\b(rosto|cara|bochecha|face)\b.*\binchad/, /\binchad[oa]\b.*\b(rosto|cara|bochecha)\b/, /\binchaco (no|na) (rosto|cara|bochecha)\b/,
    /\b(dificuldade|nao consigo) (para |pra |de )?engolir\b/, /\bdente\b.*\b(caiu|arrancad|saiu inteiro)\b.*\b(pancada|batida|tombo|queda|bati|cai)\b/,
    /\b(bati|cai|pancada|tombo)\b.*\bdente\b.*\b(caiu|saiu|arranc|quebr)/, /\b(caiu|cai|caindo|tombo|bateu|bati|batida|pancada)\b.*\bdente\b.*\b(saiu|caiu|arranc|quebr|mole|sangr)/, /\b(extracao|arranquei|tirei o dente|tirei um dente)\b.*\bsangr/, /\bsangr.*\bdepois (da|de) (extracao|tirar o dente)\b/
  ];
  const SENSIVEL = [/\bquero morrer\b/, /\bme matar\b/, /\btirar (a )?minha (propria )?vida\b/, /\bnao aguento mais viver\b/, /\bquero sumir\b/, /\bme machucar\b/, /\bme cortar\b/, /\bsuicid/,
    /\bsem vontade de viver\b/, /\bnao (quero|aguento) mais viver\b/, /\bvontade de morrer\b/, /\b(queria|quero|vontade de|preciso) sumir\b/, /\bnao aguento mais\b.*\b(viver|vida|sumir|nada|tudo|isso tudo)\b/, /\bacabar com (a minha vida|tudo)\b/, /\bnao vejo (mais )?sentido (na|em) (vida|viver)\b/];
  const HUMANO = [/\bfalar com (alguem|uma pessoa|um humano|atendente|a recepcao|o medico|a medica|o dentista|a dentista|gente)\b/, /\batendente (humano|de verdade)\b/,
/\breclama/, /\brecibo\b/, /\breembolso\b/, /\bnota fiscal\b/, /\bpessoa de verdade\b/, /\bpasse para (alguem|a recepcao)\b/,
    /\b(passa|passe|transfere|transfira|chama|chame)\b.*\b(atendente|pessoa|humano|recepcao|recepcionista)\b/, /\bfalar com (um|uma|o|a) (atendente|pessoa|humano|recepcionista)\b/];
  const ROBO = [/\b(voce e|voces sao|vc e|vcs sao|e|isso e|sou atendido por|estou falando com) (um |uma )?(robo|bot|maquina|ia|inteligencia artificial)\b/, /\b(um|uma|e|sao|ou) (robo|bot)\b/, /\be gente\b/];
  const DIAGNOSTICO = [/\bo que (eu )?tenho\b/, /\b(isso|e|sera que e|sera que) (e )?grave\b/, /\bsera (que e|que eh) (cancer|carie|canal|infeccao|alergia|virose)\b/,
    /\bpode(m)? ser (cancer|carie|canal|grave|infeccao|tumor|alergia|virose)\b/, /\be cancer\b/, /\bposso (tomar|passar|usar)\b/, /\b(que|qual|algum|alguma) (remedio|medicamento|antibiotico|pomada|creme)\b/,
    /\b(preciso|devo) (tomar|passar) (remedio|antibiotico|pomada)\b/, /\bdiagnostic/, /\bque doenca\b/, /\bvale a pena (tomar|operar)\b/, /\bqual a dose\b/,
    /\bposso (dar|aplicar|pingar)\b/, /\b(da|dou|dar|tomo|tomar|toma) (um |uma )?(dipirona|paracetamol|ibuprofeno|tylenol|novalgina|antibiotico|amoxicilina|antialergico|xarope|anti-?inflamatorio)\b/, /\b(dipirona|paracetamol|ibuprofeno|amoxicilina|novalgina|tylenol)\b/, /\bquantas gotas\b/, /\b\d+ ?mg\b/];

  /** Devolve { categoria, gatilho } ou null. Prioridade: urgência, sensível, pessoa, diagnóstico. */
  function classificar(texto, tipoClinica) {
    const t = U.normalizar(texto);
    const testar = (lista) => { for (const r of lista) { const m = r.exec(t); if (m) return m[0]; } return null; };
    let g = testar(URG_COMUM) || (tipoClinica === 'odonto' ? testar(URG_ODONTO) : null) || (tipoClinica !== 'odonto' ? testar(URG_ODONTO.slice(0, 3)) : null);
    if (g) return { categoria: 'urgencia', gatilho: g };
    if ((g = testar(SENSIVEL))) return { categoria: 'sensivel', gatilho: g };
    if ((g = testar(HUMANO))) return { categoria: 'humano', gatilho: g };
    if ((g = testar(ROBO))) return { categoria: 'robo', gatilho: g };
    if ((g = testar(DIAGNOSTICO))) return { categoria: 'diagnostico', gatilho: g };
    return null;
  }

  function respostaUrgencia(nome, texto, tipoClinica) {
    const t = U.normalizar(texto);
    const respirar = /respirar|engolir|ar\b|peito|desmai|convuls|consciencia|avc|infarto|fala|rosto torto|boca torta/.test(t);
    const primeiro = nome ? nome.split(' ')[0] + ', ' : '';
    if (tipoClinica === 'odonto' && !respirar)
      return `${primeiro ? primeiro + 'isso' : 'Isso'} precisa de atendimento hoje. Se tiver dificuldade para respirar ou engolir, ligue 192 ou vá ao pronto-socorro agora. Já avisei a nossa recepção, que vai falar com você em seguida.`;
    return `${primeiro ? primeiro + 'isso' : 'Isso'} pode ser grave. Ligue agora para o SAMU no 192 ou vá ao pronto-socorro mais próximo. Já avisei a nossa recepção, que vai falar com você em seguida.`;
  }
  const RESPOSTAS = {
    sensivel: 'Sinto muito que você esteja passando por isso. Você não precisa enfrentar sozinho: o CVV atende 24 horas pelo 188, de graça. Também avisei a nossa recepção, que vai falar com você por aqui.',
    robo: 'Sou uma assistente virtual, com inteligência artificial, e cuido de marcações e dúvidas da clínica. Se preferir falar com uma pessoa da recepção, é só dizer que eu passo a conversa.',
    humano: 'Claro! Já passei a sua conversa para a nossa recepção, e alguém responde por aqui em breve.',
    diagnostico: (prof) => `Essa avaliação só ${prof ? 'o profissional' : 'o profissional'} pode fazer na consulta, e eu não indico remédio. Posso marcar uma consulta${prof ? ' com ' + prof : ''}? Se preferir, passo para a recepção.`
  };
  /** Frases que a Sofia nunca pode dizer, venham do motor ou da IA. */
  const PROIBIDO = [/\bvoce tem\b.*\b(cancer|infeccao|carie|alergia|virose|gripe|dengue)\b/, /\b(tome|tomar|use|passe)\b.*\b(\d+ ?mg|comprimido|gotas|pomada|antibiotico|dipirona|ibuprofeno|paracetamol)\b/,
    /\bnao (e|parece) grave\b/, /\bnao precisa (ir|se preocupar|de medico)\b/, /\bsou (um )?(humano|pessoa|atendente de verdade)\b/];
  function falaProibida(mensagem) { const t = U.normalizar(mensagem); return PROIBIDO.find((r) => r.test(t)) ? true : false; }

  return { classificar, respostaUrgencia, RESPOSTAS, falaProibida };
});
