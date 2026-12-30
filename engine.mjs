export const faq = [
  {
    id: 'entrega', title: 'Prazo de entrega',
    answer: 'O prazo é de 3 a 5 dias úteis após a confirmação do pagamento.',
    keywords: ['entrega', 'prazo', 'chegar', 'chega', 'chegada', 'demora', 'dias']
  },
  {
    id: 'trocas', title: 'Trocas e devoluções',
    answer: 'Você pode solicitar a troca em até 30 dias após receber o pedido, com o produto sem uso.',
    keywords: ['trocar', 'troca', 'trocas', 'devolver', 'devolucao', 'devolucoes']
  },
  {
    id: 'pagamento', title: 'Formas de pagamento',
    answer: 'Aceitamos Pix e cartões de crédito ou débito.',
    keywords: ['pix', 'cartao', 'cartoes', 'pagar', 'pagamento', 'credito', 'debito']
  },
  {
    id: 'horario', title: 'Horário de atendimento',
    answer: 'A equipe atende de segunda a sexta, das 9h às 18h.',
    keywords: ['horario', 'horarios', 'aberto', 'aberta', 'funcionamento', 'abre', 'fecha']
  },
  {
    id: 'retirada', title: 'Retirada na loja',
    answer: 'Escolha a retirada na finalização da compra e aguarde a confirmação antes de ir à loja.',
    keywords: ['retirar', 'retirada', 'buscar', 'retire']
  }
];

export function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function retrieve(text) {
  const words = new Set(normalize(text).match(/[a-z0-9]+/g));
  const matches = faq.filter(item => item.keywords.some(word => words.has(word)));
  // Dois assuntos ou um pedido explícito de ajuda exigem atendimento humano.
  if (['humano', 'humana', 'atendente', 'pessoa', 'reclamacao', 'cancelar'].some(word => words.has(word))) {
    return null;
  }
  return matches.length === 1 ? matches[0] : null;
}

export function demoReply(source, bot) {
  const greeting = { acolhedor: 'Claro! ', direto: '', formal: 'Segue a informação. ' };
  return greeting[bot.tone] + source.answer;
}

export function pushMessage(thread, role, text, details = {}) {
  thread.messages.push({ role, text, at: Date.now(), ...details });
}

export function switchOwner(thread, owner) {
  if (thread.owner === owner) return;
  thread.owner = owner;
  thread.revision++;
  pushMessage(thread, 'event', owner === 'human' ? 'Atendimento assumido por você' : 'Atendimento devolvido à IA');
}

export function handToQueue(thread, reason) {
  if (thread.owner !== 'bot') return;
  thread.owner = 'waiting';
  thread.revision++;
  pushMessage(thread, 'event', reason);
}

export function simulate(thread, text, bot) {
  pushMessage(thread, 'client', text);
  if (thread.owner !== 'bot') return;
  const source = retrieve(text);
  if (!source) {
    handToQueue(thread, 'Aguardando uma pessoa para responder');
    return;
  }
  pushMessage(thread, 'bot', demoReply(source, bot), { author: bot.name, source: source.id });
}

export function emptyState() {
  return { bot: { name: 'Lia', tone: 'acolhedor', rules: '' }, threads: [] };
}

export function exampleState() {
  const state = emptyState();
  const examples = [
    ['Marina Luz', 'Oi! Qual é o prazo de entrega?', 'Pode me dizer se o meu pedido já saiu?'],
    ['Rafael Lima', 'Posso pagar com Pix?'],
    ['Bia Rocha', 'Eu queria falar com uma pessoa.', 'Obrigada por chamar. Como posso ajudar?'],
    ['Lucas Silva', 'Como funciona a retirada na loja?']
  ];
  examples.forEach(([name, first, next], index) => {
    const thread = { id: String(index + 1), name, owner: 'bot', revision: 0, messages: [] };
    simulate(thread, first, state.bot);
    if (index === 0) simulate(thread, next, state.bot);
    if (index === 2) {
      switchOwner(thread, 'human');
      pushMessage(thread, 'human', next);
    }
    thread.messages.forEach(message => { message.at -= (index + 1) * 240000; });
    state.threads.push(thread);
  });
  return state;
}
