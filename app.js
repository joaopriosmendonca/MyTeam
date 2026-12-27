/* ═══════════════════════════════════════════════════════════════
   MyTeam — Lógica principal do frontend
   Persistência: IndexedDB via window.DB (db.js)
   PDF: window.PDF (pdf.js) com jsPDF
   Sem nenhuma chamada a /api/ — funciona 100% offline.
═══════════════════════════════════════════════════════════════ */

'use strict';

// ── Cores por modelo ──────────────────────────────────────────
const COR_MODELO = {
  T1: '#1a73e8', T2: '#0f9d58', T3: '#c8970a', T4: '#db4437',
  T5: '#ab47bc', T6: '#00897b', T7: '#e64a19', T8: '#5c6bc0',
  T9: '#00acc1', T10: '#8d6e63', T11: '#546e7a',
};

const MODELOS_VALIDOS = ['T1','T2','T3','T4','T5','T6','T7','T8','T9','T10','T11'];

// ── Estado global ─────────────────────────────────────────────
let usuarioAtual = null;   // objeto de perfil (sem senha_hash)
let arvoreData   = null;
let modoLista    = false;
let escalaAtual  = 1;
let nodoExpandido = {};

// ═══════════════════════════════════════════════════════════
// INICIALIZAÇÃO
// ═══════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
  // Detecta mobile: liga modo lista automaticamente
  if (window.innerWidth < 600) _ativarModoListaInicial();

  const uid = DB.sessaoObterUid();
  if (uid) {
    const u = await DB.usuarioPorId(uid);
    if (u) {
      usuarioAtual = u;
      _entrarNoApp();
      return;
    }
    DB.sessaoDestruir();
  }
  // Não logado — mostra tela de auth
  document.getElementById('tela-auth').classList.remove('oculto');
  document.getElementById('tela-app').classList.add('oculto');
});

function _entrarNoApp() {
  document.getElementById('tela-auth').classList.add('oculto');
  document.getElementById('tela-app').classList.remove('oculto');
  document.getElementById('nome-logado').textContent = usuarioAtual.nome_completo;
  carregarArvore();
}

// ═══════════════════════════════════════════════════════════
// AUTENTICAÇÃO
// ═══════════════════════════════════════════════════════════
function mostrarAba(aba) {
  document.getElementById('form-login').classList.toggle('oculto', aba !== 'login');
  document.getElementById('form-cadastro').classList.toggle('oculto', aba !== 'cadastro');
  document.getElementById('aba-login').classList.toggle('ativa', aba === 'login');
  document.getElementById('aba-cadastro').classList.toggle('ativa', aba === 'cadastro');
}

async function fazerLogin(e) {
  e.preventDefault();
  const msgEl = document.getElementById('msg-login');
  msgEl.textContent = '';

  const login  = document.getElementById('login-usuario').value.trim();
  const senha  = document.getElementById('login-senha').value;
  const lembrar = document.getElementById('login-lembrar').checked;

  try {
    const u = await DB.login(login, senha);
    usuarioAtual = u;
    DB.sessaoSalvar(u.id, lembrar);
    _entrarNoApp();
  } catch (err) {
    msgEl.textContent = err.message;
  }
}

async function fazerCadastro(e) {
  e.preventDefault();
  const msgEl = document.getElementById('msg-cadastro');
  msgEl.textContent = '';

  const login  = document.getElementById('cad-usuario').value.trim();
  const senha  = document.getElementById('cad-senha').value;
  const nome   = document.getElementById('cad-nome').value.trim();
  const tel    = document.getElementById('cad-tel').value.trim();
  const modelo = document.getElementById('cad-modelo').value;

  if (!nome || nome.length < 2) {
    msgEl.textContent = 'Nome completo é obrigatório.'; return;
  }
  if (!tel || tel.replace(/\D/g, '').length < 7) {
    msgEl.textContent = 'Telefone inválido.'; return;
  }
  if (!MODELOS_VALIDOS.includes(modelo)) {
    msgEl.textContent = 'Selecione um modelo de bicicleta.'; return;
  }
  if (senha.length < 6) {
    msgEl.textContent = 'A senha deve ter pelo menos 6 caracteres.'; return;
  }

  try {
    const { id } = await DB.criarUsuario({ login, senha, nome, telefone: tel, modelo });
    await DB.criarRaiz(id, { nome, telefone: tel, modelo });

    const u = await DB.login(login, senha);
    usuarioAtual = u;
    DB.sessaoSalvar(u.id, false);
    toast('Conta criada! Bem-vindo ao MyTeam.', 'sucesso');
    _entrarNoApp();
  } catch (err) {
    msgEl.textContent = err.message;
  }
}

async function fazerLogout() {
  DB.sessaoDestruir();
  usuarioAtual = null;
  arvoreData   = null;
  document.getElementById('tela-app').classList.add('oculto');
  document.getElementById('tela-auth').classList.remove('oculto');
  mostrarAba('login');
}

// ═══════════════════════════════════════════════════════════
// PERFIL
// ═══════════════════════════════════════════════════════════
function abrirPerfil() {
  if (!usuarioAtual) return;
  document.getElementById('perfil-usuario').value  = usuarioAtual.login;
  document.getElementById('perfil-nome').value     = usuarioAtual.nome_completo;
  document.getElementById('perfil-tel').value      = usuarioAtual.telefone;
  document.getElementById('perfil-modelo').value   = usuarioAtual.modelo_bicicleta;
  const dt = usuarioAtual.criado_em
    ? new Date(usuarioAtual.criado_em).toLocaleDateString('pt-BR') : '';
  document.getElementById('perfil-criado').value   = dt;
  document.getElementById('msg-perfil').textContent = '';
  abrirModal('modal-perfil');
}

async function salvarPerfil(e) {
  e.preventDefault();
  const msgEl = document.getElementById('msg-perfil');
  msgEl.textContent = '';

  const nome   = document.getElementById('perfil-nome').value.trim();
  const tel    = document.getElementById('perfil-tel').value.trim();
  const modelo = document.getElementById('perfil-modelo').value;

  if (!nome || nome.length < 2) { msgEl.textContent = 'Nome obrigatório.'; return; }
  if (!tel || tel.replace(/\D/g, '').length < 7) { msgEl.textContent = 'Telefone inválido.'; return; }
  if (!MODELOS_VALIDOS.includes(modelo)) { msgEl.textContent = 'Selecione um modelo.'; return; }

  try {
    usuarioAtual = await DB.atualizarPerfil(usuarioAtual.id,
      { nome, telefone: tel, modelo });
    await DB.sincronizarRaiz(usuarioAtual.id,
      { nome, telefone: tel, modelo });

    document.getElementById('nome-logado').textContent = nome;
    toast('Perfil atualizado com sucesso!', 'sucesso');
    fecharModal('modal-perfil');
    carregarArvore();
  } catch (err) {
    msgEl.textContent = err.message;
  }
}

// ═══════════════════════════════════════════════════════════
// ÁRVORE — CARGA E RENDERIZAÇÃO
// ═══════════════════════════════════════════════════════════
async function carregarArvore() {
  document.getElementById('arvore-carregando').classList.remove('oculto');
  document.getElementById('arvore-vazia').classList.add('oculto');

  try {
    arvoreData = await DB.construirArvore(usuarioAtual.id);
    document.getElementById('arvore-carregando').classList.add('oculto');

    if (!arvoreData) {
      document.getElementById('arvore-vazia').classList.remove('oculto');
      return;
    }

    if (modoLista) renderizarLista(arvoreData);
    else           renderizarArvore(arvoreData);
  } catch (err) {
    document.getElementById('arvore-carregando').classList.add('oculto');
    toast('Erro ao carregar árvore: ' + err.message, 'erro');
  }
}

// ── RENDERIZAÇÃO COM D3 ───────────────────────────────────────
const CARD_W = 220;
const CARD_H = 148;
const ESPC_H = 300;
const ESPC_V = 50;

function renderizarArvore(dadosRaiz) {
  const container = document.getElementById('arvore-container');
  container.innerHTML = '';

  const hierarquia = d3.hierarchy(dadosRaiz, d => {
    if (nodoExpandido[d.id] === false) return [];
    return d.filhos || [];
  });

  const layout = d3.tree()
    .nodeSize([CARD_H + ESPC_V, CARD_W + ESPC_H])
    .separation((a, b) => a.parent === b.parent ? 1 : 1.2);

  layout(hierarquia);

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  hierarquia.each(d => {
    minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x);
    minY = Math.min(minY, d.y); maxY = Math.max(maxY, d.y);
  });

  const pad  = 60;
  const svgW = (maxY - minY) + CARD_W + pad * 2;
  const svgH = (maxX - minX) + CARD_H + pad * 2;

  const svg = d3.select(container)
    .append('svg')
    .attr('width', svgW)
    .attr('height', svgH)
    .attr('id', 'svg-arvore');

  const g = svg.append('g')
    .attr('transform', `translate(${pad - minY},${pad - minX})`);

  // Links
  g.selectAll('.card-link')
    .data(hierarquia.links())
    .enter().append('path')
    .attr('class', 'card-link')
    .attr('d', d3.linkHorizontal()
      .x(d => d.y + CARD_W / 2)
      .y(d => d.x + CARD_H / 2)
    );

  // Nós
  g.selectAll('.card-grupo')
    .data(hierarquia.descendants())
    .enter().append('g')
    .attr('class', d => `card-grupo ${d.data.eh_raiz ? 'card-raiz' : 'card-membro'}`)
    .attr('transform', d => `translate(${d.y},${d.x})`)
    .each(function(d) { desenharCard(d3.select(this), d.data, d.data.eh_raiz); });
}

function desenharCard(sel, dados, ehRaiz) {
  const corModelo = COR_MODELO[dados.modelo_bicicleta] || '#607d8b';
  const corFundo  = ehRaiz ? '#1a237e' : '#ffffff';
  const corTexto  = ehRaiz ? '#ffffff' : '#212121';
  const corBorda  = ehRaiz ? '#90caf9' : '#c5cae9';
  const corSub    = ehRaiz ? '#c5cae9' : '#757575';

  sel.append('rect')
    .attr('width', CARD_W).attr('height', CARD_H)
    .attr('rx', 14).attr('ry', 14)
    .attr('fill', corFundo).attr('stroke', corBorda)
    .attr('stroke-width', ehRaiz ? 3 : 1.5)
    .style('filter', ehRaiz
      ? 'drop-shadow(0 4px 10px rgba(26,35,126,.4))'
      : 'drop-shadow(0 2px 6px rgba(0,0,0,.12))');

  // Badge modelo
  sel.append('rect')
    .attr('x', CARD_W - 56).attr('y', 8)
    .attr('width', 48).attr('height', 26).attr('rx', 13)
    .attr('fill', corModelo).attr('opacity', .9);
  sel.append('text')
    .attr('x', CARD_W - 32).attr('y', 25)
    .attr('text-anchor', 'middle')
    .attr('font-size', '12px').attr('font-weight', '700').attr('fill', '#fff')
    .text(dados.modelo_bicicleta);

  // Nome
  const nomeLinhas = quebrarTexto(dados.nome, 22);
  nomeLinhas.forEach((linha, i) => {
    sel.append('text')
      .attr('x', 12).attr('y', 30 + i * 20)
      .attr('font-size', '14px').attr('font-weight', '700').attr('fill', corTexto)
      .text(linha);
  });

  // Telefone
  const telY = nomeLinhas.length > 1 ? 72 : 56;
  sel.append('text')
    .attr('x', 12).attr('y', telY)
    .attr('font-size', '12px').attr('fill', corSub)
    .text('📞 ' + truncar(dados.telefone, 24));

  // Contagens
  sel.append('text')
    .attr('x', 12).attr('y', telY + 18)
    .attr('font-size', '11px').attr('fill', corSub)
    .text(`👥 ${dados.diretos} diretos · ${dados.total_rede} na rede`);

  // Botões de ação
  const btnY = CARD_H - 36;
  const acoes = [
    { emoji: '➕', label: 'Novo',    x: 10,  cor: '#1565c0', cb: () => abrirFormNovo(dados.id, dados.nome) },
    { emoji: '✏️', label: 'Editar',  x: 65,  cor: '#e65100', cb: () => abrirFormEditar(dados) },
  ];
  if (!ehRaiz) {
    acoes.push(
      { emoji: '📦', label: 'Mover',   x: 128, cor: '#6a1b9a', cb: () => abrirMover(dados) },
      { emoji: '🗑️', label: 'Excluir', x: 172, cor: '#c62828', cb: () => confirmarExcluir(dados) }
    );
  }

  acoes.forEach(a => {
    const bg = sel.append('g')
      .attr('class', 'btn-svg')
      .attr('transform', `translate(${a.x},${btnY})`)
      .style('cursor', 'pointer')
      .on('click', a.cb);
    bg.append('rect').attr('width', 50).attr('height', 24).attr('rx', 6)
      .attr('fill', a.cor).attr('opacity', .15);
    bg.append('text')
      .attr('x', 25).attr('y', 16).attr('text-anchor', 'middle')
      .attr('font-size', '11px').attr('font-weight', '600').attr('fill', a.cor)
      .text(a.emoji + ' ' + a.label);
  });

  // Recolher / expandir
  if ((dados.filhos || []).length > 0 || dados.total_rede > 0) {
    const recolhido = nodoExpandido[dados.id] === false;
    sel.append('g')
      .attr('transform', `translate(${CARD_W - 14},${CARD_H / 2 - 10})`)
      .style('cursor', 'pointer')
      .on('click', () => {
        nodoExpandido[dados.id] = recolhido ? undefined : false;
        renderizarArvore(arvoreData);
      })
      .call(g => {
        g.append('circle').attr('r', 10).attr('fill', corModelo).attr('opacity', .9);
        g.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em')
          .attr('font-size', '14px').attr('fill', '#fff').text(recolhido ? '+' : '−');
      });
  }
}

// ── MODO LISTA (mobile) ───────────────────────────────────────
function renderizarLista(node, nivel = 0, wrapper = null) {
  const container = wrapper || document.getElementById('lista-container');
  if (!wrapper) container.innerHTML = '';

  const card = document.createElement('div');
  card.className = `lista-card${node.eh_raiz ? ' raiz' : ''}`;
  card.style.marginLeft = (nivel * 16) + 'px';

  const wa = `https://wa.me/${limparTel(node.telefone)}`;
  card.innerHTML = `
    <div class="lista-card-topo">
      <span class="lista-nome">${escHTML(node.nome)}</span>
      <span class="badge badge-${node.modelo_bicicleta}">${escHTML(node.modelo_bicicleta)}</span>
      <span class="lista-nivel">Nível ${nivel}</span>
    </div>
    <div class="lista-tel">📞 <a href="${wa}" target="_blank">${escHTML(node.telefone)}</a></div>
    <div class="lista-info">👥 ${node.diretos} diretos · ${node.total_rede} na rede</div>
    <div class="lista-acoes">
      <button class="btn-acao btn-add"
        onclick="abrirFormNovo(${node.id},'${escAttr(node.nome)}')">➕ Novo</button>
      <button class="btn-acao btn-edit"
        onclick="abrirFormEditarId(${node.id})">✏️ Editar</button>
      ${!node.eh_raiz ? `
      <button class="btn-acao btn-mover"
        onclick="abrirMoverId(${node.id})">📦 Mover</button>
      <button class="btn-acao btn-del"
        onclick="confirmarExcluirId(${node.id},'${escAttr(node.nome)}')">🗑️ Excluir</button>
      ` : ''}
    </div>`;

  container.appendChild(card);
  (node.filhos || []).forEach(f => renderizarLista(f, nivel + 1, container));
}

function alternarModoLista() {
  modoLista = !modoLista;
  const btn = document.getElementById('btn-modo-lista');
  btn.classList.toggle('ativo', modoLista);
  btn.textContent = modoLista ? '🌳 Árvore' : '📋 Lista';
  document.getElementById('arvore-container').classList.toggle('oculto', modoLista);
  document.getElementById('lista-container').classList.toggle('oculto', !modoLista);
  if (arvoreData) {
    if (modoLista) renderizarLista(arvoreData);
    else           renderizarArvore(arvoreData);
  }
}

function _ativarModoListaInicial() {
  modoLista = true;
  const btn = document.getElementById('btn-modo-lista');
  if (btn) { btn.classList.add('ativo'); btn.textContent = '🌳 Árvore'; }
  document.getElementById('arvore-container')?.classList.add('oculto');
  document.getElementById('lista-container')?.classList.remove('oculto');
}

// ═══════════════════════════════════════════════════════════
// FORMULÁRIO DE PESSOAS
// ═══════════════════════════════════════════════════════════
let _formModo = 'novo';

function abrirFormNovo(paiId, paiNome) {
  _formModo = 'novo';
  document.getElementById('modal-pessoa-titulo').textContent = 'Adicionar Membro';
  document.getElementById('pessoa-id').value = '';
  document.getElementById('pessoa-pai-id').value = paiId || '';
  document.getElementById('pessoa-nome').value = '';
  document.getElementById('pessoa-tel').value = '';
  document.getElementById('pessoa-modelo').value = '';
  document.getElementById('pessoa-pai-nome').value = paiNome || '';
  document.getElementById('msg-pessoa').textContent = '';
  document.getElementById('btn-salvar-pessoa').textContent = '➕ Adicionar';
  abrirModal('modal-pessoa');
}

async function abrirFormEditarId(id) {
  const p = await DB.pessoaPorId(id, usuarioAtual.id);
  if (p) abrirFormEditar(p);
  else   toast('Membro não encontrado.', 'erro');
}

function abrirFormEditar(dados) {
  _formModo = 'editar';
  document.getElementById('modal-pessoa-titulo').textContent = 'Editar Membro';
  document.getElementById('pessoa-id').value = dados.id;
  document.getElementById('pessoa-pai-id').value = dados.pai_id ?? '';
  document.getElementById('pessoa-nome').value = dados.nome;
  document.getElementById('pessoa-tel').value = dados.telefone;
  document.getElementById('pessoa-modelo').value = dados.modelo_bicicleta;
  document.getElementById('pessoa-pai-nome').value =
    dados.eh_raiz ? '(Nó raiz)' : `ID ${dados.pai_id}`;
  document.getElementById('msg-pessoa').textContent = '';
  document.getElementById('btn-salvar-pessoa').textContent = '💾 Salvar';
  abrirModal('modal-pessoa');
}

async function salvarPessoa(e) {
  e.preventDefault();
  const msgEl = document.getElementById('msg-pessoa');
  msgEl.textContent = '';

  const id     = document.getElementById('pessoa-id').value;
  const nome   = document.getElementById('pessoa-nome').value.trim();
  const tel    = document.getElementById('pessoa-tel').value.trim();
  const modelo = document.getElementById('pessoa-modelo').value;

  if (!nome || nome.length < 2) { msgEl.textContent = 'Nome obrigatório.'; return; }
  if (!tel || tel.replace(/\D/g, '').length < 7) { msgEl.textContent = 'Telefone inválido.'; return; }
  if (!MODELOS_VALIDOS.includes(modelo)) { msgEl.textContent = 'Selecione um modelo.'; return; }

  try {
    if (_formModo === 'novo') {
      const paiIdStr = document.getElementById('pessoa-pai-id').value;
      const paiId = paiIdStr ? parseInt(paiIdStr) : null;
      await DB.adicionarPessoa(usuarioAtual.id,
        { nome, telefone: tel, modelo, paiId });
      toast('Membro adicionado!', 'sucesso');
    } else {
      await DB.editarPessoa(usuarioAtual.id, parseInt(id),
        { nome, telefone: tel, modelo });
      toast('Dados atualizados!', 'sucesso');
    }
    fecharModal('modal-pessoa');
    carregarArvore();
  } catch (err) {
    msgEl.textContent = err.message;
  }
}

// ═══════════════════════════════════════════════════════════
// MOVER
// ═══════════════════════════════════════════════════════════
function abrirMoverId(id) {
  const node = encontrarNode(arvoreData, id);
  if (node) abrirMover(node);
}

function abrirMover(dados) {
  document.getElementById('mover-pessoa-id').value = dados.id;
  document.getElementById('mover-novo-pai-id').value = '';
  document.getElementById('mover-descricao').textContent =
    `Mover "${dados.nome}" para outro membro como novo responsável.`;
  document.getElementById('mover-busca').value = '';
  document.getElementById('mover-resultados').innerHTML = '';
  document.getElementById('msg-mover').textContent = '';
  abrirModal('modal-mover');
}

async function buscarParaMover(termo) {
  if (!arvoreData || termo.length < 2) {
    document.getElementById('mover-resultados').innerHTML = '';
    return;
  }

  const pessoaId = parseInt(document.getElementById('mover-pessoa-id').value);
  const resultados = [];
  buscarNaArvore(arvoreData, termo, resultados, pessoaId);

  const container = document.getElementById('mover-resultados');
  container.innerHTML = '';

  if (!resultados.length) {
    container.innerHTML = '<p style="color:#757575;padding:10px">Nenhum resultado.</p>';
    return;
  }

  resultados.forEach(r => {
    const el = document.createElement('div');
    el.className = 'mover-item';
    el.innerHTML = `
      <span class="badge badge-${r.modelo_bicicleta}">${escHTML(r.modelo_bicicleta)}</span>
      <span><strong>${escHTML(r.nome)}</strong><br>
      <small>${escHTML(r.telefone)}</small></span>`;
    el.onclick = () => {
      document.querySelectorAll('.mover-item').forEach(x => x.classList.remove('selecionado'));
      el.classList.add('selecionado');
      document.getElementById('mover-novo-pai-id').value = r.id;
    };
    container.appendChild(el);
  });
}

function buscarNaArvore(node, termo, resultados, excluirId) {
  if (node.id !== excluirId) {
    const t = termo.toLowerCase();
    if (node.nome.toLowerCase().includes(t) ||
        node.telefone.toLowerCase().includes(t) ||
        node.modelo_bicicleta.toLowerCase().includes(t))
      resultados.push(node);
  }
  (node.filhos || []).forEach(f => buscarNaArvore(f, termo, resultados, excluirId));
}

async function confirmarMover() {
  const pessoaId  = parseInt(document.getElementById('mover-pessoa-id').value);
  const novoPaiId = document.getElementById('mover-novo-pai-id').value;
  const msgEl     = document.getElementById('msg-mover');

  if (!novoPaiId) { msgEl.textContent = 'Selecione o novo responsável.'; return; }

  try {
    await DB.moverPessoa(usuarioAtual.id, pessoaId, parseInt(novoPaiId));
    toast('Membro movido!', 'sucesso');
    fecharModal('modal-mover');
    carregarArvore();
  } catch (err) {
    msgEl.textContent = err.message;
  }
}

// ═══════════════════════════════════════════════════════════
// EXCLUIR
// ═══════════════════════════════════════════════════════════
function confirmarExcluirId(id, nome) {
  const node = encontrarNode(arvoreData, id);
  if (node) confirmarExcluir(node);
}

function confirmarExcluir(dados) {
  const sub = dados.total_rede;
  let msg = `Excluir "${dados.nome}"`;
  if (sub > 0) msg += ` e toda a subárvore (${sub} pessoa${sub > 1 ? 's' : ''})`;
  msg += '? Esta ação não pode ser desfeita.';
  document.getElementById('confirmar-mensagem').textContent = msg;
  document.getElementById('btn-confirmar-ok').onclick = () => executarExcluir(dados.id);
  abrirModal('modal-confirmar');
}

async function executarExcluir(id) {
  try {
    await DB.excluirPessoa(usuarioAtual.id, id);
    toast('Membro excluído.', 'sucesso');
    fecharModal('modal-confirmar');
    carregarArvore();
  } catch (err) {
    toast('Erro: ' + err.message, 'erro');
    fecharModal('modal-confirmar');
  }
}

// ═══════════════════════════════════════════════════════════
// BUSCA GLOBAL
// ═══════════════════════════════════════════════════════════
function abrirBusca() {
  document.getElementById('busca-termo').value = '';
  document.getElementById('busca-resultados').innerHTML = '';
  abrirModal('modal-busca');
  setTimeout(() => document.getElementById('busca-termo').focus(), 100);
}

let _buscaTimer = null;
async function executarBusca(termo) {
  clearTimeout(_buscaTimer);
  if (termo.length < 2) {
    document.getElementById('busca-resultados').innerHTML = ''; return;
  }
  _buscaTimer = setTimeout(async () => {
    const resultados = await DB.buscar(usuarioAtual.id, termo);
    const container  = document.getElementById('busca-resultados');
    container.innerHTML = '';

    if (!resultados.length) {
      container.innerHTML = '<p style="color:#757575;padding:10px">Nenhum resultado.</p>';
      return;
    }
    resultados.forEach(p => {
      const el = document.createElement('div');
      el.className = 'busca-item';
      el.innerHTML = `
        <span class="badge badge-${p.modelo_bicicleta}">${escHTML(p.modelo_bicicleta)}</span>
        <div class="busca-item-info">
          <div class="busca-item-nome">${escHTML(p.nome)}</div>
          <div class="busca-item-tel">${escHTML(p.telefone)}</div>
        </div>`;
      el.onclick = () => {
        fecharModal('modal-busca');
        abrirFormEditar(p);
      };
      container.appendChild(el);
    });
  }, 300);
}

// ═══════════════════════════════════════════════════════════
// HISTÓRICO DE MODELOS
// ═══════════════════════════════════════════════════════════
async function abrirHistorico() {
  abrirModal('modal-historico');
  document.getElementById('historico-lista').innerHTML =
    '<div style="padding:20px;text-align:center"><div class="spinner"></div></div>';

  const registros = await DB.historico(usuarioAtual.id);
  const container = document.getElementById('historico-lista');
  container.innerHTML = '';

  if (!registros.length) {
    container.innerHTML = '<p style="color:#757575;padding:16px">Nenhuma troca registrada ainda.</p>';
    return;
  }
  registros.forEach(h => {
    const el = document.createElement('div');
    el.className = 'historico-item';
    const dt = new Date(h.alterado_em).toLocaleString('pt-BR');
    el.innerHTML = `
      <span><strong>${escHTML(h.nome_pessoa)}</strong></span>
      <span class="badge badge-${h.modelo_anterior}">${escHTML(h.modelo_anterior)}</span>
      <span class="historico-seta">→</span>
      <span class="badge badge-${h.modelo_novo}">${escHTML(h.modelo_novo)}</span>
      <span class="historico-data">${dt}</span>`;
    container.appendChild(el);
  });
}

// ═══════════════════════════════════════════════════════════
// ZOOM E NAVEGAÇÃO
// ═══════════════════════════════════════════════════════════
function zoom(delta) {
  const svg = document.getElementById('svg-arvore');
  if (!svg) return;
  escalaAtual = Math.max(0.2, Math.min(3, escalaAtual + delta));
  const g = svg.querySelector('g');
  if (g) {
    const atual = g.getAttribute('transform') || '';
    g.setAttribute('transform',
      atual.replace(/scale\([^)]*\)/, '').trim() + ` scale(${escalaAtual.toFixed(2)})`);
  }
}

function ajustarTela() {
  const svg = document.getElementById('svg-arvore');
  const c   = document.getElementById('arvore-container');
  if (!svg || !c) return;
  const svgW = parseFloat(svg.getAttribute('width')) || 800;
  const svgH = parseFloat(svg.getAttribute('height')) || 600;
  escalaAtual = Math.min(c.clientWidth / svgW, c.clientHeight / svgH, 1) * 0.95;
  svg.setAttribute('width',  svgW * escalaAtual);
  svg.setAttribute('height', svgH * escalaAtual);
  const g = svg.querySelector('g');
  if (g) {
    const semScale = (g.getAttribute('transform') || '').replace(/scale\([^)]*\)/, '').trim();
    g.setAttribute('transform', semScale + ` scale(${escalaAtual.toFixed(2)})`);
  }
}

// Arraste na área da árvore (mouse)
(function habilitarArraste() {
  const c = document.getElementById('arvore-container');
  if (!c) return;
  let arrastando = false, sx, sy, slx, sly;
  c.addEventListener('mousedown', e => {
    if (e.target.closest('.btn-svg')) return;
    arrastando = true; sx = e.clientX; sy = e.clientY;
    slx = c.scrollLeft; sly = c.scrollTop;
  });
  document.addEventListener('mousemove', e => {
    if (!arrastando) return;
    c.scrollLeft = slx - (e.clientX - sx);
    c.scrollTop  = sly - (e.clientY - sy);
  });
  document.addEventListener('mouseup', () => { arrastando = false; });
})();

// ═══════════════════════════════════════════════════════════
// EXPORTAÇÃO — PNG (SVG nativo → Canvas)
// ═══════════════════════════════════════════════════════════
async function salvarPNG() {
  const svg = document.getElementById('svg-arvore');
  if (!svg) { toast('Árvore vazia.', 'aviso'); return; }

  toast('Gerando imagem, aguarde…', 'aviso');

  // Incorpora folha de estilos no SVG para fontes renderizarem corretamente
  const svgClone = svg.cloneNode(true);
  const style = document.createElement('style');
  style.textContent = `
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  `;
  svgClone.insertBefore(style, svgClone.firstChild);

  const svgData = new XMLSerializer().serializeToString(svgClone);
  const svgW    = parseInt(svg.getAttribute('width'))  || 1200;
  const svgH    = parseInt(svg.getAttribute('height')) || 800;

  const canvas  = document.createElement('canvas');
  canvas.width  = svgW * 2;
  canvas.height = svgH * 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const img  = new Image();

  img.onload = () => {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const link = document.createElement('a');
    link.download = `MyTeam_${_nomeArquivo()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast('Imagem salva!', 'sucesso');
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Erro ao gerar imagem.', 'erro'); };
  img.src = url;
}

// Salva também o SVG bruto (alternativa leve e vetorial)
async function salvarSVG() {
  const svg = document.getElementById('svg-arvore');
  if (!svg) { toast('Árvore vazia.', 'aviso'); return; }
  const svgData = new XMLSerializer().serializeToString(svg);
  const blob    = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
  const link    = document.createElement('a');
  link.download = `MyTeam_${_nomeArquivo()}.svg`;
  link.href     = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  toast('SVG salvo!', 'sucesso');
}

// ═══════════════════════════════════════════════════════════
// EXPORTAÇÃO — PDF (jsPDF no cliente)
// ═══════════════════════════════════════════════════════════
async function salvarPDF() {
  if (!arvoreData) { toast('Árvore vazia.', 'aviso'); return; }
  toast('Gerando PDF, aguarde…', 'aviso');

  try {
    const resumo = await DB.resumoPorModelo(usuarioAtual.id);
    const todas  = await DB.construirArvore(usuarioAtual.id); // já tem totais
    let total = 0;
    const contarTodos = n => { total++; (n.filhos||[]).forEach(contarTodos); };
    contarTodos(arvoreData);

    const blob = PDF.gerarPDFCliente(
      arvoreData,
      usuarioAtual.nome_completo,
      usuarioAtual.modelo_bicicleta,
      total,
      resumo
    );

    const link = document.createElement('a');
    link.download = `MyTeam_${_nomeArquivo()}.pdf`;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    toast('PDF salvo!', 'sucesso');
  } catch (err) {
    toast('Erro ao gerar PDF: ' + err.message, 'erro');
  }
}

// ═══════════════════════════════════════════════════════════
// BACKUP JSON
// ═══════════════════════════════════════════════════════════
async function exportarBackup() {
  if (!usuarioAtual) return;
  try {
    const dados = await DB.exportarBackup(usuarioAtual.id);
    const json  = JSON.stringify(dados, null, 2);
    const blob  = new Blob([json], { type: 'application/json' });
    const link  = document.createElement('a');
    link.download = `MyTeam_backup_${_nomeArquivo()}.json`;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    toast('Backup exportado com sucesso!', 'sucesso');
  } catch (err) {
    toast('Erro ao exportar backup: ' + err.message, 'erro');
  }
}

function acionarImportarBackup() {
  document.getElementById('input-importar-backup').click();
}

async function importarBackup(e) {
  const arquivo = e.target.files?.[0];
  if (!arquivo) return;
  e.target.value = ''; // permite reimportar o mesmo arquivo

  const msgEl = document.getElementById('msg-backup');
  if (msgEl) msgEl.textContent = '';

  // Confirmação antes de sobrescrever
  document.getElementById('confirmar-mensagem').textContent =
    `Importar o backup irá SUBSTITUIR toda a sua árvore e histórico atuais. Continuar?`;
  document.getElementById('btn-confirmar-ok').onclick = async () => {
    fecharModal('modal-confirmar');
    try {
      const texto  = await arquivo.text();
      const dados  = JSON.parse(texto);
      const qtd    = await DB.importarBackup(usuarioAtual.id, dados);

      // Atualiza perfil em memória
      usuarioAtual = await DB.usuarioPorId(usuarioAtual.id);
      document.getElementById('nome-logado').textContent = usuarioAtual.nome_completo;

      toast(`Backup importado! ${qtd} membro${qtd !== 1 ? 's' : ''} restaurado${qtd !== 1 ? 's' : ''}.`, 'sucesso');
      carregarArvore();
    } catch (err) {
      toast('Erro ao importar: ' + err.message, 'erro');
    }
  };
  abrirModal('modal-confirmar');
}

// ═══════════════════════════════════════════════════════════
// MODAIS
// ═══════════════════════════════════════════════════════════
function abrirModal(id) {
  document.getElementById(id).classList.remove('oculto');
  document.body.style.overflow = 'hidden';
}
function fecharModal(id) {
  document.getElementById(id).classList.add('oculto');
  document.body.style.overflow = '';
}

document.addEventListener('click', e => {
  if (e.target.classList.contains('modal')) {
    e.target.classList.add('oculto');
    document.body.style.overflow = '';
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.oculto)').forEach(m => {
      m.classList.add('oculto');
    });
    document.body.style.overflow = '';
  }
});

// ═══════════════════════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════════════════════
let _toastTimer = null;
function toast(msg, tipo = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${tipo}`;
  el.classList.remove('oculto');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add('oculto'), 3500);
}

// ═══════════════════════════════════════════════════════════
// UTILITÁRIOS
// ═══════════════════════════════════════════════════════════
function escHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escAttr(str) {
  return String(str ?? '').replace(/'/g, "\\'");
}
function truncar(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}
function quebrarTexto(texto, maxLen) {
  if (texto.length <= maxLen) return [texto];
  const partes = [];
  let atual = '';
  texto.split(' ').forEach(palavra => {
    if ((atual + ' ' + palavra).trim().length <= maxLen)
      atual = (atual + ' ' + palavra).trim();
    else {
      if (atual) partes.push(atual);
      atual = palavra.length > maxLen ? palavra.slice(0, maxLen - 1) + '…' : palavra;
    }
  });
  if (atual) partes.push(atual);
  return partes.slice(0, 2);
}
function limparTel(tel) { return tel.replace(/\D/g, ''); }
function encontrarNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const f of (node.filhos || [])) {
    const r = encontrarNode(f, id);
    if (r) return r;
  }
  return null;
}
function _nomeArquivo() {
  return (usuarioAtual?.nome_completo || 'equipe').replace(/\s+/g, '_');
}
