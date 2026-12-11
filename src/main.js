import './style.css';
const RECOVERY = /type=recovery/.test(window.location.hash);
import { supabase } from './supabase.js';
import * as api from './api.js';
import { gerarPDF } from './pdf.js';
import * as tabelaMod from './tabela.js';
import * as caixaMod from './caixa.js';
import * as agendaMod from './agenda.js';
import * as promptsMod from './prompts.js';
import * as comprasMod from './compras.js';
import * as habMod from './habilidades.js';
import * as funilMod from './funil.js';
import * as avisosMod from './avisos.js';

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
const fh = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? h + 'h ' + String(r).padStart(2, '0') + 'min' : h + 'h') : r + 'min'; };
const clock = (ms) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':'); };
const round5 = (n) => Math.max(0, Math.round(n / 5) * 5);

const MOTIVOS = ['Preço alto', 'Sem disponibilidade de data', 'Escolheu outro montador', 'Desistiu da compra', 'Sem resposta do cliente', 'Vai montar sozinho', 'Outro motivo'];
const TEMAS = [
  ['artifex', 'Artifex', ['#0f100f', '#d6c3aa', '#b87a3c']],
  ['azul', 'Grafite azul', ['#0d1115', '#a9c4dc', '#4d84b6']],
  ['floresta', 'Floresta', ['#0d110e', '#b9cfae', '#6c9856']],
  ['vinho', 'Vinho', ['#120d0f', '#dcb6bf', '#b0505f']],
  ['marfim', 'Marfim (claro)', ['#f5f1e9', '#8a6a3c', '#a8692a']],
];
function aplicaTema(id) {
  if (!TEMAS.some((t) => t[0] === id)) id = 'artifex';
  document.documentElement.setAttribute('data-tema', id);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', TEMAS.filter((t) => t[0] === id)[0][2][0]);
  try { localStorage.setItem('tema', id); } catch (e) { /* sem armazenamento local */ }
  return id;
}
try { aplicaTema(localStorage.getItem('tema') || 'artifex'); } catch (e) { aplicaTema('artifex'); }
const TIPOS = ['Montagem', 'Desmontagem e montagem', 'Instalação'];
const TOOLS = ['Parafusadeira', 'Furadeira', 'Jogo de chaves', 'Martelo de borracha', 'Trena', 'Nível', 'Esquadro', 'Fita crepe'];
const GARGALOS = ['Desembalar', 'Organizar peças', 'Erro de montagem', 'Peça faltando ou com defeito', 'Retrabalho', 'Celular', 'Deslocamento', 'Falta de ferramenta'];

function dayStr(add) { const d = new Date(); d.setDate(d.getDate() + add); return api.localDay(d.toISOString()); }
const curto = (a) => { const t = String(a || '').replace(/\s+/g, ' ').trim(); return t.length > 38 ? t.slice(0, 36) + '…' : t; };
const mapsUrl = (a) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(String(a).replace(/\s+/g, ' ').trim());
function mensagemZap(b, link) {
  const primeiro = b.cliente.trim().split(/\s+/)[0];
  const mv = (i) => i.nome + ' (' + i.tipo.toLowerCase() + ')';
  const moveis = b.itens.length === 1 ? ['🧰*Móvel:* ' + mv(b.itens[0])] : ['🧰*Móveis:*'].concat(b.itens.map((i) => '• ' + mv(i)));
  const final = b.valorOriginal != null && (b.extras || []).some((e) => e.peca);
  return ['*Olá, ' + primeiro + '! Segue o orçamento ' + (final ? 'final ' : '') + 'Nº ' + String(b.n).padStart(4, '0') + (S.nome ? ' - ' + S.nome : '') + ' 😉👇*', '']
    .concat(moveis)
    .concat((b.extras && b.extras.length) ? ['', final ? '➕*Peças e itens adicionais:*' : '➕*Adicionais:*'].concat(b.extras.map((e) => '• ' + e.nome + ': ' + brl(e.valor))) : [])
    .concat(['', '💰*Valor Total:* ' + brl(b.cobrado), '', '*⏱️Previsão de Execução:* ' + fh(totalMin(b.itens)), ''].concat(final ? [] : ['*Validade deste Orçamento: 7 dias*', '']).concat([ final ? '_Orçamento final completo em PDF:_' : '_Orçamento completo em PDF:_']))
    .concat(link ? [link] : [])
    .join('\n');
}
const nomeArquivo = (b) => 'Orcamento-' + String(b.n).padStart(4, '0') + '-' + b.cliente.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') + '.pdf';
function prepararPDF(b) {
  if (!b._pdf) b._pdf = ensureFoto(b).then(() => gerarPDF({ b, nome: S.nome, logo: S.logo, foto: b.fotoData })).catch((e) => { b._pdf = null; throw e; });
  return b._pdf;
}
const BOOT_HTML = '<div class="bootbox"><img class="bootlogo" src="/icon-192.png" width="112" height="112" alt="Painel do Montador"><span>Carregando…</span></div>';
const emptyDraft = () => ({ cliente: '', tel: '', bairro: '', itens: [], cobrado: null, extras: [] });
const extrasTot = (b) => (b.extras || []).reduce((x, e) => x + (e.valor || 0), 0);
const maoObra = (b) => b.cobrado - extrasTot(b);
const r2 = (n) => Math.round(n * 100) / 100;
const blank = () => ({ uid: null, email: '', tema: 'artifex', logo: null, logoPath: null, nome: '', meta: 4000, custos: 0, dias: 12, hdia: 6, budgets: [], tabela: [], lanc: [], catalogo: [], linkAval: '', gForm: { desc: '', cat: 'Alimentação' }, catOpen: false, prompts: [], compras: [], habilidades: [], funil: [], disp: {}, draft: emptyDraft(), osId: null });
let S = blank();

/* ---------- utilidades ---------- */
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
// Grava em segundo plano; avisa se falhar
function bg(p) { Promise.resolve(p).catch(() => toast('Não salvou. Verifique a internet.')); }
let profTimer = null;
function saveProfileSoon(v) { clearTimeout(profTimer); profTimer = setTimeout(() => bg(api.saveProfile(S.uid, v)), 600); }
function saveAllProfile() { saveProfileSoon({ nome: S.nome, meta: S.meta, custos: S.custos, dias: S.dias, hdia: S.hdia, linkAval: S.linkAval }); }

const ICON = {
  inicio: '<svg viewBox="0 0 24 24"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
  orcamentos: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/></svg>',
  agenda: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  caixa: '<svg viewBox="0 0 24 24"><path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7l11-3v3M16 14h2"/></svg>',
  mais: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>',
};
const UPLOAD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14"/></svg>';
const TABS = [['inicio', 'Início'], ['orcamentos', 'Orçamentos'], ['agenda', 'Agenda'], ['caixa', 'Caixa'], ['mais', 'Mais']];
$('#tabs').innerHTML = TABS.map((t) => '<a href="#' + t[0] + '" data-t="' + t[0] + '">' + ICON[t[0]] + t[1] + '</a>').join('');

function fileToData(file, max, mime, q, cb) {
  const fr = new FileReader();
  fr.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d');
      if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(im, 0, 0, c.width, c.height);
      cb(c.toDataURL(mime, q));
    };
    im.onerror = () => toast('Não consegui abrir essa imagem');
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
}
// Deixa a logo redonda: corta o fundo (cor dos cantos) e recorta um círculo com cantos transparentes
function circleLogo(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => {
      try {
        const w = im.naturalWidth, h = im.naturalHeight, c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0);
        const d = x.getImageData(0, 0, w, h).data;
        const px = (i, j) => { const k = (j * w + i) * 4; return [d[k], d[k + 1], d[k + 2]]; };
        const cs = [px(1, 1), px(w - 2, 1), px(1, h - 2), px(w - 2, h - 2)];
        const bgc = [0, 1, 2].map((n) => cs.reduce((s, p) => s + p[n], 0) / 4);
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 4;
            if (d[k + 3] < 10) continue;
            const df = Math.max(Math.abs(d[k] - bgc[0]), Math.abs(d[k + 1] - bgc[1]), Math.abs(d[k + 2] - bgc[2]));
            if (df > 48) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
          }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
        const side = Math.max(x1 - x0 + 1, y1 - y0 + 1), cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
        const sz = Math.min(512, Math.round(side));
        const out = document.createElement('canvas'); out.width = out.height = sz;
        const o = out.getContext('2d');
        o.beginPath(); o.arc(sz / 2, sz / 2, sz / 2 - 0.5, 0, Math.PI * 2); o.closePath(); o.clip();
        o.drawImage(c, cx - side / 2, cy - side / 2, side, side, 0, 0, sz, sz);
        res(out.toDataURL('image/png'));
      } catch (e) { res(src); }
    };
    im.onerror = () => res(src);
    im.src = src;
  });
}
const logoHTML = (big) => (S.logo ? '<img src="' + S.logo + '" alt="Sua logo">' : big ? UPLOAD + '<span>Sua logo aqui</span>' : UPLOAD);

/* ---------- cálculos ---------- */
const hourly = () => { const h = S.dias * S.hdia; return h > 0 ? (S.meta + S.custos) / h : 0; };
const status = (b) => b.status;
const totalMin = (it) => it.reduce((s, i) => s + (+i.min || 0), 0);
const elapsed = (i) => i.real + (i.running ? Date.now() - i.since : 0);
const realMin = (os) => os.itens.reduce((s, i) => s + elapsed(i), 0) / 60000;
function avgReal(nome) {
  const v = [];
  S.budgets.forEach((b) => { if (b.os && b.os.fim) b.os.itens.forEach((i) => { if (i.nome === nome && i.done) v.push(i.real / 60000); }); });
  return v.length ? round5(v.reduce((a, b) => a + b, 0) / v.length) : null;
}
function results() {
  const done = S.budgets.filter((b) => b.os && b.os.fim);
  const rates = done.map((b) => maoObra(b) / (realMin(b.os) / 60)).filter(isFinite);
  const cnt = {};
  done.forEach((b) => b.os.gargalos.forEach((g) => { cnt[g] = (cnt[g] || 0) + 1; }));
  return { done, avg: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null, cnt };
}
function renderTop() {
  $('#topLogo').innerHTML = logoHTML(false);
  $('#topName').textContent = S.nome || 'Seu nome ou empresa';
  $('#topRate').textContent = brl(hourly()) + '/h';
  renderBanner();
}
function runInfo() {
  for (const b of S.budgets) if (b.os && !b.os.fim) for (const i of b.os.itens) if (i.running) return { b, i };
  return null;
}
function renderBanner() {
  const el = $('#runBanner'); if (!el) return;
  const r = runInfo();
  if (!r || location.hash === '#servico') { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = '<button class="runban" data-a="openos" data-id="' + r.b.id + '"><span class="live"></span><span class="rn2"><b>' + esc(r.i.nome) + '</b> · ' + esc(r.b.cliente) + '</span><span class="clock" data-rb>' + clock(elapsed(r.i)) + '</span></button>';
}
const fmtDate = (s) => { if (!s) return ''; const p = s.split('-'); return p[2] + '/' + p[1]; };

/* ---------- não fechados ---------- */
function perdidos() {
  const list = S.budgets.filter((b) => b.status === 'recusado');
  const total = list.reduce((x, b) => x + b.cobrado, 0), por = {};
  list.forEach((b) => { (b.motivos.length ? b.motivos : ['Motivo não informado']).forEach((m) => { por[m] = por[m] || { n: 0, v: 0 }; por[m].n++; por[m].v += b.cobrado; }); });
  const decididos = S.budgets.filter((b) => b.status !== 'enviado').length;
  return { list, total, por, taxa: decididos ? Math.round((decididos - list.length) / decididos * 100) : null, decididos };
}
function perdidosHTML(full) {
  const P = perdidos();
  if (!P.list.length) return '<div class="card muted">Nenhum orçamento recusado até agora.</div>';
  const keys = Object.keys(P.por).sort((a, b) => P.por[b].v - P.por[a].v), max = P.por[keys[0]].v || 1;
  return '<div class="card loss"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-end"><div><span class="lbl" style="margin:0">Não fechou</span><div class="num lossv">' + brl(P.total) + '</div></div><div style="text-align:right" class="muted small">' + P.list.length + ' orçamento' + (P.list.length > 1 ? 's' : '') + (P.taxa != null ? '<br>' + P.taxa + '% de fechamento' : '') + '</div></div>' +
    (full ? '<div style="margin-top:14px">' + keys.map((k) => '<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span class="small">' + esc(k) + '</span><span class="muted small">' + P.por[k].n + 'x · ' + brl(P.por[k].v) + '</span></div><div class="bar loss-bar"><i style="width:' + (P.por[k].v / max * 100) + '%"></i></div></div>').join('') + '<p class="small muted" style="margin:6px 0 0">Um orçamento com mais de um motivo conta em cada um deles.</p></div>' : '') + '</div>';
}
function showRecusa(id) {
  const b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
  S.rz = { id, motivos: b.motivos.slice(), obs: b.obsRecusa };
  const el = $('#sheet'); el.hidden = false; el.dataset.id = id;
  el.innerHTML = '<div class="sheet-wrap" data-a="fechar"><div class="sheet" data-stop><div class="bd" style="padding-top:22px">' +
    '<h2 style="margin-top:0">Por que não fechou?</h2><p class="small muted" style="margin:0 0 12px">' + esc(b.cliente) + ' · ' + brl(b.cobrado) + '. Marque o motivo que você sabe ou suspeita. Pode marcar mais de um.</p>' +
    '<div class="row">' + MOTIVOS.map((m) => '<button class="chip' + (S.rz.motivos.indexOf(m) > -1 ? ' on' : '') + '" data-a="rz-chip" data-g="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div>' +
    '<label class="field" style="margin-top:14px"><span class="lbl">Observação (opcional)</span><input class="in" id="rz-obs" value="' + esc(b.obsRecusa) + '" placeholder="Ex.: achou caro, achou outro por R$ 120"></label>' +
    '<div class="stack" style="margin-top:14px"><button class="btn block no" data-a="rz-ok">Marcar como não fechou</button><button class="btn ghost block" data-a="fechar">Cancelar</button></div></div></div></div>';
}

/* ---------- INÍCIO ---------- */
function funilAviso() {
  const n = funilMod.pendentesHoje(S, dayStr(0)).length; if (!n) return '';
  return '<button class="card linkrow" style="margin-top:14px;border-color:var(--bronze)" data-a="goto" data-v="funil"><span style="min-width:0;flex:1"><b>' + n + (n === 1 ? ' contato de cliente para fazer' : ' contatos de clientes para fazer') + '</b><span class="muted small" style="display:block">Retornos, agradecimentos e pedidos de indicação com mensagem pronta</span></span><span class="muted" style="font-size:22px">›</span></button>';
}
function renderInicio() {
  const R = results();
  const env = S.budgets.filter((b) => status(b) === 'enviado').length;
  const ag = S.budgets.filter((b) => status(b) === 'aprovado');
  const prox = ag.slice().sort((a, b) => (a.os.data || '9').localeCompare(b.os.data || '9'))[0];
  let max = 0; Object.keys(R.cnt).forEach((k) => { max = Math.max(max, R.cnt[k]); });
  const rows = Object.keys(R.cnt).sort((a, b) => R.cnt[b] - R.cnt[a]).map((g) =>
    '<div style="margin-bottom:12px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>' + esc(g) + '</span><span class="muted small">' + R.cnt[g] + 'x</span></div><div class="bar"><i style="width:' + (R.cnt[g] / max * 100) + '%"></i></div></div>').join('');
  const avg = R.avg == null ? '—' : brl(R.avg);
  const diff = R.avg == null ? '' : (R.avg >= hourly() ? 'acima' : 'abaixo') + ' da sua meta de ' + brl(hourly());
  $('#v-inicio').innerHTML =
    '<h1>Seu dia de trabalho</h1><p class="sub">Orçamentos em andamento, próximo serviço e onde o tempo está indo.</p>' +
    '<div class="row"><button class="btn sm" data-a="goto" data-v="orcar">+ Novo orçamento</button><button class="btn ghost sm" data-a="goto" data-v="caixa">Lançar gasto</button></div>' +
    '<div class="stats"><div><span class="num">' + env + '</span><span class="t">aguardando resposta</span></div><div><span class="num">' + ag.length + '</span><span class="t">serviços agendados</span></div><div><span class="num">' + avg + '</span><span class="t">valor/h real médio</span></div></div>' +
    (diff ? '<p class="small muted" style="margin:6px 0 0">Média dos serviços concluídos: ' + diff + '.</p>' : '') +
    funilAviso() +
    '<h2>Próximo serviço</h2>' +
    (prox ? '<div class="card stack"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div style="min-width:0"><b>' + esc(prox.cliente) + '</b><div class="muted small">' + esc(curto(prox.bairro)) + ' · ' + prox.os.itens.length + ' serviços · previsto ' + fh(totalMin(prox.itens)) + '</div></div><span class="pill app">' + fmtDate(prox.os.data) + '</span></div><button class="btn" data-a="openos" data-id="' + prox.id + '">Abrir ordem de serviço</button></div>'
      : '<div class="card muted">Nenhum serviço agendado. Aprove um orçamento para gerar a ordem de serviço.</div>') +
    '<h2>Orçamentos não fechados</h2>' + perdidosHTML(true) +
    '<h2>Onde você perde tempo</h2>' +
    (rows ? '<div class="card">' + rows + '</div>' : '<div class="card muted">Conclua um serviço e marque os gargalos para ver o padrão aparecer aqui.</div>');
}

/* ---------- MAIS ---------- */
const ICONES = {
  valor: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  tabela: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
  compras: '<path d="M6 8h12l-1 11H7L6 8z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
  funil: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  habilidades: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8"/>',
  prompts: '<path d="M5 6h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/><path d="M8.5 10h7M8.5 13h4"/>',
};
function linkCard(v, titulo, sub) {
  return '<button class="card linkrow" data-a="goto" data-v="' + v + '"><span class="lkico"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONES[v] || '') + '</svg></span><span style="min-width:0;flex:1"><b>' + titulo + '</b><span class="muted small" style="display:block">' + sub + '</span></span><span class="muted" style="font-size:22px">›</span></button>';
}
function renderMais() { renderMais0(); avisosMod.pintar(ctx); }
function renderMais0() {
  $('#v-mais').innerHTML =
    '<h1>Mais</h1><p class="sub">Ajustes e ferramentas de apoio.</p>' +
    '<div class="stack">' + linkCard('valor', 'Valor-hora', 'Quanto você precisa cobrar por hora') + linkCard('tabela', 'Tabela de referência', 'Preços médios do mercado por móvel') + linkCard('compras', 'Compras e investimentos', 'Ferramentas, insumos e quanto de capital preciso') + linkCard('funil', 'Funil de clientes', 'Follow-ups, avaliação, indicação e retorno') + linkCard('habilidades', 'Habilidades', 'Pontos fracos para estudar, com links de aulas') + linkCard('prompts', 'Prompts', 'Textos prontos para copiar e usar na sua IA') + '</div>' +
    '<h2>Sua marca</h2>' +
    '<div class="card row" style="flex-wrap:nowrap;align-items:center"><button class="slot big" data-a="logo" aria-label="Enviar sua logo">' + logoHTML(true) + '</button><label class="field" style="flex:1"><span class="lbl">Nome no orçamento</span><input class="in" id="nome" value="' + esc(S.nome) + '" placeholder="Seu nome ou empresa"></label></div>' +
    '<p class="small muted" style="margin:8px 2px 0">A logo e o nome aparecem no cabeçalho e no PDF do orçamento.</p>' +
    '<div class="card stack" style="margin-top:10px"><label class="field"><span class="lbl">Link de avaliação no Google</span><input class="in" id="linkaval" inputmode="url" value="' + esc(S.linkAval) + '" placeholder="Cole o link para pedir avaliações"></label>' +
    '<p class="small muted" style="margin:0">Vai junto na mensagem de agradecimento ao finalizar um serviço. No Google Perfil da Empresa, use a opção "Pedir avaliações" para copiar esse link.</p></div>' +
    '<h2>Avisos no celular</h2>' + avisosMod.caixa() +
    '<h2>Aparência</h2><div class="tema-grid">' + TEMAS.map((t) => '<button class="tema' + (S.tema === t[0] ? ' on' : '') + '" data-a="tema" data-t="' + t[0] + '" aria-label="Tema ' + t[1] + '"><span class="sw">' + t[2].map((c) => '<i style="background:' + c + '"></i>').join('') + '</span><b>' + t[1] + '</b>' + (S.tema === t[0] ? '<span class="ck">✓</span>' : '') + '</button>').join('') + '</div>' +
    '<p class="small muted" style="margin:8px 2px 0">O tema vale para o app. O PDF do orçamento mantém o visual escuro premium.</p>' +
    '<h2>Conta</h2><div class="card row" style="justify-content:space-between"><span class="muted small" style="overflow-wrap:anywhere;min-width:0">' + esc(S.email) + '</span><button class="btn ghost sm" data-a="sair">Sair</button></div>' +
    '<h2>Privacidade</h2><div class="card stack"><div class="row"><a class="linkbtn" href="/termos.html" target="_blank" rel="noopener">Termos de Uso</a><a class="linkbtn" href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a></div>' +
    '<p class="small muted" style="margin:0">Excluir a conta apaga para sempre seus orçamentos, serviços, caixa, agenda, fotos e PDFs. Não dá para desfazer.</p>' +
    '<label class="field"><span class="lbl">Digite EXCLUIR para confirmar</span><input class="in" id="delconf" autocomplete="off"></label>' +
    '<button class="btn ghost sm del" data-a="delconta">Excluir minha conta</button></div>';
}

/* ---------- VALOR/H ---------- */
function renderValor() {
  $('#v-valor').innerHTML =
    '<h1>Quanto você precisa cobrar por hora</h1><p class="sub">Conte quanto quer ganhar no mês e quantas horas você realmente fatura. O app faz a conta.</p>' +
    '<div class="card stack">' +
    '<label class="field"><span class="lbl">Quanto quer ganhar por mês (R$)</span><input class="in" inputmode="decimal" data-n="meta" value="' + S.meta + '"></label>' +
    '<label class="field"><span class="lbl">Custos do mês: ferramentas, transporte, celular (R$)</span><input class="in" inputmode="decimal" data-n="custos" value="' + S.custos + '"></label>' +
    '<div class="grid2"><label class="field"><span class="lbl">Dias de trabalho no mês</span><input class="in" inputmode="decimal" data-n="dias" value="' + S.dias + '"></label>' +
    '<label class="field"><span class="lbl">Horas faturáveis por dia</span><input class="in" inputmode="decimal" data-n="hdia" value="' + S.hdia + '"></label></div>' +
    '</div>' +
    '<h2>Seu valor-hora ideal</h2>' +
    '<div class="hero-rate"><span class="lbl">Cobrar no mínimo</span><span class="num" id="vh"></span><div class="muted small" id="vh2" style="margin-top:8px"></div></div>' +
    '<div class="note" style="margin-top:16px">Use horas faturáveis, não horas de relógio. Deslocamento, orçamentos e dias sem serviço não entram nessa conta, e por isso o valor-hora precisa ser maior do que parece.</div>' +
    '<h2>Na prática</h2><div class="card tw"><table id="vtab"></table></div>';
  updValor();
}
function updValor() {
  const vh = hourly();
  if ($('#vh')) {
    $('#vh').textContent = brl(vh) + '/h';
    $('#vh2').textContent = (S.dias * S.hdia) + ' horas faturáveis por mês para cobrir ' + brl(S.meta + S.custos) + '.';
    $('#vtab').innerHTML = '<tr><th>Serviço</th><th class="r">Tempo</th><th class="r">Preço</th></tr>' + [['Painel de TV', 30], ['Cômoda', 90], ['Guarda-roupa 6 portas', 120]].map((r) => '<tr><td>' + r[0] + '</td><td class="r">' + fh(r[1]) + '</td><td class="r">' + brl(r[1] / 60 * vh) + '</td></tr>').join('');
  }
  renderTop();
}

/* ---------- ORÇAR ---------- */
function renderOrcar() {
  const d = S.draft;
  $('#v-orcar').innerHTML =
    '<button class="linkbtn" style="text-decoration:none;padding:0" data-a="goto" data-v="orcamentos">‹ Orçamentos</button>' +
    '<h1 style="margin-top:6px">Novo orçamento</h1><p class="sub">Cliente, serviços e tempo de cada um. O preço sai do seu valor-hora.</p>' +
    '<div class="card stack"><label class="field"><span class="lbl">Nome do cliente</span><input class="in" data-d="cliente" value="' + esc(d.cliente) + '" placeholder="Ex.: Marina Souza"></label>' +
    '<label class="field"><span class="lbl">WhatsApp (com DDD)</span><input class="in" inputmode="tel" data-d="tel" value="' + esc(d.tel) + '" placeholder="(31) 9 0000-0000"></label>' +
    '<label class="field"><span class="lbl">Bairro</span><input class="in" data-d="bairro" value="' + esc(d.bairro) + '" placeholder="Bairro"></label></div>' +
    '<h2>Serviços</h2>' +
    '<div class="stack" style="gap:8px;margin-bottom:10px">' + tabelaMod.picker() + '</div>' +
    '<div class="card" id="rows" style="padding-top:4px;padding-bottom:4px"></div>' +
    '<h2>Custos extras</h2><p class="small muted" style="margin:-4px 0 10px">Transporte, material ou outro gasto além da mão de obra. Soma no valor final do orçamento.</p>' +
    '<div class="card stack" id="extras"></div>' +
    '<h2>Resumo</h2>' +
    '<div class="card stack"><div class="row" style="justify-content:space-between"><span class="muted">Tempo total</span><b class="num" id="o-total"></b></div>' +
    '<div class="row" style="justify-content:space-between"><span class="muted">Previsão</span><b id="o-dias"></b></div>' +
    '<div class="row" style="justify-content:space-between"><span class="muted">Preço sugerido</span><b class="num" id="o-sug"></b></div>' +
    '<div id="o-ext"></div><div id="o-ref"></div>' +
    '<label class="field"><span class="lbl">Valor total que vou cobrar (R$)</span><input class="in" inputmode="decimal" id="o-cob"></label>' +
    '<div class="row" style="justify-content:space-between"><span class="muted">Valor/h da mão de obra</span><b class="num" id="o-eff"></b></div>' +
    '<div id="o-warn"></div>' +
    '<button class="btn block" id="gerarBtn" data-a="gerar">Gerar orçamento</button></div>';
  drawRows(); drawExtras(); updOrc(true); tabelaMod.fillResults(ctx);
}
function drawExtras() {
  const ex = S.draft.extras;
  $('#extras').innerHTML = (ex.length ? ex.map((e, i) =>
    '<div class="row" style="flex-wrap:nowrap;gap:8px;align-items:flex-end"><label class="field" style="flex:1;min-width:0"><span class="lbl">Descrição</span><input class="in" data-xn="' + i + '" value="' + esc(e.nome) + '" placeholder="Ex.: Transporte"></label>' +
    '<label class="field" style="width:104px"><span class="lbl">Valor (R$)</span><input class="in" inputmode="decimal" data-xv="' + i + '" value="' + (e.valor || '') + '" placeholder="0,00"></label>' +
    '<button class="x" style="min-height:44px;width:40px" data-a="xdel" data-i="' + i + '" aria-label="Remover custo extra">✕</button></div>').join('') : '') +
    '<div class="row"><button class="chip" data-a="xadd" data-n="Transporte">+ Transporte</button><button class="chip" data-a="xadd" data-n="Material">+ Material</button><button class="chip" data-a="xadd" data-n="">+ Outro</button></div>';
}
function drawRows() {
  const d = S.draft;
  $('#rows').innerHTML = d.itens.length ? d.itens.map((it, i) =>
    '<div class="item" data-r="' + i + '"><label class="field nm"><span class="lbl">Móvel</span><input class="in" data-f="nome" value="' + esc(it.nome) + '" placeholder="Ex.: Guarda-roupa"></label>' +
    '<span></span>' +
    '<label class="field tp"><span class="lbl">Tipo</span><select class="in" data-f="tipo">' + TIPOS.map((t) => '<option' + (t === it.tipo ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="field" style="grid-column:2"><span class="lbl">Minutos</span><input class="in" inputmode="numeric" data-f="min" value="' + it.min + '"></label>' +
    '<button class="x" data-a="delrow" data-i="' + i + '" aria-label="Remover serviço">✕</button>' +
    '<div class="row ph" style="grid-column:1/4;flex-wrap:nowrap;gap:10px"><button class="slot" style="border-radius:10px;width:64px;height:64px;flex:none" data-a="ifoto" data-i="' + i + '" aria-label="Foto de ' + esc(it.nome || 'este móvel') + '">' + (it.foto ? '<img src="' + it.foto + '" alt="Foto">' : UPLOAD) + '</button><span class="small muted">' + (it.foto ? 'Foto anexada. Toque para trocar.' : 'Foto deste móvel (opcional). Aparece no PDF.') + '</span>' + (it.foto ? '<button class="chip" data-a="ifotodel" data-i="' + i + '">Remover</button>' : '') + '</div>' +
    (it.refMin != null ? '<div class="small muted" style="grid-column:1/4">Referência de mercado: ' + (it.refMax == null ? brl(it.refMin) : brl(it.refMin) + ' a ' + brl(it.refMax)) + '</div>' : '') + '</div>').join('')
    : '<p class="muted" style="margin:14px 0">Busque um móvel na tabela acima ou toque em "Outro móvel" para adicionar o primeiro serviço.</p>';
}
function updOrc(init) {
  const d = S.draft, m = totalMin(d.itens), vh = hourly(), ext = d.extras.reduce((x, e) => x + (e.valor || 0), 0), sug = round5(m / 60 * vh) + ext;
  if (!$('#o-total')) return;
  $('#o-total').textContent = fh(m);
  const hd = S.hdia * 60, dias = hd > 0 ? Math.ceil(m / hd) : 0;
  $('#o-dias').textContent = m === 0 ? '—' : (dias <= 1 ? 'Cabe em 1 dia' : dias + ' dias de trabalho');
  $('#o-sug').textContent = brl(sug);
  $('#o-ext').innerHTML = ext > 0 ? '<div class="row" style="justify-content:space-between"><span class="muted">Custos extras (já no total)</span><b class="num">' + brl(ext) + '</b></div>' : '';
  const cob = d.cobrado == null ? sug : d.cobrado;
  const inp = $('#o-cob'); if (init || document.activeElement !== inp) inp.value = cob;
  const eff = m > 0 ? (cob - ext) / (m / 60) : 0;
  $('#o-eff').textContent = m > 0 ? brl(eff) + '/h' : '—';
  $('#o-warn').innerHTML = (m > 0 && eff < vh * 0.95) ? '<div class="note" style="border-color:var(--bad)">Esse preço fica abaixo do seu valor-hora ideal de ' + brl(vh) + '.</div>' : '';
  const refs = d.itens.filter((i) => i.refMin != null);
  if (refs.length) {
    const rmin = refs.reduce((s, i) => s + i.refMin, 0), rmax = refs.reduce((s, i) => s + (i.refMax == null ? i.refMin : i.refMax), 0);
    const parcial = refs.length < d.itens.length ? ' (' + refs.length + ' de ' + d.itens.length + ' itens)' : '';
    const abaixo = cob < rmin ? ' Seu preço está abaixo da referência.' : '';
    $('#o-ref').innerHTML = '<div class="note">Referência de mercado: ' + (rmin === rmax ? brl(rmin) : brl(rmin) + ' a ' + brl(rmax)) + parcial + '.' + abaixo + '</div>';
  } else $('#o-ref').innerHTML = '';
}

/* ---------- ORÇAMENTOS ---------- */
function renderOrcamentos() {
  const list = S.budgets.slice().sort((a, b) => b.n - a.n);
  const pill = { enviado: ['send', 'Enviado'], aprovado: ['app', 'Aprovado'], concluido: ['done', 'Concluído'], recusado: ['no', 'Recusado'] };
  $('#v-orcamentos').innerHTML = '<h1>Orçamentos</h1><p class="sub">Marque como aprovado quando o cliente fechar. A ordem de serviço é criada na hora.</p>' +
    '<div class="row" style="margin-bottom:14px"><button class="btn" data-a="goto" data-v="orcar">+ Novo orçamento</button></div>' +
    (S.budgets.some((b) => b.status === 'recusado') ? '<div style="margin-bottom:14px">' + perdidosHTML(false) + '<button class="linkbtn" data-a="goto" data-v="inicio">Ver motivos no Início ›</button></div>' : '') +
    (list.length ? '<div class="stack">' + list.map((b) => {
      const s = status(b), p = pill[s];
      const glow = (s === 'aprovado' || s === 'concluido') ? ' glow-ok' : (s === 'recusado' ? ' glow-no' : '');
      return '<div class="card stack' + glow + '"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div style="min-width:0"><b>' + esc(b.cliente) + '</b><div class="muted small">Nº ' + String(b.n).padStart(4, '0') + ' · ' + esc(curto(b.bairro) || 'sem bairro') + ' · ' + fmtDate(b.data) + '</div></div><span class="pill ' + p[0] + '">' + p[1] + '</span></div>' +
        (s === 'recusado' ? '<div class="row" style="gap:6px">' + (b.motivos.length ? b.motivos.map((m) => '<span class="pill no">' + esc(m) + '</span>').join('') : '<span class="muted small">Motivo não informado</span>') + '<button class="linkbtn" style="padding:4px 6px" data-a="recusar" data-id="' + b.id + '">' + (b.motivos.length ? 'Editar' : 'Informar motivo') + '</button></div>' + (b.obsRecusa ? '<div class="small muted">' + esc(b.obsRecusa) + '</div>' : '') : '') +
        '<div class="row" style="justify-content:space-between"><span class="muted small">' + b.itens.length + ' serviços · ' + fh(totalMin(b.itens)) + '</span><b class="num">' + brl(b.cobrado) + '</b></div>' +
        '<div class="row"><button class="btn ghost sm" data-a="ver" data-id="' + b.id + '">Ver e enviar</button>' +
        (s === 'enviado' ? '<button class="btn sm ok" data-a="aprovar" data-id="' + b.id + '">Aprovado</button><button class="btn sm no" data-a="recusar" data-id="' + b.id + '">Recusou</button>' : '') +
        (s === 'aprovado' ? '<button class="btn sm" data-a="openos" data-id="' + b.id + '">Abrir OS</button>' : '') +
        (s === 'concluido' ? '<button class="btn sm" data-a="openos" data-id="' + b.id + '">Ver resultado</button>' : '') +
        '<button class="btn ghost sm del" data-a="delorc" data-id="' + b.id + '">Excluir</button></div></div>';
    }).join('') + '</div>' : '<div class="card muted">Nenhum orçamento ainda. Toque em "Novo orçamento".</div>');
}

/* ---------- folha do orçamento ---------- */
async function ensureFoto(b) {
  b._fotoTry = true;
  const jobs = [];
  if (b.fotoPath && !b.fotoData) jobs.push(api.downloadAsDataUrl(b.fotoPath).then((u) => { b.fotoData = u; }).catch(() => {}));
  b.itens.forEach((i) => { if (i.fotoPath && !i.fotoData) jobs.push(api.downloadAsDataUrl(i.fotoPath).then((u) => { i.fotoData = u; }).catch(() => {})); });
  await Promise.all(jobs);
}
const temFotoPend = (b) => !b._fotoTry && ((b.fotoPath && !b.fotoData) || b.itens.some((i) => i.fotoPath && !i.fotoData));
function precoInfo(b, v) {
  const m = totalMin(b.itens), vh = hourly(), ext = extrasTot(b), eff = m > 0 ? (v - ext) / (m / 60) : 0;
  if (!(v > 0) || m <= 0) return '<span class="muted small">Informe um valor maior que zero.</span>';
  const ok = eff >= vh * 0.95;
  return '<div class="row" style="justify-content:space-between"><span class="muted small">Valor/h da mão de obra' + (ext > 0 ? ' (sem os ' + brl(ext) + ' de extras)' : '') + '</span><b class="num">' + brl(eff) + '/h</b></div>' +
    '<div class="note"' + (ok ? '' : ' style="border-color:var(--bad)"') + '>' + (ok ? 'Compensa: fica em ou acima do seu valor-hora ideal de ' + brl(vh) + '.' : 'Abaixo do seu valor-hora ideal de ' + brl(vh) + '. Você ganha ' + brl(vh * m / 60 - (v - ext)) + ' a menos que o ideal neste serviço.') + '</div>';
}
function precoBox(b) {
  const s = status(b); if (s !== 'enviado' && s !== 'aprovado') return '';
  return '<div class="card stack" style="margin-top:14px"><span class="lbl" style="margin:0">Ajustar preço (desconto ou aumento)</span>' +
    '<label class="field"><span class="lbl">Novo valor (R$)</span><input class="in" inputmode="decimal" id="sheet-preco" value="' + b.cobrado + '"></label>' +
    '<div id="preco-info" class="stack" style="gap:8px">' + precoInfo(b, b.cobrado) + '</div>' +
    '<button class="btn sm" data-a="preco-save" data-id="' + b.id + '">Salvar novo preço</button>' +
    '<p class="small muted" style="margin:0">Depois de salvar, o PDF e a mensagem do WhatsApp já saem com o valor novo.</p></div>';
}
function showSheet(id) {
  const b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
  const el = $('#sheet'); el.hidden = false; el.dataset.id = id;
  const val = new Date(b.data + 'T12:00:00'); val.setDate(val.getDate() + 7);
  el.innerHTML = '<div class="sheet-wrap" data-a="fechar"><div class="sheet" data-stop>' +
    '<div class="hd"><span class="slot">' + (S.logo ? '<img src="' + S.logo + '" alt="Logo">' : UPLOAD) + '</span><div><b>' + esc(S.nome || 'Seu nome ou empresa') + '</b><span class="muted small">Montagem e instalação de móveis</span></div></div>' +
    '<div class="bd">' + (b.fotoData ? '<div class="photo" style="background-image:url(' + b.fotoData + ')"></div>' : '') + b.itens.filter((i) => i.fotoData).map((i) => '<div class="photo" style="background-image:url(' + i.fotoData + ')"></div><div class="small muted" style="margin:-10px 0 14px">' + esc(i.nome) + '</div>').join('') +
    '<span class="lbl">Orçamento ' + (b.valorOriginal != null ? 'final ' : '') + 'Nº ' + String(b.n).padStart(4, '0') + '</span>' +
    '<dl class="kv"><dt>Cliente</dt><dd>' + esc(b.cliente) + '</dd><dt>Bairro</dt><dd>' + esc(b.bairro || '—') + '</dd><dt>Emissão</dt><dd>' + fmtDate(b.data) + '</dd><dt>Validade</dt><dd>' + String(val.getDate()).padStart(2, '0') + '/' + String(val.getMonth() + 1).padStart(2, '0') + '</dd></dl>' +
    '<h2>Serviços</h2><div class="tw"><table><tr><th>Móvel</th><th>Serviço</th><th class="r">Tempo</th></tr>' + b.itens.map((i) => '<tr><td>' + esc(i.nome) + '</td><td>' + esc(i.tipo) + '</td><td class="r">' + fh(i.min) + '</td></tr>').join('') + '</table></div>' +
    ((b.extras || []).length ? '<dl class="kv" style="margin-top:10px"><dt>Mão de obra</dt><dd>' + brl(maoObra(b)) + '</dd>' + b.extras.map((e) => '<dt>' + esc(e.nome) + '</dt><dd>' + brl(e.valor) + '</dd>').join('') + '</dl>' : '') +
    '<div class="tot"><span class="lbl" style="margin:0">Total</span><span class="num">' + brl(b.cobrado) + '</span></div>' +
    precoBox(b) +
    '<p class="small muted" style="margin:6px 0 0">Não incluso: frete, serviços extras durante o atendimento e avarias nas peças que impeçam a montagem.</p>' +
    '<label class="field" style="margin-top:16px"><span class="lbl">WhatsApp do cliente (com DDD)</span><input class="in" id="sheet-tel" inputmode="tel" value="' + esc(b.tel) + '" placeholder="(31) 9 0000-0000"></label>' +
    '<div class="stack" style="margin-top:12px"><button class="btn block" data-a="zap" data-id="' + b.id + '">Enviar no WhatsApp do cliente</button><button class="btn ghost block" data-a="zapfile" data-id="' + b.id + '">Anexar o PDF (escolher o contato)</button><button class="btn ghost block" data-a="copiamsg" data-id="' + b.id + '">Copiar só a mensagem</button><button class="btn ghost block" data-a="fechar">Fechar</button></div>' +
    '<p class="small muted" style="margin:10px 0 0"><b>Enviar no WhatsApp do cliente:</b> abre direto a conversa com o número informado, com a mensagem pronta e o link do PDF no fim. <b>Anexar o PDF:</b> manda o arquivo de verdade, mas o celular pede para você escolher o contato (o WhatsApp não permite as duas coisas juntas).</p></div></div></div>';
  prepararPDF(b).catch(() => {});
  if (temFotoPend(b)) ensureFoto(b).then(() => { if (!$('#sheet').hidden && $('#sheet').dataset.id === id) showSheet(id); });
}

/* ---------- SERVIÇO ---------- */
const curB = () => S.budgets.filter((b) => b.id === S.osId && b.os)[0] || null;
/* ---------- peças, gastos e fechamento da OS ---------- */
const pecasTot = (os) => r2(os.pecas.reduce((x, p) => x + (p.qtd || 0) * (p.valor || 0), 0));
const gastosOS = (b) => S.lanc.filter((l) => l.gastoOrcId === b.id);
const GASTOS_RAPIDOS = [['Lanche', 'Alimentação'], ['Transporte', 'Transporte'], ['Combustível', 'Transporte'], ['Estacionamento', 'Transporte'], ['Outro', 'Outros']];
const numIn = (v) => Math.max(0, parseFloat(String(v).replace(',', '.')) || 0);

function pecasCard(b) {
  const os = b.os, fim = !!os.fim;
  if (fim && !os.pecas.length) return '';
  const linhas = os.pecas.map((p) => fim
    ? '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span style="min-width:0;overflow-wrap:anywhere">' + esc(p.nome) + '<span class="muted small"> · ' + p.qtd + ' × ' + brl(p.valor) + '</span></span><b class="num">' + brl(p.qtd * p.valor) + '</b></div>'
    : '<div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:10px"><div class="row" style="flex-wrap:nowrap;gap:8px;align-items:flex-end"><label class="field" style="flex:1;min-width:0"><span class="lbl">Item</span><input class="in" data-pn="' + p.id + '" value="' + esc(p.nome) + '" placeholder="Ex.: Parafuso 4x40"></label><button class="x" style="min-height:44px;width:40px" data-a="peca-del" data-id="' + p.id + '" aria-label="Remover item">✕</button></div>' +
      '<div class="grid2"><label class="field"><span class="lbl">Quantidade</span><input class="in" inputmode="numeric" data-pq="' + p.id + '" value="' + p.qtd + '"></label><label class="field"><span class="lbl">Valor de cada (R$)</span><input class="in" inputmode="decimal" data-pv="' + p.id + '" value="' + (p.valor || '') + '" placeholder="0,00"></label></div>' +
      '<div class="row" style="justify-content:space-between"><span class="muted small">Subtotal: <b class="num" id="ps-' + p.id + '">' + brl(p.qtd * p.valor) + '</b></span><button class="chip" data-a="p-tocat" data-id="' + p.id + '">Salvar na minha lista</button></div></div>').join('');
  const lista = S.catOpen ? '<div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:10px"><span class="lbl" style="margin:0">Minha lista de peças</span>' +
    S.catalogo.map((c) => '<div class="row" style="flex-wrap:nowrap;gap:8px;align-items:flex-end" data-catrow="' + c.id + '"><label class="field" style="flex:1;min-width:0"><span class="lbl">Nome</span><input class="in" data-cn="' + c.id + '" value="' + esc(c.nome) + '"></label><label class="field" style="width:92px"><span class="lbl">Valor (R$)</span><input class="in" inputmode="decimal" data-cv="' + c.id + '" value="' + (c.valor || '') + '" placeholder="0,00"></label><button class="chip" data-a="cat-save" data-id="' + c.id + '">Salvar</button><button class="chip" data-a="cat-del" data-id="' + c.id + '">Apagar</button></div>').join('') +
    '<div class="row" style="flex-wrap:nowrap;gap:8px;align-items:flex-end" data-catrow="new"><label class="field" style="flex:1;min-width:0"><span class="lbl">Novo item da lista</span><input class="in" data-cn="new" placeholder="Ex.: Dobradiça"></label><label class="field" style="width:92px"><span class="lbl">Valor (R$)</span><input class="in" inputmode="decimal" data-cv="new" placeholder="0,00"></label><button class="chip" data-a="cat-save" data-id="new">Adicionar</button></div></div>' : '';
  return '<h2>Peças e itens adicionais</h2><div class="card stack">' +
    (fim ? '' : '<p class="small muted" style="margin:0">Faltou parafuso ou outra peça? Anote aqui. Ao encerrar o serviço, o total entra no orçamento e você envia o orçamento final ao cliente.</p>' +
      '<div class="row">' + S.catalogo.map((c) => '<button class="chip" data-a="p-add" data-id="' + c.id + '">+ ' + esc(c.nome) + '</button>').join('') + '<button class="chip" data-a="peca-new">+ Outro item</button><button class="chip' + (S.catOpen ? ' on' : '') + '" data-a="cat-toggle">Minha lista ✎</button></div>') +
    linhas + lista +
    (os.pecas.length ? '<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:10px"><span class="muted">Total em peças</span><b class="num" id="pc-total">' + brl(pecasTot(os)) + '</b></div>' : '') +
    (os.pecas.some((p) => !(p.valor > 0)) && !fim ? '<p class="small muted" style="margin:0">Itens sem valor não entram na soma.</p>' : '') + '</div>';
}

function gastosCard(b) {
  const fim = !!b.os.fim, lista = gastosOS(b);
  if (fim && !lista.length) return '';
  return '<h2>Gastos durante o serviço</h2><div class="card stack">' +
    (fim ? '' : '<p class="small muted" style="margin:0">Lanche, transporte e outros gastos do dia. Vão direto para o Caixa como saída e não mudam o preço do orçamento.</p>' +
      '<div class="row">' + GASTOS_RAPIDOS.map((g) => '<button class="chip' + (S.gForm.desc === g[0] ? ' on' : '') + '" data-a="g-quick" data-d="' + g[0] + '" data-c="' + g[1] + '">' + g[0] + '</button>').join('') + '</div>' +
      '<div class="row" style="flex-wrap:nowrap;gap:8px;align-items:flex-end"><label class="field" style="flex:1;min-width:0"><span class="lbl">Descrição</span><input class="in" id="g-desc" value="' + esc(S.gForm.desc) + '" placeholder="Ex.: Lanche"></label><label class="field" style="width:104px"><span class="lbl">Valor (R$)</span><input class="in" inputmode="decimal" id="g-val" placeholder="0,00"></label></div>' +
      '<button class="btn sm" data-a="g-add">Lançar no Caixa</button>') +
    lista.map((l) => '<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-top:1px solid var(--line);padding-top:8px"><span style="min-width:0;overflow-wrap:anywhere">' + esc(l.desc) + '<span class="muted small" style="display:block">' + fmtDate(l.data) + '</span></span><span class="row" style="flex-wrap:nowrap;gap:8px"><b class="num">' + brl(l.valor) + '</b>' + (fim ? '' : '<button class="chip" data-a="g-del" data-id="' + l.id + '">Apagar</button>') + '</span></div>').join('') + '</div>';
}

function entregaCard(b) {
  const pecas = (b.extras || []).filter((e) => e.peca), tem = pecas.length > 0 && b.valorOriginal != null;
  return '<h2>Entrega ao cliente</h2><div class="card stack">' +
    (tem ? '<div class="row" style="justify-content:space-between"><span class="muted">Orçamento original</span><b class="num">' + brl(b.valorOriginal) + '</b></div>' +
      '<div class="row" style="justify-content:space-between"><span class="muted">Peças e itens adicionais</span><b class="num">' + brl(pecas.reduce((x, e) => x + e.valor, 0)) + '</b></div>' +
      '<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:8px"><b>Valor final</b><b class="num">' + brl(b.cobrado) + '</b></div>' +
      '<button class="btn block" data-a="ver" data-id="' + b.id + '">Enviar orçamento final (PDF)</button>' : '') +
    '<button class="btn' + (tem ? ' ghost' : '') + ' block" data-a="fin-thanks" data-id="' + b.id + '">Enviar agradecimento e pedir avaliação</button>' +
    (tem ? '' : '<button class="btn ghost block" data-a="ver" data-id="' + b.id + '">Ver e enviar o orçamento</button>') +
    '<p class="small muted" style="margin:0">Abre a conversa do WhatsApp do cliente com o texto já pronto. Você só toca em enviar.</p></div>';
}

function mensagemAgradecimento(b) {
  const primeiro = b.cliente.trim().split(/\s+/)[0];
  const l = ['Opa, ' + primeiro + '! Passando para agradecer pela preferência. 😊', ''];
  // Link com prévia (logo + título) que leva direto à avaliação do Google
  const m = /^https?:\/\/g\.page\/r\/([A-Za-z0-9_-]+)\/review\/?$/.exec(S.linkAval || '');
  const linkZap = m ? location.origin + '/avaliar.html?g=' + m[1] : S.linkAval;
  if (S.linkAval) l.push('Se puder, deixe sua avaliação no meu perfil do Google (pode ser com uma foto do móvel, se quiser):', linkZap, '');
  else l.push('Se puder, deixe sua avaliação no meu perfil do Google (pode ser com uma foto do móvel, se quiser).', '');
  l.push('Um abraço,', '*' + (S.nome || 'Montador') + '*');
  return l.join('\n');
}

function renderServico() {
  const b = curB(), el = $('#v-servico');
  if (!b) { el.innerHTML = '<h1>Serviço do dia</h1><div class="card muted">Nenhuma ordem de serviço aberta. Aprove um orçamento na aba Orçamentos.</div>'; return; }
  const os = b.os, fim = !!os.fim, allDone = os.itens.every((i) => i.done);
  el.innerHTML = '<button class="linkbtn" style="text-decoration:none;padding:0" data-a="goto" data-v="orcamentos">‹ Orçamentos</button><h1 style="margin-top:6px">' + esc(b.cliente) + '</h1><p class="sub">' + esc(curto(b.bairro)) + ' · OS do orçamento Nº ' + String(b.n).padStart(4, '0') + ' · ' + brl(b.cobrado) + '</p>' + '<div class="card stack" style="margin-bottom:12px"><label class="field"><span class="lbl">Endereço completo do cliente</span><textarea class="in" rows="2" data-end="' + b.id + '" placeholder="Cole aqui o endereço para ir ao local">' + esc(b.endereco) + '</textarea></label><button class="btn ghost sm" type="button" data-a="maps" data-id="' + b.id + '">Abrir no Google Maps</button></div>' +
    '<div class="card stack"><div class="grid2"><label class="field"><span class="lbl">Data do serviço</span><input class="in" type="date" id="os-data" value="' + esc(os.data || '') + '"></label>' +
    '<div><span class="lbl">Chegada</span>' + (os.checkin ? '<div class="num" style="padding:10px 0">' + new Date(os.checkin).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '</div>' : '<button class="btn sm block" data-a="checkin"' + (fim ? ' disabled' : '') + '>Check-in</button>') + '</div></div></div>' +
    '<h2>Ferramentas</h2><div class="card"><div class="grid2">' + TOOLS.map((t) => '<label class="chk"><input type="checkbox" data-tool="' + esc(t) + '"' + (os.tools[t] !== false ? ' checked' : '') + '> <span>' + esc(t) + '</span></label>').join('') + '</div>' +
    '<label class="field" style="margin-top:8px"><span class="lbl">Ferramenta especial deste serviço</span><input class="in" id="os-extra" value="' + esc(os.extras) + '" placeholder="Ex.: serra copo, bucha especial"></label></div>' +
    '<h2>Serviços</h2><div class="card" style="padding-top:2px;padding-bottom:2px">' + os.itens.map((i, k) => {
      const stt = i.done ? '<span class="pill done">Concluído</span>' : (i.running ? '<span class="pill app">Em andamento</span>' : (i.real ? '<span class="pill send">Pausado</span>' : '<span class="pill">Aguardando</span>'));
      const ctl = fim || i.done ? '' : (i.running ? '<button class="btn ghost sm" data-a="pause" data-k="' + k + '">Pausar</button><button class="btn sm" data-a="finish" data-k="' + k + '">Concluir</button>' : '<button class="btn sm" data-a="start" data-k="' + k + '">' + (i.real ? 'Retomar' : 'Iniciar') + '</button>' + (i.real ? '<button class="btn sm" data-a="finish" data-k="' + k + '">Concluir</button>' : ''));
      return '<div class="svc stack" style="gap:8px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div style="min-width:0"><b>' + esc(i.nome) + '</b><div class="muted small">' + esc(i.tipo) + ' · previsto ' + fh(i.min) + '</div></div>' + stt + '</div>' +
        '<div class="row" style="justify-content:space-between"><span class="clock" data-tick="' + k + '">' + clock(elapsed(i)) + '</span><div class="row">' + ctl + '</div></div></div>';
    }).join('') + '</div>' +
    pecasCard(b) + gastosCard(b) +
    (fim ? entregaCard(b) + resultHTML(b) : '<button class="btn block" style="margin-top:18px" data-a="encerrar"' + (allDone ? '' : ' disabled') + '>Encerrar serviço e ver resultado</button>' + (allDone ? '' : '<p class="small muted" style="margin:8px 2px 0">Conclua todos os serviços para ver o resultado.</p>')) +
    '<div style="margin-top:28px"><button class="btn ghost sm del" data-a="delorc" data-id="' + b.id + '">Excluir este serviço</button></div>';
}
function resultHTML(b) {
  const os = b.os, rm = realMin(os), pm = totalMin(b.itens), eff = rm > 0 ? maoObra(b) / (rm / 60) : 0, vh = hourly(), pct = vh > 0 ? eff / vh : 0;
  const tag = pct >= 1 ? ['done', 'Acima da meta'] : (pct >= 0.9 ? ['send', 'Quase na meta'] : ['no', 'Abaixo da meta']);
  const d = rm - pm;
  return '<h2>Resultado</h2><div class="hero-rate"><span class="lbl">Valor/h que você recebeu de fato</span><span class="num">' + brl(eff) + '/h</span>' +
    '<div class="row" style="margin-top:10px;justify-content:space-between"><span class="pill ' + tag[0] + '">' + tag[1] + '</span><span class="muted small">Meta ' + brl(vh) + '/h</span></div></div>' +
    '<div class="card stack" style="margin-top:12px"><div class="row" style="justify-content:space-between"><span class="muted">Previsto</span><b class="num">' + fh(pm) + '</b></div><div class="row" style="justify-content:space-between"><span class="muted">Tempo real</span><b class="num">' + fh(rm) + '</b></div><div class="row" style="justify-content:space-between"><span class="muted">Diferença</span><b class="num" style="color:' + (d > 0 ? 'var(--bad)' : 'var(--ok)') + '">' + (d > 0 ? '+' : '') + fh(Math.abs(d)) + (d < 0 ? ' a menos' : '') + '</b></div></div>' +
    '<div class="card tw" style="margin-top:12px"><table><tr><th>Móvel</th><th class="r">Previsto</th><th class="r">Real</th></tr>' + os.itens.map((i) => { const r = i.real / 60000; return '<tr><td>' + esc(i.nome) + '</td><td class="r">' + fh(i.min) + '</td><td class="r" style="color:' + (r > i.min * 1.05 ? 'var(--bad)' : 'var(--ok)') + '">' + fh(r) + '</td></tr>'; }).join('') + '</table></div>' +
    '<h2>O que atrasou?</h2><div class="row">' + GARGALOS.map((g) => '<button class="chip' + (os.gargalos.indexOf(g) > -1 ? ' on' : '') + '" data-a="garg" data-g="' + esc(g) + '">' + esc(g) + '</button>').join('') + '</div>' +
    '<p class="small muted" style="margin:10px 2px 0">Cada marcação entra no histórico da tela Início, e os tempos reais passam a sugerir o tempo dos próximos orçamentos.</p>';
}

/* ---------- roteamento ---------- */
const num = (v) => { const t = String(v == null ? '' : v).trim(); if (!t) return NaN; return parseFloat(t.indexOf(',') > -1 ? t.replace(/\./g, '').replace(',', '.') : t); };
const ctx = {
  get S() { return S; }, agradecimento: (b) => mensagemAgradecimento(b), renderTop: () => renderTop(), $, esc, curto, brl, fh, fmtDate, dayStr, toast, num, avgReal,
  refreshOrcar() { drawRows(); updOrc(); },
};
const VIEWS = {
  inicio: renderInicio, orcar: renderOrcar, orcamentos: renderOrcamentos, servico: renderServico, valor: renderValor, mais: renderMais,
  agenda: () => agendaMod.render(ctx), caixa: () => caixaMod.render(ctx), tabela: () => tabelaMod.render(ctx), prompts: () => promptsMod.render(ctx), compras: () => comprasMod.render(ctx), habilidades: () => habMod.render(ctx), funil: () => funilMod.render(ctx),
};
const TABMAP = { orcar: 'orcamentos', servico: 'inicio', valor: 'mais', tabela: 'mais', prompts: 'mais', compras: 'mais', habilidades: 'mais', funil: 'mais' };
function route() {
  if (!S.uid) return;
  let v = location.hash.slice(1); if (!VIEWS[v]) v = 'inicio';
  const tab = TABMAP[v] || v;
  $$('[data-view]').forEach((el) => el.classList.toggle('on', el.id === 'v-' + v));
  $$('#tabs a').forEach((el) => el.classList.toggle('on', el.getAttribute('data-t') === tab));
  const fab = $('#fab'); if (fab) fab.hidden = v === 'orcar' || v === 'servico';
  VIEWS[v]();
  if (v === 'valor' || v === 'tabela' || v === 'prompts' || v === 'compras' || v === 'habilidades' || v === 'funil') $('#v-' + v).insertAdjacentHTML('afterbegin', '<button class="linkbtn" style="text-decoration:none;padding:0 0 6px" data-a="goto" data-v="mais">‹ Mais</button>');
  renderTop(); window.scrollTo(0, 0);
}
function go(v) { if (location.hash === '#' + v) route(); else location.hash = '#' + v; }
window.addEventListener('hashchange', route);

/* ---------- eventos ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-a]'); if (!t) return;
  const a = t.getAttribute('data-a'), id = t.getAttribute('data-id'), i = +t.getAttribute('data-i'), k = +t.getAttribute('data-k');
  try {
    if (a === 'fechar') { if (e.target.closest('[data-stop]') && t.classList.contains('sheet-wrap')) return; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; return; }
    if (a === 'logo') { $('#logoFile').click(); return; }
    if (a === 'xadd') { S.draft.extras.push({ nome: t.dataset.n || '', valor: 0 }); drawExtras(); const ins = $$('[data-xn]'); if (ins.length) ins[ins.length - 1].focus(); return; }
    if (a === 'xdel') { const e = S.draft.extras[+t.dataset.i]; if (e) { if (S.draft.cobrado != null) S.draft.cobrado = Math.max(0, r2(S.draft.cobrado - (e.valor || 0))); S.draft.extras.splice(+t.dataset.i, 1); drawExtras(); updOrc(true); } return; }
    if (a === 'ifoto') { S.fotoIdx = +t.dataset.i; $('#fotoFile').click(); return; }
    if (a === 'ifotodel') { const it = S.draft.itens[+t.dataset.i]; if (it) { it.foto = null; drawRows(); } return; }
    if (a === 'sair') { await api.sair(); return; }
    if (a === 'tema') { S.tema = aplicaTema(t.getAttribute('data-t')); bg(api.saveProfile(S.uid, { tema: S.tema })); renderMais(); return; }
    if (a === 'delconta') {
      if (($('#delconf').value || '').trim().toUpperCase() !== 'EXCLUIR') { toast('Digite EXCLUIR para confirmar'); return; }
      t.disabled = true;
      try { await api.excluirConta(); } catch (er) { t.disabled = false; throw er; }
      S = blank(); toast('Conta excluída'); show('auth'); return;
    }
    if (a === 'goto') { go(t.getAttribute('data-v')); return; }
    if (a === 'addrow') { S.draft.itens.push({ nome: '', tipo: 'Montagem', min: 60 }); drawRows(); updOrc(); return; }
    if (a === 'delrow') { S.draft.itens.splice(i, 1); drawRows(); updOrc(); return; }
    if (a === 'gerar') {
      const d = S.draft, its = d.itens.filter((x) => x.nome.trim() && x.min > 0);
      if (!d.cliente.trim()) { toast('Informe o nome do cliente'); return; }
      if (!its.length) { toast('Adicione ao menos um serviço com nome e tempo'); return; }
      t.disabled = true; t.textContent = 'Salvando…';
      const sug = round5(totalMin(its) / 60 * hourly()) + d.extras.reduce((x, e) => x + (e.valor || 0), 0);
      try {
        const b = await api.createBudget(S.uid, { cliente: d.cliente.trim(), tel: d.tel, bairro: d.bairro, cobrado: d.cobrado == null ? sug : d.cobrado, extras: d.extras.filter((e) => e.valor > 0).map((e) => ({ nome: (e.nome || '').trim() || 'Adicional', valor: r2(e.valor) })), itens: its.map((x) => ({ nome: x.nome.trim(), tipo: x.tipo, min: +x.min, foto: x.foto || null })) });
        S.budgets.push(b); S.draft = emptyDraft(); go('orcamentos'); showSheet(b.id);
      } catch (err) { t.disabled = false; t.textContent = 'Gerar orçamento'; toast('Não consegui salvar o orçamento. Tente de novo.'); }
      return;
    }
    if (a === 'delorc') {
      if (t.dataset.arm !== '1') {
        const txt = t.textContent; t.dataset.arm = '1'; t.textContent = 'Toque de novo para excluir'; t.classList.add('arm');
        setTimeout(() => { t.dataset.arm = ''; t.textContent = txt; t.classList.remove('arm'); }, 3500); return;
      }
      const bb = S.budgets.filter((x) => x.id === id)[0]; if (!bb) return;
      const paths = [bb.fotoPath, ...bb.itens.map((x) => x.fotoPath), S.uid + '/pdf/orcamento-' + bb.id + '.pdf'].filter(Boolean);
      t.disabled = true;
      try { await api.deleteBudget(id, paths); } catch (er) { t.disabled = false; throw er; }
      S.budgets = S.budgets.filter((x) => x.id !== id);
      S.lanc = S.lanc.filter((l) => !(l.orcId === id && !l.pago));
      if (S.osId === id) { const at = S.budgets.filter((x) => x.status === 'aprovado')[0]; S.osId = at ? at.id : null; }
      $('#sheet').hidden = true; toast('Excluído');
      if (location.hash === '#servico') go('orcamentos'); else route();
      return;
    }
    if (a === 'ver') { showSheet(id); return; }
    if (a === 'preco-save') {
      const bb = S.budgets.filter((x) => x.id === id)[0]; if (!bb) return;
      const v = parseFloat(String($('#sheet-preco').value).replace(',', '.'));
      if (!(v > 0)) { toast('Informe um valor válido'); return; }
      t.disabled = true;
      try { await api.setValor(id, v); } catch (er) { t.disabled = false; toast('Não consegui salvar o novo preço. Tente de novo.'); return; }
      bb.cobrado = Math.round(v * 100) / 100; bb._pdf = null;
      toast('Preço atualizado'); showSheet(id); if (location.hash === '#orcamentos' || !location.hash) route();
      return;
    }
    if (a === 'maps') {
      const bb = S.budgets.filter((x) => x.id === id)[0];
      const ta = $('[data-end]'), addr = ((ta && ta.value) || (bb && bb.endereco) || '').trim();
      if (!addr) { toast('Cole o endereço completo primeiro'); return; }
      window.open(mapsUrl(addr), '_blank', 'noopener'); return;
    }
    if (a === 'copiamsg') {
      const b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
      try { await navigator.clipboard.writeText(mensagemZap(b, '')); toast('Mensagem copiada'); } catch (e) { toast('Não consegui copiar neste aparelho'); }
      return;
    }
    if (a === 'zapfile') {
      const b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
      const tel = ($('#sheet-tel').value || '').trim();
      if (tel !== b.tel) { b.tel = tel; bg(api.setTel(b.id, tel)); }
      const txt = t.textContent; t.disabled = true; t.textContent = 'Preparando PDF…';
      let blob;
      try { blob = await prepararPDF(b); } catch (err) { toast('Não consegui gerar o PDF.'); t.disabled = false; t.textContent = txt; return; }
      const msg = mensagemZap(b, '');
      const file = new File([blob], nomeArquivo(b), { type: 'application/pdf' });
      t.disabled = false; t.textContent = txt;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { navigator.clipboard.writeText(msg).catch(() => {}); } catch (e) { /* sem área de transferência */ }
        try { await navigator.share({ files: [file], text: msg, title: 'Orçamento ' + b.cliente }); toast('Se o texto não vier junto, cole a mensagem na conversa: já copiei'); }
        catch (e) { if (e && e.name !== 'AbortError') toast('Não consegui abrir o compartilhamento. Toque de novo.'); }
        return;
      }
      // sem compartilhamento de arquivo (computador): baixa o PDF e abre a conversa com o texto
      const au = document.createElement('a'); au.href = URL.createObjectURL(blob); au.download = nomeArquivo(b); document.body.appendChild(au); au.click(); au.remove();
      toast('PDF baixado. Anexe na conversa do WhatsApp.');
      const dg = tel.replace(/\D/g, '');
      if (dg.length >= 10) window.open('https://wa.me/' + (dg.length >= 12 && dg.slice(0, 2) === '55' ? dg : '55' + dg) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      return;
    }
    if (a === 'zap') {
      const b = S.budgets.filter((x) => x.id === id)[0]; if (!b) return;
      const tel = ($('#sheet-tel').value || '').trim(), dig = tel.replace(/\D/g, '');
      if (dig.length < 10) { toast('Informe o WhatsApp do cliente com DDD'); return; }
      const full = dig.length >= 12 && dig.slice(0, 2) === '55' ? dig : '55' + dig;
      if (tel !== b.tel) { b.tel = tel; bg(api.setTel(b.id, tel)); }
      const txt = t.textContent; t.disabled = true; t.textContent = 'Preparando…';
      let link = '';
      try {
        const blob = await prepararPDF(b);
        const path = S.uid + '/pdf/orcamento-' + b.id + '.pdf';
        await api.uploadPdf(path, blob); link = await api.signedUrl(path, 60 * 60 * 24 * 30);
      } catch (err) { toast('Não consegui anexar o link do PDF. Enviando só o resumo.'); }
      t.disabled = false; t.textContent = txt;
      window.location.href = 'https://wa.me/' + full + '?text=' + encodeURIComponent(mensagemZap(b, link));
      return;
    }
    if (a === 'aprovar') {
      const bb = S.budgets.filter((x) => x.id === id)[0];
      bb.os = await api.approve(bb, dayStr(1)); bb.status = 'aprovado'; S.osId = bb.id;
      toast('Orçamento aprovado. Ordem de serviço criada.'); go('servico'); return;
    }
    if (a === 'recusar') { showRecusa(id); return; }
    if (a === 'rz-chip') { const g = t.getAttribute('data-g'), ix = S.rz.motivos.indexOf(g); if (ix > -1) S.rz.motivos.splice(ix, 1); else S.rz.motivos.push(g); t.classList.toggle('on'); return; }
    if (a === 'rz-ok') {
      const bb = S.budgets.filter((x) => x.id === S.rz.id)[0]; if (!bb) return;
      t.disabled = true;
      try { await api.setRecusa(bb.id, S.rz.motivos, S.rz.obs); } catch (er) { t.disabled = false; throw er; }
      bb.status = 'recusado'; bb.motivos = S.rz.motivos.slice(); bb.obsRecusa = S.rz.obs;
      $('#sheet').hidden = true; $('#sheet').innerHTML = ''; toast('Registrado'); route(); return;
    }
    if (a === 'openos') { S.osId = id; go('servico'); return; }
    if (await tabelaMod.click(a, t, ctx)) return;
    if (await promptsMod.click(a, t, ctx)) return;
    if (await comprasMod.click(a, t, ctx)) return;
    if (await habMod.click(a, t, ctx)) return;
    if (await funilMod.click(a, t, ctx)) return;
    if (await avisosMod.click(a, t, ctx)) return;
    if (await caixaMod.click(a, t, ctx)) return;
    if (await agendaMod.click(a, t, ctx)) return;

    const b2 = curB(); if (!b2) return; const os = b2.os;
    if (a === 'checkin') { os.checkin = Date.now(); bg(api.updateOS(os.id, { checkin: os.checkin })); renderServico(); return; }
    if (a === 'start') {
      // um cronômetro por vez: pausa qualquer outro que esteja rodando
      os.itens.forEach((o) => { if (o.running) { o.real += Date.now() - o.since; o.running = false; o.since = null; bg(api.updateItem(o.id, { real: o.real, since: null })); } });
      const it = os.itens[k]; it.running = true; it.since = Date.now();
      bg(api.updateItem(it.id, { since: it.since })); renderServico(); return;
    }
    if (a === 'pause') { const it = os.itens[k]; it.real += Date.now() - it.since; it.running = false; it.since = null; bg(api.updateItem(it.id, { real: it.real, since: null })); renderServico(); return; }
    if (a === 'finish') {
      const it = os.itens[k];
      if (it.running) { it.real += Date.now() - it.since; it.running = false; it.since = null; }
      it.done = true; bg(api.updateItem(it.id, { real: it.real, since: null, done: true })); renderServico(); return;
    }
    if (a === 'encerrar') {
      const pecas = os.pecas.filter((p) => p.nome.trim() && p.qtd > 0 && p.valor > 0);
      if (pecas.length && b2.valorOriginal == null) {
        const add = pecas.map((p) => ({ nome: p.nome.trim() + ' (' + p.qtd + ' un)', valor: r2(p.qtd * p.valor), peca: true, qtd: p.qtd, unit: p.valor }));
        const novo = { cobrado: r2(b2.cobrado + add.reduce((x, e) => x + e.valor, 0)), valorOriginal: b2.cobrado, extras: b2.extras.concat(add) };
        await api.fecharOrcamento(b2.id, novo);
        b2.cobrado = novo.cobrado; b2.valorOriginal = novo.valorOriginal; b2.extras = novo.extras; b2._pdf = null;
      }
      os.fim = Date.now(); b2.status = 'concluido';
      bg(Promise.all([api.updateOS(os.id, { fim: os.fim }), api.setStatus(b2.id, 'concluido')])); renderServico(); window.scrollTo(0, 0);
      if (!S.lanc.some((l) => l.orcId === b2.id)) {
        api.createLanc({ tipo: 'entrada', cat: 'Serviço', desc: 'Serviço - ' + b2.cliente, valor: b2.cobrado, data: dayStr(0), pago: false, orcId: b2.id })
          .then((l) => { S.lanc.unshift(l); toast('Lançado no Caixa como "a receber"'); }).catch(() => {});
      }
      return;
    }
    if (a === 'p-add') {
      const c = S.catalogo.filter((x) => x.id === id)[0]; if (!c || !os) return;
      os.pecas.push({ id: crypto.randomUUID(), nome: c.nome, qtd: 1, valor: c.valor }); bg(api.updateOS(os.id, { pecas: os.pecas })); renderServico(); return;
    }
    if (a === 'peca-new') { os.pecas.push({ id: crypto.randomUUID(), nome: '', qtd: 1, valor: 0 }); renderServico(); const ins = document.querySelectorAll('[data-pn]'); if (ins.length) ins[ins.length - 1].focus(); return; }
    if (a === 'peca-del') { os.pecas = os.pecas.filter((p) => p.id !== id); bg(api.updateOS(os.id, { pecas: os.pecas })); renderServico(); return; }
    if (a === 'p-tocat') {
      const p = os.pecas.filter((x) => x.id === id)[0]; if (!p || !p.nome.trim()) { toast('Dê um nome ao item primeiro'); return; }
      if (S.catalogo.some((c) => c.nome.toLowerCase() === p.nome.trim().toLowerCase())) { toast('Esse item já está na sua lista'); return; }
      S.catalogo.push(await api.saveCatalogo({ nome: p.nome.trim(), valor: p.valor })); toast('Salvo na sua lista'); renderServico(); return;
    }
    if (a === 'cat-toggle') { S.catOpen = !S.catOpen; renderServico(); return; }
    if (a === 'cat-save') {
      const row = document.querySelector('[data-catrow="' + id + '"]'); if (!row) return;
      const nome = row.querySelector('[data-cn]').value.trim(), valor = numIn(row.querySelector('[data-cv]').value);
      if (!nome) { toast('Informe o nome do item'); return; }
      const saved = await api.saveCatalogo({ id: id === 'new' ? null : id, nome, valor });
      if (id === 'new') S.catalogo.push(saved); else S.catalogo = S.catalogo.map((c) => c.id === id ? saved : c);
      toast(id === 'new' ? 'Item adicionado à lista' : 'Item atualizado'); renderServico(); return;
    }
    if (a === 'cat-del') {
      if (t.dataset.arm !== '1') { t.dataset.arm = '1'; t.textContent = 'Confirmar'; setTimeout(() => { t.dataset.arm = ''; t.textContent = 'Apagar'; }, 3000); return; }
      await api.deleteCatalogo(id); S.catalogo = S.catalogo.filter((c) => c.id !== id); toast('Item removido da lista'); renderServico(); return;
    }
    if (a === 'g-quick') { S.gForm = { desc: t.dataset.d === 'Outro' ? '' : t.dataset.d, cat: t.dataset.c }; const gd = document.getElementById('g-desc'); if (gd) gd.value = S.gForm.desc; document.querySelectorAll('[data-a="g-quick"]').forEach((x) => x.classList.toggle('on', x === t)); if (t.dataset.d === 'Outro' && gd) gd.focus(); return; }
    if (a === 'g-add') {
      const desc = ($('#g-desc').value || '').trim(), v = numIn($('#g-val').value);
      if (!desc) { toast('Descreva o gasto'); return; }
      if (!(v > 0)) { toast('Informe o valor do gasto'); return; }
      t.disabled = true;
      try {
        const l = await api.createLanc({ tipo: 'saida', cat: S.gForm.cat || 'Outros', desc: desc + ' (OS Nº ' + String(b2.n).padStart(4, '0') + ')', valor: v, data: dayStr(0), pago: true, gastoOrcId: b2.id });
        S.lanc.unshift(l); S.gForm = { desc: '', cat: 'Alimentação' }; toast('Lançado no Caixa como saída de ' + brl(v)); renderServico();
      } catch (er) { t.disabled = false; toast('Não consegui lançar. Tente de novo.'); }
      return;
    }
    if (a === 'g-del') {
      if (t.dataset.arm !== '1') { t.dataset.arm = '1'; t.textContent = 'Confirmar'; setTimeout(() => { t.dataset.arm = ''; t.textContent = 'Apagar'; }, 3000); return; }
      await api.deleteLanc(id); S.lanc = S.lanc.filter((l) => l.id !== id); toast('Gasto removido do Caixa'); renderServico(); return;
    }
    if (a === 'fin-thanks') {
      const bb = S.budgets.filter((x) => x.id === id)[0]; if (!bb) return;
      const dig = (bb.tel || '').replace(/\D/g, '');
      if (dig.length < 10) { toast('Cadastre o WhatsApp do cliente em "Ver e enviar o orçamento"'); return; }
      if (!S.linkAval) toast('Dica: cadastre seu link de avaliação em Mais › Sua marca para ele ir junto');
      try { const f = await api.saveFunil(bb.id, 'pos0', 'feito'); S.funil = S.funil.filter((x) => !(x.orcId === bb.id && x.etapa === 'pos0')).concat(f); } catch (er) { /* segue para o WhatsApp mesmo assim */ }
      window.location.href = 'https://wa.me/' + (dig.length >= 12 && dig.slice(0, 2) === '55' ? dig : '55' + dig) + '?text=' + encodeURIComponent(mensagemAgradecimento(bb));
      return;
    }
    if (a === 'garg') {
      const g = t.getAttribute('data-g'), ix = os.gargalos.indexOf(g);
      if (ix > -1) os.gargalos.splice(ix, 1); else os.gargalos.push(g);
      bg(api.updateOS(os.id, { gargalos: os.gargalos })); t.classList.toggle('on'); return;
    }
  } catch (err) { toast('Algo deu errado. Verifique a internet e tente de novo.'); }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (tabelaMod.input(e, ctx) || caixaMod.input(e, ctx)) return;
  if (t.id === 'rz-obs') { if (S.rz) S.rz.obs = t.value; return; }
  if (t.id === 'nome') { S.nome = t.value; saveAllProfile(); renderTop(); return; }
  if (t.id === 'linkaval') { S.linkAval = t.value.trim(); saveAllProfile(); return; }
  if (t.hasAttribute('data-n')) { S[t.getAttribute('data-n')] = parseFloat(String(t.value).replace(',', '.')) || 0; saveAllProfile(); updValor(); return; }
  if (t.hasAttribute('data-d')) { S.draft[t.getAttribute('data-d')] = t.value; return; }
  if (t.id === 'sheet-preco') {
    const bb = S.budgets.filter((x) => x.id === $('#sheet').dataset.id)[0], v = parseFloat(String(t.value).replace(',', '.'));
    if (bb) $('#preco-info').innerHTML = precoInfo(bb, v); return;
  }
  if (t.hasAttribute('data-xn')) { const e = S.draft.extras[+t.getAttribute('data-xn')]; if (e) e.nome = t.value; return; }
  if (t.hasAttribute('data-xv')) {
    const e = S.draft.extras[+t.getAttribute('data-xv')]; if (!e) return;
    const v = Math.max(0, r2(parseFloat(String(t.value).replace(',', '.')) || 0)), delta = v - (e.valor || 0);
    e.valor = v; if (S.draft.cobrado != null) S.draft.cobrado = Math.max(0, r2(S.draft.cobrado + delta));
    updOrc(); return;
  }
  if (t.id === 'o-cob') { const v = parseFloat(String(t.value).replace(',', '.')); S.draft.cobrado = isNaN(v) ? null : v; updOrc(); return; }
  if (t.hasAttribute('data-f')) { const r = +t.closest('[data-r]').getAttribute('data-r'), f = t.getAttribute('data-f'); S.draft.itens[r][f] = f === 'min' ? (parseInt(t.value, 10) || 0) : t.value; updOrc(); return; }
  if (t.hasAttribute('data-pn') || t.hasAttribute('data-pq') || t.hasAttribute('data-pv')) {
    const bb = curB(); if (!bb) return;
    const pid = t.getAttribute('data-pn') || t.getAttribute('data-pq') || t.getAttribute('data-pv'), pc = bb.os.pecas.filter((x) => x.id === pid)[0]; if (!pc) return;
    if (t.hasAttribute('data-pn')) pc.nome = t.value; else if (t.hasAttribute('data-pq')) pc.qtd = Math.max(0, parseInt(t.value, 10) || 0); else pc.valor = numIn(t.value);
    const sub = document.getElementById('ps-' + pid); if (sub) sub.textContent = brl(pc.qtd * pc.valor);
    const tt = document.getElementById('pc-total'); if (tt) tt.textContent = brl(pecasTot(bb.os));
    clearTimeout(window._pcTm); window._pcTm = setTimeout(() => bg(api.updateOS(bb.os.id, { pecas: bb.os.pecas })), 600); return;
  }
  if (t.id === 'os-extra') { const b = curB(); if (b) { b.os.extras = t.value; clearTimeout(t._tm); t._tm = setTimeout(() => bg(api.updateOS(b.os.id, { extras: b.os.extras })), 600); } }
});
document.addEventListener('change', async (e) => {
  const t = e.target, b = curB();
  if (caixaMod.change(e, ctx)) return;
  if (await agendaMod.change(e, ctx)) return;
  if (t.hasAttribute('data-end')) {
    const bb = S.budgets.filter((x) => x.id === t.getAttribute('data-end'))[0]; if (!bb) return;
    bb.endereco = t.value.trim(); try { await api.setEndereco(bb.id, bb.endereco); toast('Endereço salvo'); } catch (er) { toast('Não consegui salvar o endereço'); }
    return;
  }
  if (t.id === 'os-data' && b) { b.os.data = t.value; bg(api.updateOS(b.os.id, { data: t.value })); return; }
  if (t.hasAttribute('data-tool') && b) { b.os.tools[t.getAttribute('data-tool')] = t.checked; bg(api.updateOS(b.os.id, { tools: b.os.tools })); return; }
  if (t.tagName === 'SELECT' && t.hasAttribute('data-f')) { const r = +t.closest('[data-r]').getAttribute('data-r'); S.draft.itens[r].tipo = t.value; }
});
$('#logoFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  fileToData(f, 800, 'image/png', 1, async (u0) => {
    try {
      const u = await circleLogo(u0);
      const path = S.uid + '/logo.png';
      await api.uploadImage(path, u); await api.saveProfile(S.uid, { logoPath: path });
      S.logo = u; S.logoPath = path; route(); toast('Logo atualizada');
    } catch (err) { toast('Não consegui salvar a logo. Tente de novo.'); }
  });
  e.target.value = '';
});
$('#fotoFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  fileToData(f, 1000, 'image/jpeg', 0.82, (u) => { const it = S.draft.itens[S.fotoIdx]; if (it) { it.foto = u; drawRows(); } });
  e.target.value = '';
});
setInterval(() => {
  const r = runInfo(); if (r) { const el = $('[data-rb]'); if (el) el.textContent = clock(elapsed(r.i)); }
  const b = curB(); if (!b || b.os.fim) return;
  $$('[data-tick]').forEach((el) => { const i = b.os.itens[+el.getAttribute('data-tick')]; if (i) el.textContent = clock(elapsed(i)); });
}, 1000);

/* ---------- login e inicialização ---------- */
function show(which) {
  $('#boot').hidden = which !== 'boot';
  $('#auth').hidden = which !== 'auth';
  $('#gate').hidden = which !== 'gate';
  $('#recover').hidden = which !== 'recover';
  $('#app').hidden = which !== 'app';
  $('#tabsWrap').hidden = which !== 'app';
}
let gateUser = null, recuperando = RECOVERY;
function mostraGate(user, acesso) {
  gateUser = user;
  $('#gateEmail').textContent = user.email || '';
  $('#gateTitle').textContent = acesso === 'bloqueado' ? 'Acesso suspenso' : 'Acesso pendente';
  $('#gateMsg').textContent = acesso === 'bloqueado'
    ? 'O acesso desta conta está suspenso (cancelamento, reembolso ou pagamento não confirmado). Se acha que é um engano, fale com o suporte.'
    : 'Sua conta foi criada, mas ainda não encontramos uma compra com este e-mail. Entre com o mesmo e-mail usado na compra. Se você acabou de comprar, aguarde alguns minutos e toque em verificar.';
  show('gate');
}
let modoCadastro = false;
function setModo(c) {
  modoCadastro = c;
  $('#authGo').textContent = c ? 'Criar conta' : 'Entrar';
  $('#authSwitch').textContent = c ? 'Já tenho conta' : 'Ainda não tenho conta';
  $('#authTermsRow').hidden = !c; $('#authForgot').hidden = c;
  $('#authPass').autocomplete = c ? 'new-password' : 'current-password';
  $('#authErr').textContent = '';
}
function msgErro(err) {
  const m = String(err && err.message || '');
  if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/already registered|already been registered/i.test(m)) return 'Este e-mail já tem conta. Toque em "Já tenho conta".';
  if (/password/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/email/i.test(m) && /invalid|valid/i.test(m)) return 'Digite um e-mail válido.';
  if (/not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos e tente entrar.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
  return 'Não foi possível entrar. Verifique a internet e tente de novo.';
}
$('#authSwitch').addEventListener('click', () => setModo(!modoCadastro));
$('#authForgot').addEventListener('click', async () => {
  const email = $('#authEmail').value.trim();
  if (!email) { $('#authErr').textContent = 'Digite seu e-mail acima e toque em "Esqueci minha senha".'; return; }
  try { await api.esqueciSenha(email); $('#authErr').textContent = ''; toast('Se este e-mail tiver conta, enviamos o link para criar uma nova senha.'); }
  catch (err) { $('#authErr').textContent = msgErro(err); }
});
$('#recoverForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const a = $('#recPass').value, b = $('#recPass2').value;
  if (a.length < 6) { $('#recErr').textContent = 'A senha precisa ter pelo menos 6 caracteres.'; return; }
  if (a !== b) { $('#recErr').textContent = 'As duas senhas não são iguais.'; return; }
  $('#recGo').disabled = true; $('#recErr').textContent = '';
  try {
    await api.novaSenha(a); recuperando = false; $('#recPass').value = ''; $('#recPass2').value = '';
    history.replaceState(null, '', window.location.pathname);
    const { data } = await supabase.auth.getSession();
    toast('Senha alterada'); if (data.session) await start(data.session.user); else show('auth');
  } catch (err) { $('#recErr').textContent = msgErro(err); }
  $('#recGo').disabled = false;
});
$('#gateCheck').addEventListener('click', async () => { if (gateUser) await start(gateUser); });
$('#gateOut').addEventListener('click', () => api.sair());
$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#authEmail').value.trim(), senha = $('#authPass').value;
  if (!email || senha.length < 6) { $('#authErr').textContent = 'Informe e-mail e uma senha de pelo menos 6 caracteres.'; return; }
  if (modoCadastro && !$('#authTerms').checked) { $('#authErr').textContent = 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'; return; }
  const btn = $('#authGo'); btn.disabled = true; $('#authErr').textContent = '';
  try {
    if (modoCadastro) {
      const r = await api.criarConta(email, senha);
      if (!r.session) { $('#authErr').textContent = 'Conta criada. Confirme seu e-mail pelo link que enviamos e depois toque em "Já tenho conta".'; setModo(false); $('#authErr').textContent = 'Conta criada. Confirme seu e-mail pelo link que enviamos e depois entre.'; btn.disabled = false; return; }
      await start(r.session.user);
    } else {
      const s = await api.entrar(email, senha); await start(s.user);
    }
  } catch (err) { $('#authErr').textContent = msgErro(err); }
  btn.disabled = false;
});

async function start(user) {
  show('boot');
  try {
    const r = await api.loadAll(user.id);
    if (r.profile.acesso !== 'ativo') { S = blank(); mostraGate(user, r.profile.acesso); return; }
    S = blank();
    S.uid = user.id; S.email = user.email || '';
    S.nome = r.profile.nome; S.tema = aplicaTema(r.profile.tema); S.meta = r.profile.meta; S.custos = r.profile.custos; S.dias = r.profile.dias; S.hdia = r.profile.hdia;
    S.logo = r.logo ? await circleLogo(r.logo) : null; S.logoPath = r.profile.logoPath; S.budgets = r.budgets; S.tabela = r.tabela; S.lanc = r.lanc; S.prompts = r.prompts; S.catalogo = r.catalogo; S.linkAval = r.profile.linkAval; S.compras = r.compras; S.habilidades = r.habilidades; S.funil = r.funil; S.disp = r.disp;
    const ativo = S.budgets.filter((b) => b.status === 'aprovado')[0]; S.osId = ativo ? ativo.id : null;
    show('app'); route();
  } catch (err) {
    $('#boot').innerHTML = '<div class="stack" style="text-align:center">Não consegui carregar seus dados.<button class="btn" id="retry">Tentar de novo</button></div>';
    show('boot'); $('#retry').onclick = () => { $('#boot').innerHTML = BOOT_HTML; start(user); };
  }
}

supabase.auth.onAuthStateChange((ev) => {
  if (ev === 'PASSWORD_RECOVERY') { recuperando = true; show('recover'); return; }
  if (ev === 'SIGNED_OUT') { S = blank(); gateUser = null; $('#authPass').value = ''; show('auth'); }
});
(async () => {
  const { data } = await supabase.auth.getSession();
  if (recuperando && data.session) show('recover');
  else if (data.session) await start(data.session.user); else show('auth');
})();
