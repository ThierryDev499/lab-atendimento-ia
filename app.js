import { exampleState, faq, normalize, pushMessage, simulate, switchOwner } from './engine.mjs';

const element = id => document.getElementById(id);
const localServer = document.querySelector('meta[name="fio-server"]') !== null;
const filters = document.querySelectorAll('[data-filter]');
const dialog = element('dialog');
const roleLabel = { bot: 'IA', human: 'Assumida', waiting: 'Na fila' };
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
let state = exampleState();
let active = state.threads[0].id;
let filter = 'all';
let asClient = false;
let busy = false;
let timer;
let generation = 0;

function selected() {
  return state.threads.find(thread => thread.id === active);
}

function renderQueue() {
  const term = normalize(element('search').value.trim());
  const visible = state.threads.filter(thread => {
    if (filter !== 'all' && thread.owner !== filter) return false;
    return normalize(thread.name).includes(term) || thread.messages.some(msg => normalize(msg.text).includes(term));
  });
  element('count').textContent = visible.length;
  const list = element('threads');
  list.replaceChildren();
  if (!visible.length) list.textContent = 'Nenhuma conversa neste filtro.';
  for (const thread of visible) {
    const button = element('thread').content.firstElementChild.cloneNode(true);
    button.setAttribute('aria-pressed', thread.id === active);
    button.dataset.owner = thread.owner;
    button.querySelector('.portrait').textContent = thread.name[0];
    button.querySelector('strong').textContent = thread.name;
    button.querySelector('.flag').textContent = roleLabel[thread.owner];
    const last = thread.messages.at(-1);
    button.querySelector('.preview').textContent = last.text;
    button.querySelector('time').textContent = time.format(last.at);
    button.addEventListener('click', () => {
      if (busy) return;
      element('message').value = '';
      element('notice').textContent = '';
      active = thread.id;
      asClient = false;
      document.body.classList.add('chat-open');
      render();
    });
    list.append(button);
  }
}

function renderKnowledge() {
  const term = normalize(element('faq-search').value.trim());
  const list = element('faq');
  list.replaceChildren();
  for (const source of faq) {
    if (!normalize(source.title + ' ' + source.answer).includes(term)) continue;
    const article = document.createElement('details');
    article.id = 'source-' + source.id;
    const title = document.createElement('summary');
    title.textContent = source.title;
    const description = document.createElement('p');
    description.textContent = source.answer;
    article.append(title, description);
    list.append(article);
  }
  if (!list.children.length) list.textContent = 'Nenhuma resposta encontrada.';
}

function showSource(id) {
  element('faq-search').value = '';
  renderKnowledge();
  const article = element('source-' + id);
  article.open = true;
  article.scrollIntoView({ block: 'nearest' });
  article.querySelector('summary').focus({ preventScroll: true });
}

function renderChat() {
  const thread = selected();
  const box = element('messages');
  const composer = element('compose');
  element('handoff').hidden = !thread;
  element('avatar').hidden = !thread;
  element('simulate').hidden = localServer || !thread;
  composer.hidden = !thread;
  box.replaceChildren();
  if (!thread) {
    element('contact').textContent = 'Selecione uma conversa';
    element('sender').textContent = '';
    element('owner').textContent = '';
    box.textContent = 'A fila aparecerá quando o primeiro cliente enviar uma mensagem.';
    return;
  }
  const human = thread.owner === 'human';
  element('avatar').textContent = thread.name[0];
  element('contact').textContent = thread.name;
  element('owner').dataset.owner = thread.owner;
  element('owner').textContent = { human: 'Você está atendendo', waiting: 'Aguardando atendimento', bot: state.bot.name + ' · IA ativa' }[thread.owner];
  element('handoff').textContent = human ? 'Devolver à IA' : 'Assumir atendimento';
  element('handoff').disabled = busy;
  for (const message of thread.messages) {
    const article = element('bubble').content.firstElementChild.cloneNode(true);
    article.dataset.role = message.role;
    article.querySelector('.author').textContent = {
      client: thread.name, human: 'Você', bot: message.author, event: ''
    }[message.role];
    article.querySelector('p').textContent = message.text;
    article.querySelector('time').textContent = time.format(message.at);
    if (message.source) {
      const source = faq.find(item => item.id === message.source);
      const link = document.createElement('button');
      link.className = 'text-button';
      link.textContent = 'Fonte · ' + source.title;
      link.addEventListener('click', () => showSource(source.id));
      article.append(link);
    }
    box.append(article);
  }
  box.scrollTop = box.scrollHeight;
  element('simulate').textContent = asClient ? 'Voltar ao atendimento' : 'Simular cliente';
  element('sender').textContent = asClient ? 'Mensagem de ' + thread.name : 'Resposta da equipe';
  element('message').placeholder = asClient ? 'Ex.: Vocês aceitam Pix?' : human ? 'Escreva sua resposta' : 'Assuma o atendimento para responder';
  element('message').disabled = busy || (!asClient && !human);
  element('send').disabled = element('message').disabled;
}

function render() {
  renderQueue();
  renderChat();
}

async function request(path, data) {
  const options = data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {};
  const response = await fetch('./api/' + path, { ...options, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Não foi possível concluir a ação.');
  return response.json();
}

async function refresh() {
  if (busy || dialog.open) return;
  const current = generation;
  try {
    const next = await request('state');
    if (!busy && current === generation && !dialog.open && JSON.stringify(next) !== JSON.stringify(state)) {
      state = next;
      if (!selected()) active = state.threads[0]?.id;
      render();
    }
  } catch {
    element('notice').textContent = 'Sem conexão com o servidor local. Aguarde a próxima atualização.';
  }
}

async function update(path, data, localAction) {
  if (busy) return false;
  clearTimeout(timer);
  generation++;
  busy = true;
  element('handoff').disabled = true;
  element('send').disabled = true;
  element('notice').textContent = '';
  try {
    if (localServer) {
      state = await request(path, data);
    } else {
      localAction();
    }
    return true;
  } catch {
    element('notice').textContent = 'A operação falhou. Confira a conversa antes de tentar de novo.';
    return false;
  } finally {
    busy = false;
    render();
    if (localServer) timer = setTimeout(poll, 3000);
  }
}

async function poll() {
  const current = generation;
  await refresh();
  if (!busy && generation === current) timer = setTimeout(poll, 3000);
}

filters.forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  filters.forEach(item => item.setAttribute('aria-pressed', item === button));
  renderQueue();
}));
element('search').addEventListener('input', renderQueue);
element('faq-search').addEventListener('input', renderKnowledge);
element('back').addEventListener('click', () => document.body.classList.remove('chat-open'));
element('simulate').addEventListener('click', () => {
  asClient = !asClient;
  element('message').value = '';
  renderChat();
  element('message').focus();
});
element('handoff').addEventListener('click', async () => {
  const thread = selected();
  const owner = thread.owner === 'human' ? 'bot' : 'human';
  if (await update('handoff', { id: active, owner, revision: thread.revision }, () => switchOwner(thread, owner))) {
    asClient = false;
    element('message').value = '';
    renderChat();
  }
});
element('compose').addEventListener('submit', async event => {
  event.preventDefault();
  const text = element('message').value.trim();
  const thread = selected();
  if (!text || (!asClient && thread.owner !== 'human')) return;
  const sent = await update('message', { id: active, text, revision: thread.revision }, () => {
    if (asClient) simulate(thread, text, state.bot);
    else pushMessage(thread, 'human', text);
  });
  if (sent) element('message').value = '';
  element('message').focus();
});
element('settings').addEventListener('click', () => {
  element('bot-name').value = state.bot.name;
  element('tone').value = state.bot.tone;
  element('rules').value = state.bot.rules;
  element('rules').closest('label').hidden = !localServer;
  element('settings-note').textContent = localServer
    ? 'As orientações valem apenas para respostas futuras. Não inclua dados pessoais.'
    : 'Nesta simulação, o nome e o tom alteram as próximas respostas.';
  dialog.showModal();
});
element('cancel').addEventListener('click', () => dialog.close());
element('identity').addEventListener('submit', async event => {
  event.preventDefault();
  const bot = { name: element('bot-name').value.trim(), tone: element('tone').value, rules: element('rules').value.trim() };
  if (!bot.name) return;
  if (await update('identity', bot, () => { state.bot = bot; })) dialog.close();
  else element('settings-note').textContent = 'Não foi possível salvar. Tente novamente.';
});

renderKnowledge();
if (localServer) {
  state = { bot: { name: 'Lia', tone: 'acolhedor', rules: '' }, threads: [] };
  active = null;
  element('mode').textContent = 'Integração de teste';
  element('knowledge-hint').textContent = 'O modelo recebe a pergunta e o texto da fonte selecionada nesta base.';
  element('explain').textContent = 'Use somente dados de teste. O histórico fica na memória do servidor.';
  poll();
}
render();
