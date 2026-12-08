// Funil de clientes: follow-ups antes (orçamento sem resposta) e depois do serviço (cuidado, indicação, retorno).
import * as api from './api.js';

export const ETAPAS = {
  pre1: { fase: 'pre', dias: 2, titulo: 'Retorno do orçamento', dica: 'Sem pressão: só confirma que ele viu o orçamento e se abre para dúvidas.' },
  pre2: { fase: 'pre', dias: 7, titulo: 'Último lembrete', dica: 'Deixa a porta aberta e encerra o assunto com educação.' },
  pos0: { fase: 'pos', dias: 0, titulo: 'Agradecimento e avaliação', dica: 'Foto do móvel + avaliação no Google.' },
  pos1: { fase: 'pos', dias: 3, titulo: 'Está tudo certo com o móvel?', dica: 'Cuidado pós-venda: resolve qualquer ajuste antes de virar reclamação.' },
  pos2: { fase: 'pos', dias: 10, titulo: 'Pedido de indicação', dica: 'Quem já viu o resultado e gostou indica com mais facilidade.' },
  pos3: { fase: 'pos', dias: 60, titulo: 'Retorno', dica: 'Novo móvel, ajuste ou revisão de parafusos e puxadores.' },
};

const primeiro = (b) => b.cliente.trim().split(/\s+/)[0];
export function mensagem(etapa, b, S, agradecimento) {
  const c = primeiro(b), eu = S.nome || 'Montador';
  const assina = ['', 'Um abraço,', '*' + eu + '*'];
  const M = {
    pre1: ['Olá, ' + c + '! Tudo bem? 😊', '', 'Aqui é o ' + eu + ', da montagem de móveis. Passando só para saber se você conseguiu ver o orçamento que te enviei.', '', 'Se tiver qualquer dúvida sobre valor, prazo ou como funciona o serviço, é só me chamar.'].concat(assina),
    pre2: ['Olá, ' + c + '! Tudo bem?', '', 'Sei que a correria é grande, então só deixo meu orçamento por aqui caso você ainda precise do serviço. Se já resolveu de outra forma, sem problema nenhum, e obrigado pela atenção!', '', 'Se precisar de mim, é só chamar.'].concat(assina),
    pos1: ['Olá, ' + c + '! Tudo bem? 😊', '', 'Aqui é o ' + eu + '. Passando para saber se está tudo certo com o seu móvel: porta alinhada, sem folga ou rangido.', '', 'Se você notou qualquer detalhe, me avise que eu resolvo.'].concat(assina),
    pos2: ['Olá, ' + c + '! Que bom que ficou tudo certo. 🙌', '', 'Se você conhece alguém que também esteja precisando montar ou instalar móveis, pode me indicar. Fico muito grato pela confiança e cuido bem de quem vem por você.'].concat(assina),
    pos3: ['Olá, ' + c + '! Tudo bem?', '', 'Aqui é o ' + eu + '. Faz um tempo que montei o seu móvel. Se precisar montar outro, ajustar alguma coisa ou fazer uma revisão de parafusos e puxadores, é só me chamar.'].concat(assina),
  };
  return etapa === 'pos0' ? agradecimento(b) : M[etapa].join('\n');
}

const addDias = (ymd, n) => { const d = new Date(ymd + 'T12:00:00'); d.setDate(d.getDate() + n); return api.localDay(d.toISOString()); };
const diffDias = (a, b) => Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000);

// Tarefas calculadas a partir dos orçamentos; só as já registradas (feito/pulado) ficam fora.
export function tarefas(S, hoje) {
  const feitos = new Set(S.funil.map((f) => f.orcId + ':' + f.etapa));
  const out = [];
  S.budgets.forEach((b) => {
    if (b.status === 'enviado') ['pre1', 'pre2'].forEach((k) => out.push({ b, k, due: addDias(b.data, ETAPAS[k].dias) }));
    else if (b.status === 'concluido' && b.os && b.os.fim) {
      const base = api.localDay(new Date(b.os.fim).toISOString());
      ['pos0', 'pos1', 'pos2', 'pos3'].forEach((k) => out.push({ b, k, due: addDias(base, ETAPAS[k].dias) }));
    }
  });
  return out.filter((t) => !feitos.has(t.b.id + ':' + t.k)).map((t) => ({ ...t, atraso: diffDias(hoje, t.due) }))
    .sort((x, y) => x.due.localeCompare(y.due));
}
export const pendentesHoje = (S, hoje) => tarefas(S, hoje).filter((t) => t.atraso >= 0);

export function abrirZap(b, texto) {
  const dig = (b.tel || '').replace(/\D/g, '');
  if (dig.length < 10) return false;
  window.location.href = 'https://wa.me/' + (dig.length >= 12 && dig.slice(0, 2) === '55' ? dig : '55' + dig) + '?text=' + encodeURIComponent(texto);
  return true;
}

function quando(t, ctx) {
  if (t.atraso === 0) return '<span class="pill send">Hoje</span>';
  if (t.atraso > 0) return '<span class="pill no">' + (t.atraso === 1 ? '1 dia' : t.atraso + ' dias') + ' de atraso</span>';
  return '<span class="pill">em ' + (-t.atraso === 1 ? '1 dia' : -t.atraso + ' dias') + ' · ' + ctx.fmtDate(t.due) + '</span>';
}

function card(ctx, t, pronta) {
  const esc = ctx.esc, e = ETAPAS[t.k], id = t.b.id;
  return '<div class="card stack"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start;gap:10px"><div style="min-width:0"><b>' + esc(t.b.cliente) + '</b><div class="muted small">' + esc(e.titulo) + (t.b.bairro ? ' · ' + esc(ctx.curto(t.b.bairro)) : '') + '</div></div>' + quando(t, ctx) + '</div>' +
    (pronta ? '<p class="small muted" style="margin:0">' + esc(e.dica) + '</p><div class="small" style="white-space:pre-wrap;border-left:2px solid var(--line);padding-left:10px;max-height:120px;overflow:auto">' + esc(mensagem(t.k, t.b, ctx.S, ctx.agradecimento)) + '</div>' : '') +
    '<div class="row"><button class="btn sm" data-a="f-zap" data-id="' + id + '" data-k="' + t.k + '">Abrir WhatsApp</button>' +
    '<button class="btn ghost sm" data-a="f-feito" data-id="' + id + '" data-k="' + t.k + '">Já fiz</button>' +
    '<button class="btn ghost sm" data-a="f-pular" data-id="' + id + '" data-k="' + t.k + '">Pular</button></div></div>';
}

/* ---------- Kanban ---------- */
export const COLS = [
  { t: 'Orçamento enviado', sub: 'aguardando resposta' },
  { t: 'Em serviço', sub: 'aprovado' },
  { t: 'Entregue', sub: 'agradecer e pedir avaliação' },
  { t: 'Agradecido', sub: 'checar em 3 dias' },
  { t: 'Acompanhado', sub: 'pedir indicação em 10 dias' },
  { t: 'Indicação pedida', sub: 'retorno em 60 dias' },
  { t: 'Finalizado', sub: 'cliente atendido' },
  { t: 'Não fechou', sub: 'recusou o orçamento' },
];
const POS = ['pos0', 'pos1', 'pos2', 'pos3'];
export function colunaDe(S, b) {
  if (b.status === 'enviado') return 0;
  if (b.status === 'aprovado') return 1;
  if (b.status === 'recusado') return 7;
  if (b.status !== 'concluido') return -1;
  const ok = new Set(S.funil.filter((f) => f.orcId === b.id).map((f) => f.etapa));
  let n = 0; while (n < 4 && ok.has(POS[n])) n++;
  return 2 + n;
}

function kcard(ctx, b, col, prox) {
  const esc = ctx.esc, ex = prox[b.id];
  const pill = ex ? quando(ex, ctx) : '';
  return '<div class="kcard" data-card="' + b.id + '"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:8px;align-items:flex-start">' +
    '<b style="min-width:0;overflow-wrap:anywhere">' + esc(b.cliente) + '</b>' +
    (col >= 2 && col <= 6 ? '<span class="kgrip" data-grip="' + b.id + '" aria-label="Arrastar">⠿</span>' : '') + '</div>' +
    '<span class="muted small">' + esc(ctx.curto(b.bairro) || '—') + ' · ' + ctx.brl(b.cobrado) + '</span>' + pill +
    (ex ? '<button class="btn sm" style="margin-top:4px" data-a="f-zap" data-id="' + b.id + '" data-k="' + ex.k + '">' + esc(ETAPAS[ex.k].titulo) + '</button>' : '') + '</div>';
}

function kanban(ctx) {
  const S = ctx.S, hoje = ctx.dayStr(0), prox = {};
  tarefas(S, hoje).forEach((t) => { if (!prox[t.b.id]) prox[t.b.id] = t; });
  const cols = COLS.map(() => []);
  S.budgets.forEach((b) => { const c = colunaDe(S, b); if (c >= 0) cols[c].push(b); });
  return '<div class="kb" id="kb">' + COLS.map((c, i) => '<div class="kcol" data-col="' + i + '"><div class="khead"><b>' + c.t + '</b><span class="kcount">' + cols[i].length + '</span></div><span class="muted small" style="display:block;margin:-4px 0 8px">' + c.sub + '</span>' +
    (cols[i].length ? cols[i].map((b) => kcard(ctx, b, i, prox)).join('') : '<div class="kempty">vazio</div>') + '</div>').join('') + '</div>' +
    '<p class="small muted" style="margin:8px 0 0">Segure o ícone ⠿ do cartão e arraste para a etapa seguinte. Orçamento enviado, em serviço e não fechou mudam sozinhos conforme o orçamento.</p>';
}

async function mover(ctx, id, col) {
  const S = ctx.S, b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
  const de = colunaDe(S, b);
  if (col === de) return;
  if (col < 2 || col > 6 || de < 2 || de > 6) { ctx.toast('Essa etapa muda sozinha pela aba Orçamentos'); return; }
  const alvo = col - 2;
  try {
    if (alvo > de - 2) for (let i = de - 2; i < alvo; i++) { const f = await api.saveFunil(id, POS[i], 'feito'); S.funil = S.funil.filter((x) => !(x.orcId === id && x.etapa === POS[i])).concat(f); }
    else { const rem = POS.slice(alvo); await api.deleteFunil(id, rem); S.funil = S.funil.filter((x) => !(x.orcId === id && rem.indexOf(x.etapa) > -1)); }
  } catch (er) { ctx.toast('Não consegui mover. Tente de novo.'); }
  render(ctx); if (ctx.renderTop) ctx.renderTop();
}

let drag = null;
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest && e.target.closest('[data-grip]'); if (!g || !window.__funilCtx) return;
  const card = g.closest('[data-card]'), r = card.getBoundingClientRect();
  const ghost = card.cloneNode(true); ghost.classList.add('kghost');
  ghost.style.width = r.width + 'px'; ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
  document.body.appendChild(ghost); card.classList.add('kdrag');
  drag = { id: g.getAttribute('data-grip'), ghost, card, dx: e.clientX - r.left, dy: e.clientY - r.top, col: null };
  try { g.setPointerCapture(e.pointerId); } catch (er) { /* ok */ }
  e.preventDefault();
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.ghost.style.left = (e.clientX - drag.dx) + 'px'; drag.ghost.style.top = (e.clientY - drag.dy) + 'px';
  const kb = document.getElementById('kb');
  if (kb) { const kr = kb.getBoundingClientRect(); if (e.clientX > kr.right - 50) kb.scrollLeft += 14; else if (e.clientX < kr.left + 50) kb.scrollLeft -= 14; }
  drag.ghost.style.visibility = 'hidden';
  const el = document.elementFromPoint(e.clientX, e.clientY); drag.ghost.style.visibility = '';
  const col = el && el.closest ? el.closest('[data-col]') : null;
  document.querySelectorAll('.kcol.over').forEach((c) => c.classList.remove('over'));
  if (col) col.classList.add('over');
  drag.col = col ? +col.getAttribute('data-col') : null;
  e.preventDefault();
}, { passive: false });
function fimDrag() {
  if (!drag) return; const d = drag; drag = null;
  d.ghost.remove(); d.card.classList.remove('kdrag');
  document.querySelectorAll('.kcol.over').forEach((c) => c.classList.remove('over'));
  if (d.col != null) mover(window.__funilCtx, d.id, d.col);
}
document.addEventListener('pointerup', fimDrag);
document.addEventListener('pointercancel', () => { if (!drag) return; const d = drag; drag = null; d.ghost.remove(); d.card.classList.remove('kdrag'); });

export function render(ctx) {
  window.__funilCtx = ctx;
  const S = ctx.S, hoje = ctx.dayStr(0), todas = tarefas(S, hoje), vista = S.funilVista || 'kanban';
  const ja = todas.filter((t) => t.atraso >= 0), prox = todas.filter((t) => t.atraso < 0 && t.atraso >= -14);
  const feitos = S.funil.filter((f) => f.resultado === 'feito').length;
  ctx.$('#v-funil').innerHTML = '<h1>Funil de clientes</h1><p class="sub">Para você não perder contato nem oportunidade: antes do serviço, depois da entrega e na hora de pedir indicação.</p>' +
    '<div class="stats"><div><span class="num">' + ja.length + '</span><span class="t">para fazer agora</span></div><div><span class="num">' + prox.length + '</span><span class="t">nos próximos 14 dias</span></div><div><span class="num">' + feitos + '</span><span class="t">contatos feitos</span></div></div>' +
    '<div class="row" style="margin:14px 0 10px"><button class="chip' + (vista === 'kanban' ? ' on' : '') + '" data-a="f-vista" data-v="kanban">Quadro</button><button class="chip' + (vista === 'lista' ? ' on' : '') + '" data-a="f-vista" data-v="lista">Lista de tarefas</button></div>' +
    (vista === 'kanban' ? kanban(ctx) : '<h2>Fazer agora</h2>' + (ja.length ? '<div class="stack">' + ja.map((t) => card(ctx, t, true)).join('') + '</div>' : '<div class="card muted">Nada pendente. Quando um orçamento ficar sem resposta ou um serviço for encerrado, os contatos aparecem aqui no dia certo.</div>') +
    '<h2>Próximos</h2>' + (prox.length ? '<div class="stack">' + prox.map((t) => card(ctx, t, false)).join('') + '</div>' : '<div class="card muted">Nenhum contato programado para os próximos dias.</div>')) +
    '<h2>Como funciona</h2><div class="card small muted stack" style="gap:6px"><span><b>Antes:</b> orçamento enviado sem resposta, retorno em 2 dias e último lembrete em 7 dias.</span><span><b>Depois:</b> agradecimento e avaliação no dia, "está tudo certo?" em 3 dias, indicação em 10 dias e retorno em 60 dias.</span><span>Ao abrir o WhatsApp a etapa é marcada como feita. Se o orçamento for aprovado ou recusado, os lembretes antes do serviço somem sozinhos.</span></div>';
}

export async function click(a, t, ctx) {
  if (a === 'f-vista') { ctx.S.funilVista = t.getAttribute('data-v'); render(ctx); return true; }
  if (a !== 'f-zap' && a !== 'f-feito' && a !== 'f-pular') return false;
  const S = ctx.S, id = t.getAttribute('data-id'), k = t.getAttribute('data-k');
  const b = S.budgets.filter((x) => x.id === id)[0]; if (!b || !ETAPAS[k]) return true;
  const marca = async (res) => {
    try { const f = await api.saveFunil(id, k, res); S.funil = S.funil.filter((x) => !(x.orcId === id && x.etapa === k)).concat(f); }
    catch (er) { ctx.toast('Não consegui registrar. Tente de novo.'); return false; }
    return true;
  };
  if (a === 'f-zap') {
    if (!abrirZap.call(null, b, mensagem(k, b, S, ctx.agradecimento))) { ctx.toast('Cadastre o WhatsApp do cliente no orçamento'); return true; }
    marca('feito'); return true;
  }
  if (await marca(a === 'f-feito' ? 'feito' : 'pulado')) { render(ctx); ctx.renderTop && ctx.renderTop(); }
  return true;
}
