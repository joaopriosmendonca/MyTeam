/* ═══════════════════════════════════════════════════════════════
   MyTeam — Geração de PDF no cliente (jsPDF)
   Dependência: jsPDF carregado via CDN antes deste arquivo.
═══════════════════════════════════════════════════════════════ */

'use strict';

const COR_MODELO_PDF = {
  T1: [26, 115, 232],  T2: [15, 157, 88],   T3: [200, 151, 10],
  T4: [219, 68, 55],   T5: [171, 71, 188],  T6: [0, 137, 123],
  T7: [230, 74, 25],   T8: [92, 107, 192],  T9: [0, 172, 193],
  T10: [141, 110, 99], T11: [84, 110, 122],
};

/**
 * Gera um PDF paisagem A4 com cabeçalho + resumo por modelo + lista hierárquica.
 * Retorna um Blob com o arquivo.
 * @param {object} arvore    — objeto aninhado com filhos
 * @param {string} nomeDono  — nome do dono da conta
 * @param {string} modeloDono
 * @param {number} totalPessoas
 * @param {object} resumo    — { T1: n, T2: n, … }
 */
function gerarPDFCliente(arvore, nomeDono, modeloDono, totalPessoas, resumo) {
  if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {
    throw new Error('jsPDF não carregado. Verifique sua conexão e tente novamente.');
  }
  const { jsPDF } = window.jspdf ?? jspdf;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const PW = doc.internal.pageSize.getWidth();   // 297
  const MARGEM = 12;
  let y = MARGEM;

  // ── Cabeçalho ─────────────────────────────────────────────
  // Fundo azul escuro
  doc.setFillColor(26, 35, 126);
  doc.roundedRect(MARGEM, y, PW - MARGEM * 2, 28, 3, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('MyTeam', PW / 2, y + 9, { align: 'center' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const agora = new Date().toLocaleString('pt-BR');
  doc.text(
    `Dono: ${nomeDono}   |   Modelo: ${modeloDono}   |   ${agora}   |   Total: ${totalPessoas} pessoa${totalPessoas !== 1 ? 's' : ''}`,
    PW / 2, y + 19, { align: 'center' }
  );
  y += 34;

  // ── Resumo por modelo ──────────────────────────────────────
  doc.setTextColor(26, 35, 126);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Resumo por Modelo', MARGEM, y);
  y += 5;

  const modelos = Object.entries(resumo).filter(([, v]) => v > 0);
  const colW = 18;
  let bx = MARGEM;

  modelos.forEach(([modelo, qtd]) => {
    const cor = COR_MODELO_PDF[modelo] || [96, 125, 139];
    doc.setFillColor(...cor);
    doc.roundedRect(bx, y, colW - 2, 12, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(modelo, bx + (colW - 2) / 2, y + 5, { align: 'center' });
    doc.setFontSize(10);
    doc.text(String(qtd), bx + (colW - 2) / 2, y + 10, { align: 'center' });
    bx += colW;
    if (bx + colW > PW - MARGEM) { bx = MARGEM; y += 16; }
  });
  y += 18;

  // ── Divisor ────────────────────────────────────────────────
  doc.setDrawColor(26, 35, 126);
  doc.setLineWidth(0.4);
  doc.line(MARGEM, y, PW - MARGEM, y);
  y += 5;

  // ── Lista hierárquica ──────────────────────────────────────
  doc.setTextColor(26, 35, 126);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Membros da Equipe (Ordem Hierárquica)', MARGEM, y);
  y += 6;

  const linhas = [];
  _coletarLinhas(arvore, linhas, 0);

  const LINHA_H = 7;
  const ALTURA_PAG = doc.internal.pageSize.getHeight();

  linhas.forEach(({ nivel, nome, telefone, modelo, diretos, total }) => {
    if (y + LINHA_H > ALTURA_PAG - MARGEM) {
      doc.addPage();
      y = MARGEM;
    }

    const indent = MARGEM + nivel * 5;
    const cor = COR_MODELO_PDF[modelo] || [96, 125, 139];

    // Badge de modelo
    doc.setFillColor(...cor);
    doc.roundedRect(indent, y - 4, 10, 5, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(modelo, indent + 5, y - 0.5, { align: 'center' });

    // Nome
    doc.setTextColor(33, 33, 33);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(nome, indent + 12, y);

    // Telefone + contagens
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 100, 100);
    doc.setFontSize(8);
    doc.text(
      `${telefone}   (Diretos: ${diretos} | Rede: ${total})`,
      indent + 12 + doc.getTextWidth(nome) + 3, y
    );

    y += LINHA_H;
  });

  return doc.output('blob');
}

function _coletarLinhas(node, linhas, nivel) {
  linhas.push({
    nivel,
    nome: node.nome,
    telefone: node.telefone,
    modelo: node.modelo_bicicleta,
    diretos: node.diretos,
    total: node.total_rede,
  });
  (node.filhos || []).forEach(f => _coletarLinhas(f, linhas, nivel + 1));
}

window.PDF = { gerarPDFCliente };
