# Fio · Central de atendimento

Projeto de estudo sobre atendimento de primeiro nível (N1) e transferência de uma conversa para uma pessoa. A base foi criada com apoio de IA a pedido de Thierry para a Gleyciana Quintanilha estudar e aprimorar. As futuras contribuições de cada pessoa devem aparecer no histórico do projeto.

![Fila de conversas, histórico e fonte da resposta](./preview-1366.png)

## Experimente a demonstração

O site estático usa HTML, CSS e JavaScript com módulos. O GitHub Pages pode servir a raiz do repositório diretamente. A demonstração usa quatro conversas fictícias, não envia mensagens e não exige chaves. O histórico volta aos dados iniciais ao recarregar a página.

Para executar no computador, instale Node.js 24 e rode os comandos na pasta do projeto. Acesse [Fio local](http://127.0.0.1:4332/) e encerre com Ctrl+C.

```sh
node --test
node server.mjs
```

1. Abra a conversa de Marina. O assistente respondeu sobre o prazo de entrega e encaminhou a pergunta sobre um pedido específico à fila.
2. Clique em **Fonte · Prazo de entrega** para conferir a resposta original. Pesquise outras perguntas na base.
3. Clique em **Assumir atendimento** e escreva uma resposta. Selecione **Simular cliente** e pergunte “Vocês aceitam Pix?”. A mensagem entra no histórico, mas o assistente fica em silêncio.
4. Clique em **Devolver à IA**, simule o cliente novamente e repita a pergunta. A resposta automática deve indicar a fonte **Formas de pagamento**.
5. Em **Configurar assistente**, altere o nome e o tom. A mudança vale para as respostas seguintes. Pergunte “Posso falar com uma pessoa?” para voltar à fila.

## Como funciona

- `engine.mjs` reúne as perguntas frequentes de uma loja fictícia. A busca normaliza acentos e compara palavras inteiras. Quando encontra mais de um assunto, nenhum assunto ou um pedido de ajuda humana, encaminha a conversa à fila.
- `app.js` apresenta as conversas, a busca e os controles. A simulação escolhe respostas prontas e ajusta a saudação pelo tom. Ela não executa um modelo de linguagem.
- `integration.mjs` implementa o modo opcional com Evolution API e um modelo compatível com Chat Completions. A busca na base seleciona o texto que acompanha a pergunta enviada ao modelo. Esse exemplo de geração com recuperação de informações (RAG) usa busca lexical, sem embeddings ou banco vetorial.
- `server.mjs` restringe a aplicação à máquina local, valida o webhook e separa rotas públicas de demonstração dos controles de integração.
- `atendimento.test.mjs` testa a recuperação de respostas, a transferência para uma pessoa, a rejeição de eventos repetidos e a comunicação simulada com os dois provedores.

## Integração opcional em ambiente de teste

O modo de integração exige um número autorizado já conectado a uma instância da Evolution API, um modelo e uma lista explícita de números de teste. Use somente dados fictícios. A mensagem do cliente e o trecho da FAQ são enviados ao provedor do modelo. O modelo pode errar mesmo quando a fonte é relevante. As chaves ficam no servidor.

1. Copie `.env.example` para `.env` no computador, preencha os valores fora do Git e altere `FIO_MODE` para `live`. Use o endereço da instância em `EVOLUTION_URL`, o nome em `EVOLUTION_INSTANCE` e sua chave em `EVOLUTION_API_KEY`. Para testes, o servidor aceita HTTP apenas em localhost e 127.0.0.1.
2. Informe em `TEST_NUMBERS` os números autorizados a conversar com o bot, com DDI e apenas dígitos, separados por vírgula. Gere um segredo exclusivo com pelo menos 32 caracteres para `WEBHOOK_SECRET`.
3. Configure `LLM_URL` com a URL completa de Chat Completions, `LLM_API_KEY` com a chave do provedor e `LLM_MODEL` com o identificador de um modelo habilitado. O exemplo prevê a Groq.
4. Rode `node --env-file=.env server.mjs`. Uma instância Evolution na própria máquina pode fazer chamadas para `http://127.0.0.1:4332/webhook`. Configure o evento `MESSAGES_UPSERT`, sem rotas por evento, com o cabeçalho `x-fio-token` igual ao segredo do webhook. O servidor exige a instância correta e um remetente autorizado. Um serviço remoto não alcança esse endereço local.
5. Envie uma mensagem de texto do número de teste para o número conectado. O painel começa vazio e mostra a conversa quando o evento chega. As respostas humanas usam a mesma instância, e o botão **Assumir atendimento** impede novas respostas automáticas naquela conversa.

O servidor ignora grupos, mensagens de saída, eventos duplicados e outros formatos de mensagem. Cada transferência altera a revisão da conversa. Uma resposta em geração perde a validade quando a pessoa assume o atendimento, mesmo que devolva o controle antes de o modelo terminar. Um envio já iniciado no provedor pode ser entregue. A fila e os identificadores de eventos ficam em memória e se perdem ao reiniciar. Esta versão de estudo é para uso local por uma pessoa. Não exponha o painel à internet.

## Próximo exercício

Adicione uma pergunta sobre garantia à base e crie testes para “O produto tem garantia?” e “Qual é o prazo de garantia?”. Explique como a segunda pergunta pode acionar dois assuntos e ajuste a regra para evitar uma resposta indevida. Registre o antes e o depois no histórico de alterações.

## Referências

- [Eventos da Evolution API](https://github.com/evolution-foundation/evolution-docs/blob/main/docs/02-Configuration/Webhooks.md)
- [Controlador de webhooks da Evolution API](https://github.com/evolution-foundation/evolution-api/blob/main/src/api/integrations/event/webhook/webhook.controller.ts)
- [Campos de envio de texto na Evolution API](https://github.com/evolution-foundation/evolution-api/blob/main/src/api/dto/sendMessage.dto.ts)
- [Compatibilidade da Groq com a API da OpenAI](https://console.groq.com/docs/openai)
