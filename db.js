/* ═══════════════════════════════════════════════════════════════
   MyTeam — Camada de persistência local (IndexedDB)
   Três object stores:
     • usuarios   — perfis de conta (login local por senha hash SHA-256)
     • pessoas    — nós da árvore, vinculados a usuario_id
     • historico  — trocas de modelo, vinculadas a usuario_id + pessoa_id
   Nunca expõe detalhes de implementação do IDB para o app.js.
═══════════════════════════════════════════════════════════════ */

'use strict';

const DB_NOME    = 'myteam';
const DB_VERSAO  = 1;

// ── Abertura do banco ─────────────────────────────────────────
let _db = null;

function abrirDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NOME, DB_VERSAO);

    req.onupgradeneeded = e => {
      const db = e.target.result;

      // usuarios
      if (!db.objectStoreNames.contains('usuarios')) {
        const su = db.createObjectStore('usuarios',
          { keyPath: 'id', autoIncrement: true });
        su.createIndex('login', 'login', { unique: true });
      }

      // pessoas
      if (!db.objectStoreNames.contains('pessoas')) {
        const sp = db.createObjectStore('pessoas',
          { keyPath: 'id', autoIncrement: true });
        sp.createIndex('usuario_id', 'usuario_id', { unique: false });
        sp.createIndex('usuario_pai', ['usuario_id', 'pai_id'], { unique: false });
      }

      // historico
      if (!db.objectStoreNames.contains('historico')) {
        const sh = db.createObjectStore('historico',
          { keyPath: 'id', autoIncrement: true });
        sh.createIndex('usuario_id', 'usuario_id', { unique: false });
        sh.createIndex('pessoa_id',  'pessoa_id',  { unique: false });
      }
    };

    req.onsuccess  = e => { _db = e.target.result; resolve(_db); };
    req.onerror    = e => reject(e.target.error);
  });
}

// ── Helpers IDB ───────────────────────────────────────────────
function tx(stores, modo = 'readonly') {
  return abrirDB().then(db => db.transaction(stores, modo));
}

function promReq(req) {
  return new Promise((res, rej) => {
    req.onsuccess = e => res(e.target.result);
    req.onerror   = e => rej(e.target.error);
  });
}

function getAll(store, indexNome, valor) {
  return abrirDB().then(db => {
    const t = db.transaction(store, 'readonly');
    const s = t.objectStore(store);
    const req = indexNome
      ? s.index(indexNome).getAll(valor)
      : s.getAll();
    return promReq(req);
  });
}

function getOne(store, chave) {
  return abrirDB().then(db =>
    promReq(db.transaction(store, 'readonly').objectStore(store).get(chave))
  );
}

function put(store, obj) {
  return abrirDB().then(db =>
    promReq(db.transaction(store, 'readwrite').objectStore(store).put(obj))
  );
}

function del(store, chave) {
  return abrirDB().then(db =>
    promReq(db.transaction(store, 'readwrite').objectStore(store).delete(chave))
  );
}

// ── Hash de senha (SHA-256 nativo via Web Crypto) ─────────────
async function hashSenha(senha) {
  const enc  = new TextEncoder().encode(senha);
  const buf  = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verificarSenha(senha, hashArmazenado) {
  return (await hashSenha(senha)) === hashArmazenado;
}

// ══════════════════════════════════════════════════════════════
// USUÁRIOS
// ══════════════════════════════════════════════════════════════

/** Retorna o usuário pelo campo login (único). */
async function dbBuscarPorLogin(login) {
  const db = await abrirDB();
  const t  = db.transaction('usuarios', 'readonly');
  return promReq(t.objectStore('usuarios').index('login').get(login.trim()));
}

/** Cria conta. Lança erro se login já existe. */
async function dbCriarUsuario({ login, senha, nome, telefone, modelo }) {
  const existe = await dbBuscarPorLogin(login);
  if (existe) throw new Error('Usuário ou e-mail já cadastrado.');

  const hash = await hashSenha(senha);
  const id = await put('usuarios', {
    login: login.trim(),
    senha_hash: hash,
    nome_completo: nome.trim(),
    telefone: telefone.trim(),
    modelo_bicicleta: modelo.toUpperCase(),
    criado_em: new Date().toISOString(),
  });
  return { id, login, nome, telefone, modelo };
}

/** Autentica. Retorna o objeto do usuário (sem senha_hash) ou lança erro. */
async function dbLogin(login, senha) {
  const u = await dbBuscarPorLogin(login);
  if (!u) throw new Error('Usuário ou senha incorretos.');
  const ok = await verificarSenha(senha, u.senha_hash);
  if (!ok)  throw new Error('Usuário ou senha incorretos.');
  const { senha_hash, ...pub } = u;
  return pub;
}

/** Busca usuário por id sem expor o hash. */
async function dbUsuarioPorId(id) {
  const u = await getOne('usuarios', id);
  if (!u) return null;
  const { senha_hash, ...pub } = u;
  return pub;
}

/** Atualiza perfil e devolve o objeto atualizado. */
async function dbAtualizarPerfil(id, { nome, telefone, modelo }) {
  const u = await getOne('usuarios', id);
  if (!u) throw new Error('Usuário não encontrado.');
  const atualizado = {
    ...u,
    nome_completo: nome.trim(),
    telefone: telefone.trim(),
    modelo_bicicleta: modelo.toUpperCase(),
  };
  await put('usuarios', atualizado);
  const { senha_hash, ...pub } = atualizado;
  return pub;
}

// ══════════════════════════════════════════════════════════════
// PESSOAS / ÁRVORE
// ══════════════════════════════════════════════════════════════

/** Retorna todas as pessoas do usuário (lista plana). */
function dbListarPessoas(usuarioId) {
  return getAll('pessoas', 'usuario_id', usuarioId);
}

/** Busca pessoa por id, verificando que pertence ao usuário. */
async function dbPessoaPorId(id, usuarioId) {
  const p = await getOne('pessoas', id);
  if (!p || p.usuario_id !== usuarioId) return null;
  return p;
}

/** Retorna o nó raiz do usuário. */
async function dbRaiz(usuarioId) {
  const todas = await dbListarPessoas(usuarioId);
  return todas.find(p => p.eh_raiz) || null;
}

/** Cria o nó raiz no cadastro. */
async function dbCriarRaiz(usuarioId, { nome, telefone, modelo }) {
  const id = await put('pessoas', {
    usuario_id: usuarioId,
    eh_raiz: true,
    nome: nome.trim(),
    telefone: telefone.trim(),
    modelo_bicicleta: modelo.toUpperCase(),
    pai_id: null,
    data_cadastro: new Date().toISOString(),
    data_atualizacao_modelo: new Date().toISOString(),
  });
  return id;
}

/** Adiciona membro. Valida que o pai pertence ao usuário. */
async function dbAdicionarPessoa(usuarioId, { nome, telefone, modelo, paiId }) {
  if (paiId != null) {
    const pai = await dbPessoaPorId(paiId, usuarioId);
    if (!pai) throw new Error('Responsável não encontrado ou não pertence a esta conta.');
  }
  const id = await put('pessoas', {
    usuario_id: usuarioId,
    eh_raiz: false,
    nome: nome.trim(),
    telefone: telefone.trim(),
    modelo_bicicleta: modelo.toUpperCase(),
    pai_id: paiId ?? null,
    data_cadastro: new Date().toISOString(),
    data_atualizacao_modelo: new Date().toISOString(),
  });
  return id;
}

/** Edita nome/telefone/modelo. Registra histórico se modelo mudou. */
async function dbEditarPessoa(usuarioId, id, { nome, telefone, modelo }) {
  const p = await dbPessoaPorId(id, usuarioId);
  if (!p) throw new Error('Pessoa não encontrada.');

  const modeloNovo = modelo.toUpperCase();
  if (p.modelo_bicicleta !== modeloNovo) {
    await put('historico', {
      usuario_id: usuarioId,
      pessoa_id: id,
      nome_pessoa: p.nome,
      modelo_anterior: p.modelo_bicicleta,
      modelo_novo: modeloNovo,
      alterado_em: new Date().toISOString(),
    });
  }

  await put('pessoas', {
    ...p,
    nome: nome.trim(),
    telefone: telefone.trim(),
    modelo_bicicleta: modeloNovo,
    data_atualizacao_modelo: p.modelo_bicicleta !== modeloNovo
      ? new Date().toISOString()
      : p.data_atualizacao_modelo,
  });
}

/** Sincroniza o nó raiz com o perfil (chamado ao salvar perfil). */
async function dbSincronizarRaiz(usuarioId, { nome, telefone, modelo }) {
  const raiz = await dbRaiz(usuarioId);
  if (!raiz) return;
  await dbEditarPessoa(usuarioId, raiz.id, { nome, telefone, modelo });
}

/** Exclui pessoa e toda a subárvore (recursivo). */
async function dbExcluirPessoa(usuarioId, id) {
  const p = await dbPessoaPorId(id, usuarioId);
  if (!p) throw new Error('Pessoa não encontrada.');
  if (p.eh_raiz) throw new Error('Não é possível excluir o nó raiz.');

  // Coleta todos os descendentes
  const todas = await dbListarPessoas(usuarioId);
  const aExcluir = _coletarSubarvore(id, todas);
  aExcluir.push(id);

  for (const pid of aExcluir) {
    await del('pessoas', pid);
    // Remove histórico vinculado
    const hist = await getAll('historico', 'pessoa_id', pid);
    for (const h of hist) await del('historico', h.id);
  }
}

function _coletarSubarvore(paiId, todas) {
  const filhos = todas.filter(p => p.pai_id === paiId);
  let ids = filhos.map(f => f.id);
  for (const f of filhos) ids = ids.concat(_coletarSubarvore(f.id, todas));
  return ids;
}

/** Move pessoa para novo pai. Verifica ciclo. */
async function dbMoverPessoa(usuarioId, id, novoPaiId) {
  const p = await dbPessoaPorId(id, usuarioId);
  if (!p)       throw new Error('Pessoa não encontrada.');
  if (p.eh_raiz) throw new Error('Não é possível mover o nó raiz.');

  if (novoPaiId != null) {
    const novoPai = await dbPessoaPorId(novoPaiId, usuarioId);
    if (!novoPai) throw new Error('Novo responsável não encontrado.');

    const todas = await dbListarPessoas(usuarioId);
    if (_estaNaSubarvore(novoPaiId, id, todas))
      throw new Error('Não é possível mover: o destino está dentro da subárvore desta pessoa.');
  }

  await put('pessoas', { ...p, pai_id: novoPaiId ?? null });
}

function _estaNaSubarvore(candidatoId, raizId, todas) {
  if (candidatoId === raizId) return true;
  const filhos = todas.filter(p => p.pai_id === raizId);
  return filhos.some(f => _estaNaSubarvore(candidatoId, f.id, todas));
}

// ── Contagens ─────────────────────────────────────────────────
function _contarSubarvore(id, todas) {
  const filhos = todas.filter(p => p.pai_id === id);
  let total = filhos.length;
  for (const f of filhos) total += _contarSubarvore(f.id, todas);
  return total;
}

// ── Construção da árvore hierárquica (objeto aninhado) ────────
async function dbConstruirArvore(usuarioId) {
  const todas = await dbListarPessoas(usuarioId);
  if (!todas.length) return null;
  const raiz = todas.find(p => p.eh_raiz);
  if (!raiz) return null;
  return _nodeDict(raiz, todas);
}

function _nodeDict(pessoa, todas) {
  const filhos = todas.filter(p => p.pai_id === pessoa.id);
  const filhosDict = filhos.map(f => _nodeDict(f, todas));
  const totalRede = filhosDict.reduce((s, f) => s + 1 + f.total_rede, 0);
  return {
    id: pessoa.id,
    usuario_id: pessoa.usuario_id,
    eh_raiz: pessoa.eh_raiz,
    nome: pessoa.nome,
    telefone: pessoa.telefone,
    modelo_bicicleta: pessoa.modelo_bicicleta,
    pai_id: pessoa.pai_id,
    data_cadastro: pessoa.data_cadastro,
    data_atualizacao_modelo: pessoa.data_atualizacao_modelo,
    diretos: filhos.length,
    total_rede: totalRede,
    filhos: filhosDict,
  };
}

// ── Busca ─────────────────────────────────────────────────────
async function dbBuscar(usuarioId, termo) {
  const todas = await dbListarPessoas(usuarioId);
  const t = termo.toLowerCase();
  return todas.filter(p =>
    p.nome.toLowerCase().includes(t) ||
    p.telefone.toLowerCase().includes(t) ||
    p.modelo_bicicleta.toLowerCase().includes(t)
  );
}

// ── Histórico ─────────────────────────────────────────────────
async function dbHistorico(usuarioId) {
  const registros = await getAll('historico', 'usuario_id', usuarioId);
  return registros.sort((a, b) =>
    new Date(b.alterado_em) - new Date(a.alterado_em)
  );
}

// ── Resumo por modelo ─────────────────────────────────────────
async function dbResumoPorModelo(usuarioId) {
  const todas = await dbListarPessoas(usuarioId);
  const modelos = ['T1','T2','T3','T4','T5','T6','T7','T8','T9','T10','T11'];
  const res = {};
  for (const m of modelos) res[m] = todas.filter(p => p.modelo_bicicleta === m).length;
  return res;
}

// ══════════════════════════════════════════════════════════════
// BACKUP / IMPORTAÇÃO JSON
// ══════════════════════════════════════════════════════════════

/**
 * Exporta TODOS os dados do usuário como objeto JSON.
 * A senha_hash é omitida intencionalmente — o backup não permite
 * recuperar a senha em outro dispositivo, apenas os dados da equipe.
 * O login e um campo `backup_sem_senha: true` são incluídos para
 * que o usuário saiba que precisará redefinir a senha ao importar.
 */
async function dbExportarBackup(usuarioId) {
  const u = await getOne('usuarios', usuarioId);
  if (!u) throw new Error('Usuário não encontrado.');

  const pessoas   = await dbListarPessoas(usuarioId);
  const historico = await getAll('historico', 'usuario_id', usuarioId);

  const { senha_hash, ...perfilPublico } = u;

  return {
    versao: 1,
    exportado_em: new Date().toISOString(),
    backup_sem_senha: true,
    perfil: perfilPublico,
    pessoas,
    historico,
  };
}

/**
 * Importa um backup JSON na conta LOGADA.
 * Apaga toda a árvore e histórico do usuário atual e substitui
 * pelos dados do arquivo, mantendo o usuário/senha já cadastrado.
 * Retorna o número de pessoas importadas.
 */
async function dbImportarBackup(usuarioIdAtual, dados) {
  if (!dados?.versao || !Array.isArray(dados.pessoas))
    throw new Error('Arquivo de backup inválido ou corrompido.');

  // Apaga pessoas e histórico actuais
  const pessoasAtuais   = await dbListarPessoas(usuarioIdAtual);
  const historicoAtual  = await getAll('historico', 'usuario_id', usuarioIdAtual);
  for (const p of pessoasAtuais)  await del('pessoas',  p.id);
  for (const h of historicoAtual) await del('historico', h.id);

  // Mapa de ids antigos → novos (os ids do backup podem colidir com IDs locais)
  const mapaIds = {};

  // Importa pessoas em ordem de data_cadastro para respeitar hierarquia
  const ordenadas = [...dados.pessoas].sort((a, b) =>
    new Date(a.data_cadastro) - new Date(b.data_cadastro)
  );

  for (const p of ordenadas) {
    const idOriginal = p.id;
    const novoId = await put('pessoas', {
      // Não inclui o id original — IDB gera novo autoincrement
      usuario_id: usuarioIdAtual,
      eh_raiz: p.eh_raiz,
      nome: p.nome,
      telefone: p.telefone,
      modelo_bicicleta: p.modelo_bicicleta,
      // pai_id será corrigido em seguida
      pai_id: p.pai_id,
      data_cadastro: p.data_cadastro,
      data_atualizacao_modelo: p.data_atualizacao_modelo,
    });
    mapaIds[idOriginal] = novoId;
  }

  // Corrige pai_id com os novos IDs
  const novasPessoas = await dbListarPessoas(usuarioIdAtual);
  for (const p of novasPessoas) {
    if (p.pai_id != null && mapaIds[p.pai_id] != null) {
      await put('pessoas', { ...p, pai_id: mapaIds[p.pai_id] });
    }
  }

  // Importa histórico com IDs corrigidos
  for (const h of (dados.historico || [])) {
    const novaPessoaId = mapaIds[h.pessoa_id];
    if (!novaPessoaId) continue;
    await put('historico', {
      usuario_id: usuarioIdAtual,
      pessoa_id: novaPessoaId,
      nome_pessoa: h.nome_pessoa,
      modelo_anterior: h.modelo_anterior,
      modelo_novo: h.modelo_novo,
      alterado_em: h.alterado_em,
    });
  }

  // Atualiza perfil com os dados do backup (exceto login/senha)
  if (dados.perfil) {
    const u = await getOne('usuarios', usuarioIdAtual);
    if (u) {
      await put('usuarios', {
        ...u,
        nome_completo: dados.perfil.nome_completo ?? u.nome_completo,
        telefone: dados.perfil.telefone ?? u.telefone,
        modelo_bicicleta: dados.perfil.modelo_bicicleta ?? u.modelo_bicicleta,
      });
    }
  }

  return dados.pessoas.length;
}

// ══════════════════════════════════════════════════════════════
// SESSÃO LOCAL (sessionStorage + localStorage)
// ══════════════════════════════════════════════════════════════
// Sem cookies HttpOnly — a sessão é simplesmente o id do usuário
// guardado no storage do navegador.

const CHAVE_SESSAO   = 'myteam_uid';
const CHAVE_LEMBRAR  = 'myteam_uid_lembrar';

function sessaoSalvar(usuarioId, lembrar) {
  if (lembrar) {
    localStorage.setItem(CHAVE_LEMBRAR, String(usuarioId));
    sessionStorage.removeItem(CHAVE_SESSAO);
  } else {
    sessionStorage.setItem(CHAVE_SESSAO, String(usuarioId));
    localStorage.removeItem(CHAVE_LEMBRAR);
  }
}

function sessaoObterUid() {
  const ss = sessionStorage.getItem(CHAVE_SESSAO);
  if (ss) return parseInt(ss, 10);
  const ls = localStorage.getItem(CHAVE_LEMBRAR);
  if (ls) return parseInt(ls, 10);
  return null;
}

function sessaoDestruir() {
  sessionStorage.removeItem(CHAVE_SESSAO);
  localStorage.removeItem(CHAVE_LEMBRAR);
}

// Exportações usadas pelo app.js
window.DB = {
  // Auth
  criarUsuario:     dbCriarUsuario,
  login:            dbLogin,
  usuarioPorId:     dbUsuarioPorId,
  atualizarPerfil:  dbAtualizarPerfil,
  // Árvore
  construirArvore:  dbConstruirArvore,
  pessoaPorId:      dbPessoaPorId,
  criarRaiz:        dbCriarRaiz,
  adicionarPessoa:  dbAdicionarPessoa,
  editarPessoa:     dbEditarPessoa,
  sincronizarRaiz:  dbSincronizarRaiz,
  excluirPessoa:    dbExcluirPessoa,
  moverPessoa:      dbMoverPessoa,
  buscar:           dbBuscar,
  historico:        dbHistorico,
  resumoPorModelo:  dbResumoPorModelo,
  // Backup
  exportarBackup:   dbExportarBackup,
  importarBackup:   dbImportarBackup,
  // Sessão
  sessaoSalvar,
  sessaoObterUid,
  sessaoDestruir,
};
