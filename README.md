# Sofia · atendimento no WhatsApp para clínicas

Demonstração de um agente de atendimento que marca, remarca e cancela consultas pelo WhatsApp, tira dúvidas de convênio, preço e preparo, e passa para a recepção tudo o que não deve responder sozinho.

**Abra a demonstração:** https://renatosuenaga8-maker.github.io/sofia-atendimento-clinicas/

**Página do projeto, com vídeo e resultados:** https://renatosuenaga8-maker.github.io/sofia-atendimento-clinicas/projeto/

## O que dá para fazer na demonstração

- **Demonstração:** converse como paciente no celular e veja a clínica mudar ao lado. Dá para trocar entre uma clínica médica e uma odontológica, avançar um dia para ver o lembrete e usar conversas prontas.
- **Recepção:** a fila com o que a Sofia passou para uma pessoa, com a urgência no topo.
- **Agenda:** quatro semanas por profissional, com cancelamento e lista de espera.
- **Administrador:** números da semana e do mês, calculados da agenda.
- **Configuração:** a planilha da clínica que a Sofia segue.

## Regras que o código garante

- Só oferece horário livre, com antecedência mínima, e só marca depois de um resumo e do "sim" do paciente.
- Pede o nome completo de quem vai ser atendido, que pode ser outra pessoa, e mostra esse nome no resumo antes do "sim". Só chama o paciente pelo nome depois que ele diz; o nome do perfil do WhatsApp nunca é usado.
- Entende o médico pedido pelo nome ou sobrenome, aceita troca de médico no meio da conversa e avisa quando a clínica não tem aquele médico.
- Confere se o convênio cobre a especialidade antes de marcar.
- Não dá diagnóstico nem indica remédio.
- Em urgência, orienta ligar 192 e avisa a recepção. Em sofrimento emocional, indica o CVV (188).
- Diz que é uma assistente virtual quando perguntam.

## Como foi medido

60 conversas escritas como paciente escreve (sem acento, abreviado, com erro de digitação), mais 20 escritas depois, para medir sem viés. Nas 20 novas, a primeira rodada acertou 17 (85%). As falhas foram corrigidas e hoje todas passam.

A demonstração usa o motor por regras, que roda no navegador sem custo. Todos os dados são fictícios.
