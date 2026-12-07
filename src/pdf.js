import { jsPDF } from 'jspdf';

const C = {
  bg: [15, 16, 15],
  surface: [23, 24, 22],
  line: [45, 46, 42],
  text: [236, 228, 216],
  muted: [155, 149, 136],
  champ: [214, 195, 170],
  champHi: [234, 217, 195],
  bronze: [184, 122, 60],
};

const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
const fh = (m) => {
  m = Math.round(m);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${String(r).padStart(2, '0')}min` : `${h}h`) : `${r}min`;
};
const fdate = (s) => { const p = s.split('-'); return `${p[2]}/${p[1]}/${p[0]}`; };

function loadImg(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

// Encaixa a imagem dentro da caixa mantendo a proporção
function fit(im, bw, bh) {
  const k = Math.min(bw / im.naturalWidth, bh / im.naturalHeight);
  return { w: im.naturalWidth * k, h: im.naturalHeight * k };
}

const fmt = (src) => (/^data:image\/png/.test(src) ? 'PNG' : 'JPEG');

export async function gerarPDF({ b, nome, logo, foto }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 18, LIM = H - 22;
  const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const ink = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const stroke = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const spaced = (t, x, y, cs, o) => {
    if (o && o.align === 'right') { x -= doc.getTextWidth(t) + cs * (t.length - 1); o = { ...o, align: 'left' }; }
    try { doc.text(t, x, y, { charSpace: cs, ...(o || {}) }); } catch (e) { doc.text(t, x, y, o); }
  };
  const paint = () => { fill(C.bg); doc.rect(0, 0, W, H, 'F'); };
  const font = (w, sz, c) => { doc.setFont('helvetica', w); doc.setFontSize(sz); ink(c); };
  const num = String(b.n).padStart(4, '0');
  const val = new Date(b.data + 'T12:00:00'); val.setDate(val.getDate() + 7);
  const vd = `${String(val.getDate()).padStart(2, '0')}/${String(val.getMonth() + 1).padStart(2, '0')}/${val.getFullYear()}`;

  paint();

  // Cabeçalho
  fill(C.surface); doc.rect(0, 0, W, 48, 'F');
  stroke(C.bronze); doc.setLineWidth(0.5); doc.line(0, 48, W, 48);
  let tx = M;
  const lim = logo ? await loadImg(logo) : null;
  if (lim) {
    const s2 = fit(lim, 30, 30);
    doc.addImage(logo, fmt(logo), M, 9 + (30 - s2.h) / 2, s2.w, s2.h);
    tx = M + 30 + 8;
  }
  const maxNome = W - M - 52 - tx;
  let nm = (nome || 'Seu nome ou empresa').toUpperCase(), fs = 19;
  font('bold', fs, C.champHi);
  while (fs > 12 && doc.getTextWidth(nm) + nm.length * 0.8 > maxNome) { fs -= 1; doc.setFontSize(fs); }
  spaced(nm, tx, 25, 0.8);
  font('normal', 10.5, C.muted);
  doc.text('Montagem e instalação de móveis', tx, 32.5);
  const ehFinal = b.valorOriginal != null && (b.extras || []).some((e) => e.peca);
  font('bold', 8.5, C.bronze); spaced(ehFinal ? 'ORÇAMENTO FINAL' : 'ORÇAMENTO', W - M, 20, 1.6, { align: 'right' });
  font('bold', 24, C.champHi); doc.text('Nº ' + num, W - M, 31, { align: 'right' });

  // Dados do cliente
  let y = 58;
  const pad = 7, colR = W / 2 + 14;
  font('bold', 15, C.text);
  const nl = doc.splitTextToSize(String(b.cliente), 90).slice(0, 2);
  const hL = 8 + 7 + nl.length * 6.5 + 4 + 2 * 6.4 + 4;
  const hP = Math.max(hL, 42);
  fill(C.surface); stroke(C.line); doc.setLineWidth(0.3);
  doc.roundedRect(M, y, W - M * 2, hP, 2.5, 2.5, 'FD');
  let yy = y + 9;
  font('bold', 8, C.muted); spaced('CLIENTE', M + pad, yy, 1.4);
  yy += 7.5; font('bold', 15, C.text);
  nl.forEach((ln, i) => doc.text(ln, M + pad, yy + i * 6.5));
  yy += (nl.length - 1) * 6.5 + 8;
  [['Contato', b.tel || '-'], ['Bairro', b.bairro || '-']].forEach(([k, v]) => {
    font('normal', 10.5, C.muted); doc.text(k, M + pad, yy);
    font('bold', 11.5, C.text); doc.text(doc.splitTextToSize(String(v), 60)[0], M + pad + 22, yy);
    yy += 6.4;
  });
  stroke(C.line); doc.line(colR - 8, y + 8, colR - 8, y + hP - 8);
  font('bold', 8, C.muted); spaced('EMISSÃO', colR, y + 9, 1.4);
  font('bold', 14, C.text); doc.text(fdate(b.data), colR, y + 17);
  font('bold', 8, C.muted); spaced('VALIDADE', colR, y + 28, 1.4);
  font('bold', 14, C.text); doc.text(vd, colR, y + 36);
  y += hP + 10;

  const ensure = (h) => { if (y + h > LIM) { doc.addPage(); paint(); y = 22; } };

  // Serviços (cada móvel com a sua foto)
  const itens = b.itens.map((i) => ({ ...i }));
  if (foto && !itens.some((i) => i.fotoData) && itens.length) itens[0].fotoData = foto;
  for (const it of itens) it.im = it.fotoData ? await loadImg(it.fotoData) : null;
  const nFoto = itens.filter((i) => i.im).length;
  const ph = nFoto === 0 ? 0 : (itens.length === 1 ? 64 : (itens.length === 2 ? 56 : 46));

  font('bold', 9, C.champ); spaced('SERVIÇOS', M, y, 1.6);
  y += 4; stroke(C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);
  y += 7;

  for (const it of itens) {
    const tem = !!it.im;
    const cardH = tem ? Math.max(ph + 10, 62) : 24;
    ensure(cardH + 6);
    fill(C.surface); stroke(C.line); doc.setLineWidth(0.3);
    doc.roundedRect(M, y, W - M * 2, cardH, 2.5, 2.5, 'FD');
    if (tem) {
      const py = y + (cardH - ph) / 2;
      fill(C.bg); doc.rect(M + 5, py, ph, ph, 'F');
      const f = fit(it.im, ph, ph);
      doc.addImage(it.fotoData, fmt(it.fotoData), M + 5 + (ph - f.w) / 2, py + (ph - f.h) / 2, f.w, f.h);
      const x = M + 5 + ph + 9, wv = W - M - 6 - x;
      font('bold', 8, C.muted); spaced('MÓVEL', x, y + 12, 1.4);
      font('bold', 14, C.text);
      const ls = doc.splitTextToSize(it.nome, wv).slice(0, 3);
      ls.forEach((ln, k) => doc.text(ln, x, y + 20 + k * 6.6));
      let yb = y + 20 + ls.length * 6.6 + 5;
      font('bold', 8, C.muted); spaced('SERVIÇO', x, yb, 1.4);
      font('normal', 12, C.text); doc.text(it.tipo, x, yb + 6.5);
      yb += 17;
      font('bold', 8, C.muted); spaced('TEMPO ESTIMADO', x, yb, 1.4);
      font('bold', 14, C.champHi); doc.text(fh(it.min), x, yb + 7);
    } else {
      font('bold', 13, C.text);
      const ls = doc.splitTextToSize(it.nome, 100).slice(0, 2);
      ls.forEach((ln, k) => doc.text(ln, M + 6, y + 10 + k * 6));
      font('normal', 10.5, C.muted); doc.text(it.tipo, M + 6, y + 10 + (ls.length - 1) * 6 + 6.5);
      font('bold', 8, C.muted); spaced('TEMPO', W - M - 6, y + 9, 1.4, { align: 'right' });
      font('bold', 14, C.champHi); doc.text(fh(it.min), W - M - 6, y + 17, { align: 'right' });
    }
    y += cardH + 5;
  }

  // Adicionais (transporte, material...) e mão de obra
  const ex = b.extras || [];
  if (ex.length) {
    const exTot = ex.reduce((t, e) => t + e.valor, 0);
    const pecasF = ex.filter((e) => e.peca);
    let rows;
    if (ehFinal) {
      rows = [['Orçamento original', b.valorOriginal, 'strong']];
      rows.push(['Itens adicionais utilizados', null, 'head']);
      pecasF.forEach((e) => rows.push([e.nome.replace(/ \(\d+ un\)$/, ''), e.valor, 'item', e.qtd + ' un × ' + brl(e.unit || 0)]));
    } else {
      rows = [['Mão de obra', b.cobrado - exTot, 'strong']].concat(ex.map((e) => [e.nome, e.valor, 'item']));
    }
    ensure(rows.length * 9 + 14);
    y += 3;
    font('bold', 9, C.champ); spaced('VALORES', M, y, 1.6);
    y += 4; stroke(C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);
    rows.forEach(([k, v, kind, det]) => {
      y += 8.5;
      if (kind === 'head') { font('bold', 8.5, C.champ); spaced(k.toUpperCase(), M, y, 1.2); return; }
      font(kind === 'strong' ? 'bold' : 'normal', 11.5, kind === 'strong' ? C.text : C.muted);
      doc.text(doc.splitTextToSize(k, 90)[0], M, y);
      if (det) { font('normal', 10, C.muted); doc.text(det, M + 100, y); }
      font('bold', 11.5, C.text); doc.text(brl(v), W - M, y, { align: 'right' });
      stroke(C.line); doc.line(M, y + 3, W - M, y + 3);
    });
    y += 6;
  }

  // Total
  ensure(42);
  y += 2;
  fill(C.surface); stroke(C.bronze); doc.setLineWidth(0.7);
  doc.roundedRect(M, y, W - M * 2, 36, 2.5, 2.5, 'FD');
  font('bold', 9, C.muted); spaced('TOTAL', M + 8, y + 13, 1.8);
  font('normal', 10.5, C.muted);
  doc.text('Tempo estimado de execução: ' + fh(b.itens.reduce((t, i) => t + i.min, 0)), M + 8, y + 26);
  font('bold', 34, C.champHi); doc.text(brl(b.cobrado), W - M - 8, y + 24, { align: 'right' });
  y += 36 + 10;

  // Observações
  const obs = ['Não incluso: frete, serviços extras durante o atendimento e avarias nas peças que impeçam a montagem.', ehFinal ? 'Orçamento final do serviço realizado, incluindo os itens adicionais utilizados.' : 'Orçamento válido por 7 dias, até ' + vd + '.'];
  font('normal', 10, C.muted);
  const linhas = obs.map((o) => doc.splitTextToSize('•  ' + o, W - M * 2));
  ensure(10 + linhas.reduce((t, l) => t + l.length * 5, 0) + 4);
  font('bold', 9, C.champ); spaced('OBSERVAÇÕES', M, y, 1.6);
  y += 7; font('normal', 10, C.muted);
  linhas.forEach((l) => { doc.text(l, M, y); y += l.length * 5 + 1.5; });

  // Rodapé em todas as páginas
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    stroke(C.bronze); doc.setLineWidth(0.4); doc.line(M, H - 17, W - M, H - 17);
    font('normal', 8.5, C.muted);
    doc.text((nome || '') + '  ·  Orçamento Nº ' + num, M, H - 10.5);
    doc.text('Página ' + p + ' de ' + total, W - M, H - 10.5, { align: 'right' });
  }

  return doc.output('blob');
}

export async function compartilharPDF(blob, nomeArquivo, titulo) {
  const file = new File([blob], nomeArquivo, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: titulo });
      return 'enviado';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelado';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'baixado';
}
