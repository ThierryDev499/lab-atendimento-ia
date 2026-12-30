import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { exampleState, retrieve, simulate, switchOwner } from './engine.mjs';
import { configuration, createDesk, parseEvent, providers } from './integration.mjs';
import { createApp } from './server.mjs';

const env = {
  FIO_MODE: 'live', EVOLUTION_URL: 'http://127.0.0.1:8080', EVOLUTION_INSTANCE: 'teste',
  EVOLUTION_API_KEY: 'exemplo', WEBHOOK_SECRET: 'a'.repeat(32), TEST_NUMBERS: '000000000000',
  LLM_URL: 'https://example.invalid/v1/chat/completions', LLM_API_KEY: 'exemplo', LLM_MODEL: 'modelo-teste'
};
const config = configuration(env);
const message = { number: env.TEST_NUMBERS, id: 'm1', text: 'Vocês aceitam Pix?' };
const event = {
  instance: 'teste', event: 'messages.upsert',
  data: { key: { remoteJid: message.number + '@s.whatsapp.net', fromMe: false, id: message.id }, message: { conversation: message.text } }
};

test('a busca aceita acentos, evita ambiguidades e respeita pedidos de atendimento', () => {
  assert.equal(retrieve('Aceita cartão?').id, 'pagamento');
  assert.equal(retrieve('Prazo para troca?'), null);
  assert.equal(retrieve('Quero uma pessoa para falar sobre o Pix'), null);
  assert.equal(retrieve('Me passa o código de rastreio?'), null);
});

test('a simulação usa a fonte certa e pausa a resposta quando a pessoa assume', () => {
  const state = exampleState();
  const thread = state.threads[0];
  assert.equal(thread.owner, 'waiting');
  switchOwner(thread, 'human');
  simulate(thread, message.text, state.bot);
  assert.equal(thread.messages.at(-1).role, 'client');
  switchOwner(thread, 'bot');
  simulate(thread, message.text, { name: 'Nina', tone: 'direto' });
  assert.equal(thread.messages.at(-1).source, 'pagamento');
  assert.equal(thread.messages.at(-1).author, 'Nina');
});

test('a integração exige configuração explícita e filtra instância, grupos, remetentes e ecos', () => {
  assert.equal(configuration({}), null);
  assert.throws(() => configuration({ FIO_MODE: 'live' }));
  assert.deepEqual(parseEvent(event, config), message);
  assert.equal(parseEvent({ ...event, instance: 'outra' }, config), null);
  for (const change of [{ fromMe: true }, { remoteJid: '000000000000@g.us' }, { remoteJid: '111111111111@s.whatsapp.net' }]) {
    assert.equal(parseEvent({ ...event, data: { ...event.data, key: { ...event.data.key, ...change } } }, config), null);
  }
});

test('a transferência cancela respostas em preparo, mesmo após devolver o atendimento à IA', async () => {
  const sent = [];
  const result = Promise.withResolvers();
  const desk = createDesk({ generate: () => result.promise, send: async (...args) => sent.push(args) });
  assert.equal(desk.receive(message), true);
  assert.equal(desk.receive(message), false);
  await Promise.resolve();
  const thread = desk.state.threads[0];
  const start = { id: thread.id, revision: 0, owner: 'human' };
  assert.equal(await desk.act('handoff', start), true);
  desk.receive({ ...message, id: 'm2' });
  assert.equal(await desk.act('message', { ...start, text: 'Texto desatualizado' }), false);
  await desk.act('message', { id: thread.id, revision: 1, text: 'Vou conferir.' });
  await desk.act('handoff', { id: thread.id, revision: 1, owner: 'bot' });
  result.resolve('Resposta antiga');
  await desk.idle();
  assert.deepEqual(sent, [[thread.id, 'Vou conferir.']]);
  desk.receive({ ...message, id: 'm3' });
  await desk.idle();
  assert.equal(sent.length, 2);
  assert.equal(thread.messages.at(-1).source, 'pagamento');
});

test('se o modelo falhar, a fila humana recebe o caso e evita novos envios automáticos', async () => {
  const calls = [];
  const desk = createDesk({ generate: async () => { throw new Error('indisponível'); }, send: async (...args) => calls.push(args) });
  desk.receive(message);
  desk.receive({ ...message, id: 'm2' });
  await desk.idle();
  assert.equal(desk.state.threads[0].owner, 'waiting');
  assert.equal(calls.length, 0);
});

test('os dois provedores recebem os parâmetros esperados por meio de um transporte simulado', async () => {
  const requests = [];
  const api = providers(config, async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body), headers: options.headers });
    return Response.json({ choices: [{ message: { content: 'Sim, aceitamos Pix.' } }] });
  });
  const desk = createDesk(api);
  desk.receive(message);
  await desk.idle();
  assert.equal(requests[0].url, config.llm);
  assert.equal(requests[0].headers.Authorization, 'Bearer exemplo');
  assert.match(requests[0].body.messages[0].content, /Aceitamos Pix/);
  assert.equal(requests[1].url, config.url);
  assert.equal(requests[1].headers.apikey, config.apiKey);
  assert.deepEqual(requests[1].body, { number: message.number, text: 'Sim, aceitamos Pix.' });
});

test('o servidor só aceita o webhook autenticado e não expõe credenciais', async t => {
  const app = createApp(config, { generate: async () => 'Sim.', send: async () => {} });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + app.address().port;
  const post = (path, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(event)
  });
  assert.equal((await post('/webhook')).status, 401);
  assert.equal((await post('/webhook', { 'x-fio-token': 'x'.repeat(32) })).status, 401);
  assert.equal((await post('/api/identity', { origin: 'https://example.invalid' })).status, 403);
  const token = { 'x-fio-token': env.WEBHOOK_SECRET };
  assert.equal((await (await post('/webhook', token)).json()).accepted, true);
  assert.equal((await (await post('/webhook', token)).json()).accepted, false);
  const state = await (await fetch(base + '/api/state')).text();
  assert.equal(JSON.parse(state).threads.length, 1);
  assert.ok(!state.includes(env.WEBHOOK_SECRET) && !state.includes(env.LLM_API_KEY));
  assert.equal((await fetch(base + '/.env')).status, 404);
});
