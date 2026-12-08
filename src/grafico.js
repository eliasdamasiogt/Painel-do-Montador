// Gráfico de receita x gastos por período (Caixa). SVG próprio, sem biblioteca.
const PERIODOS = [[7, '7 dias'], [30, '30 dias'], [60, '60 dias'], [90, '90 dias'], [365, '1 ano']];
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dm = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
const curto = (v) => v >= 1000 ? 'R$ ' + (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',') + 'k' : 'R$ ' + Math.round(v);

function baldes(ctx, dias) {
  const hoje = ctx.dayStr(0), out = [];
  if (dias === 365) {
    const d = new Date(hoje + 'T12:00:00');
    for (let i = 11; i >= 0; i--) {
      const x = new Date(d.getFullYear(), d.getMonth() - i, 1, 12);
      const k = x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
      out.push({ ini: k + '-01', fim: k + '-31', rot: MES3[x.getMonth()] + '/' + String(x.getFullYear()).slice(2), r: 0, g: 0 });
    }
    return out;
  }
  const lista = []; for (let i = dias - 1; i >= 0; i--) lista.push(ctx.dayStr(-i));
  const passo = dias <= 30 ? 1 : 7;
  for (let i = lista.length; i > 0; i -= passo) {
    const grupo = lista.slice(Math.max(0, i - passo), i);
    out.unshift({ ini: grupo[0], fim: grupo[grupo.length - 1], rot: passo === 1 ? dm(grupo[0]) : dm(grupo[0]) + ' a ' + dm(grupo[grupo.length - 1]), r: 0, g: 0 });
  }
  return out;
}

function dados(ctx, dias) {
  const b = baldes(ctx, dias), S = ctx.S;
  S.lanc.forEach((l) => {
    if (!l.pago) return;
    const bk = b.filter((x) => l.data >= x.ini && l.data <= x.fim)[0]; if (!bk) return;
    if (l.tipo === 'entrada') bk.r += l.valor; else bk.g += l.valor;
  });
  return b;
}

function curva(pts) {
  if (pts.length < 2) return '';
  let d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, t = 0.18;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t], c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
    d += ' C' + c1[0].toFixed(1) + ' ' + c1[1].toFixed(1) + ',' + c2[0].toFixed(1) + ' ' + c2[1].toFixed(1) + ',' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
  }
  return d;
}

export function html(ctx) {
  const S = ctx.S, brl = ctx.brl, dias = S.grP || 30, b = dados(ctx, dias);
  const W = 360, H = 190, L = 44, R = 10, T = 10, B = 24, iw = W - L - R, ih = H - T - B;
  const max0 = Math.max(1, ...b.map((x) => Math.max(x.r, x.g)));
  const passoY = Math.pow(10, Math.floor(Math.log10(max0))), max = Math.ceil(max0 / passoY) * passoY;
  const X = (i) => L + (b.length === 1 ? iw / 2 : iw * i / (b.length - 1)), Y = (v) => T + ih - ih * v / max;
  const pr = b.map((x, i) => [X(i), Y(x.r)]), pg = b.map((x, i) => [X(i), Y(x.g)]);
  const totR = b.reduce((s, x) => s + x.r, 0), totG = b.reduce((s, x) => s + x.g, 0), res = totR - totG;
  const grid = [0, 0.5, 1].map((f) => '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(max * f).toFixed(1) + '" y2="' + Y(max * f).toFixed(1) + '" stroke="var(--line)" stroke-width="1"/><text x="' + (L - 6) + '" y="' + (Y(max * f) + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + curto(max * f) + '</text>').join('');
  const marcas = b.length <= 1 ? [0] : [0, Math.floor((b.length - 1) / 2), b.length - 1];
  const xl = marcas.map((i, k) => '<text x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (k === 0 ? 'start' : k === 2 ? 'end' : 'middle') + '" font-size="10" fill="var(--muted)">' + b[i].rot.split(' a ')[0] + '</text>').join('');
  const area = pr.length > 1 ? curva(pr) + ' L' + pr[pr.length - 1][0].toFixed(1) + ' ' + (T + ih) + ' L' + pr[0][0].toFixed(1) + ' ' + (T + ih) + ' Z' : '';
  const pontos = b.length <= 14 ? b.map((x, i) => '<circle cx="' + pr[i][0].toFixed(1) + '" cy="' + pr[i][1].toFixed(1) + '" r="3" fill="var(--ok)"/><circle cx="' + pg[i][0].toFixed(1) + '" cy="' + pg[i][1].toFixed(1) + '" r="3" fill="var(--bad)"/>').join('') : '';
  const vazio = totR === 0 && totG === 0;
  const dataAttr = encodeURIComponent(JSON.stringify(b.map((x) => [x.rot, Math.round(x.r * 100) / 100, Math.round(x.g * 100) / 100])));
  return '<div id="grafico" class="card stack" style="margin-top:14px"><div class="row" style="justify-content:space-between;align-items:center"><b>Receita e gastos</b><span class="muted small">só valores recebidos e pagos</span></div>' +
    '<div class="row" style="gap:6px">' + PERIODOS.map((p) => '<button class="chip' + (dias === p[0] ? ' on' : '') + '" data-a="gr-p" data-d="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>' +
    '<div class="grid2" style="gap:8px"><div><span class="muted small" style="display:block"><i class="gdot" style="background:var(--ok)"></i>Receita</span><b class="num" style="color:var(--ok)">' + brl(totR) + '</b></div><div><span class="muted small" style="display:block"><i class="gdot" style="background:var(--bad)"></i>Gastos</span><b class="num" style="color:var(--bad)">' + brl(totG) + '</b></div></div>' +
    '<div class="row" style="justify-content:space-between"><span class="muted small">Resultado do período</span><b class="num" style="color:' + (res < 0 ? 'var(--bad)' : 'var(--champ-hi)') + '">' + brl(res) + '</b></div>' +
    (vazio ? '<div class="muted small" style="padding:18px 0;text-align:center">Sem lançamentos recebidos ou pagos neste período.</div>' :
      '<svg class="gsvg" data-gr="' + dataAttr + '" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Gráfico de receita e gastos"><defs><linearGradient id="grA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--ok)" stop-opacity=".28"/><stop offset="1" stop-color="var(--ok)" stop-opacity="0"/></linearGradient></defs>' +
      grid + xl + (area ? '<path d="' + area + '" fill="url(#grA)"/>' : '') +
      '<path d="' + curva(pg) + '" fill="none" stroke="var(--bad)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + curva(pr) + '" fill="none" stroke="var(--ok)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' + pontos +
      '<line class="gcur" x1="0" x2="0" y1="' + T + '" y2="' + (T + ih) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/></svg>' +
      '<div class="gtip muted small" id="gtip">Toque no gráfico para ver cada ponto.</div>') + '</div>';
}

export async function click(a, t, ctx) {
  if (a !== 'gr-p') return false;
  ctx.S.grP = +t.getAttribute('data-d');
  const el = document.getElementById('grafico'); if (el) el.outerHTML = html(ctx);
  return true;
}

function ponto(e) {
  const svg = e.target.closest && e.target.closest('.gsvg'); if (!svg) return;
  let d; try { d = JSON.parse(decodeURIComponent(svg.getAttribute('data-gr'))); } catch (er) { return; }
  const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * 360, L = 44, iw = 306;
  const i = Math.max(0, Math.min(d.length - 1, Math.round((vx - L) / iw * (d.length - 1))));
  const x = d.length === 1 ? L + iw / 2 : L + iw * i / (d.length - 1);
  const cur = svg.querySelector('.gcur'); cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.setAttribute('visibility', 'visible');
  const f = (v) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
  const tip = document.getElementById('gtip');
  if (tip) tip.innerHTML = '<b style="color:var(--fg)">' + d[i][0] + '</b> · Receita <b style="color:var(--ok)">' + f(d[i][1]) + '</b> · Gastos <b style="color:var(--bad)">' + f(d[i][2]) + '</b>';
}
document.addEventListener('pointerdown', ponto);
document.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') ponto(e); });
