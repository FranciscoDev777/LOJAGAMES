// ==========================================
// GAMESTORE - SISTEMA DE PERMISSÕES
// ==========================================

// ==========================================
// DADOS DA SESSÃO
// ==========================================

const token = localStorage.getItem("token");

const usuarioSalvo = localStorage.getItem("usuario");

// ==========================================
// VERIFICAR LOGIN
// ==========================================

if (!token || !usuarioSalvo) {
  window.location.href = "/login.html";
}

// ==========================================
// USUÁRIO ATUAL
// ==========================================

let usuarioAtual = null;

try {
  usuarioAtual = JSON.parse(usuarioSalvo);
} catch (erro) {
  localStorage.removeItem("token");

  localStorage.removeItem("usuario");

  window.location.href = "/login.html";
}

// ==========================================
// PERMISSÕES POR CARGO
// ==========================================

const permissoesPorCargo = {
  Administrador: [
    "dashboard",
    "produtos",
    "setores",
    "usuarios",
    "pedidos",
    "acompanhamento",
    "caixa",
    "historico",
    "relatorios",
  ],

  Gerente: [
    "dashboard",
    "produtos",
    "setores",
    "usuarios",
    "pedidos",
    "acompanhamento",
    "caixa",
    "historico",
    "relatorios",
  ],

  Atendente: ["dashboard", "pedidos", "historico"],

  Estoque: ["dashboard", "produtos", "acompanhamento"],

  Caixa: ["dashboard", "caixa", "historico", "acompanhamento"],

  Retirada: ["dashboard", "acompanhamento"],
};

// ==========================================
// VERIFICAR PERMISSÃO DA PÁGINA
// ==========================================

function verificarPermissao(pagina) {
  if (!usuarioAtual) {
    window.location.href = "/login.html";

    return false;
  }

  const cargo = usuarioAtual.cargo;

  const permissoes = permissoesPorCargo[cargo];

  if (!permissoes) {
    alert("Seu cargo não possui permissões configuradas.");

    window.location.href = "/dashboard.html";

    return false;
  }

  if (!permissoes.includes(pagina)) {
    alert("Você não possui permissão para acessar esta página.");

    window.location.href = "/dashboard.html";

    return false;
  }

  return true;
}

// ==========================================
// RETORNAR USUÁRIO ATUAL
// ==========================================

function obterUsuarioAtual() {
  return usuarioAtual;
}

// ==========================================
// LOGOUT
// ==========================================

function sairDoSistema() {
  localStorage.removeItem("token");

  localStorage.removeItem("usuario");

  window.location.href = "/login.html";
}

// ==========================================
// FETCH ORIGINAL
// ==========================================

const fetchOriginal = window.fetch.bind(window);

// ==========================================
// ADICIONAR TOKEN AUTOMATICAMENTE
// ÀS CHAMADAS DA API
// ==========================================

window.fetch = async function (recurso, opcoes = {}) {
  let url = recurso;

  if (recurso instanceof Request) {
    url = recurso.url;
  }

  const ehApi =
    typeof url === "string" &&
    (url.startsWith("/api/") ||
      url === "/api" ||
      url.includes("localhost:3000/api/"));

  if (!ehApi) {
    return fetchOriginal(recurso, opcoes);
  }

  const headers = new Headers(
    opcoes.headers || (recurso instanceof Request ? recurso.headers : {}),
  );

  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const novasOpcoes = {
    ...opcoes,

    headers,
  };

  try {
    const resposta = await fetchOriginal(recurso, novasOpcoes);

    // TOKEN EXPIRADO OU INVÁLIDO

    if (resposta.status === 401) {
      localStorage.removeItem("token");

      localStorage.removeItem("usuario");

      alert("Sua sessão expirou. Faça login novamente.");

      window.location.href = "/login.html";
    }

    return resposta;
  } catch (erro) {
    console.error("Erro de comunicação com a API:", erro);

    throw erro;
  }
};

// ==========================================
// VERIFICAR SE POSSUI CARGO
// ==========================================

function possuiCargo(...cargos) {
  if (!usuarioAtual) {
    return false;
  }

  return cargos.includes(usuarioAtual.cargo);
}

// ==========================================
// VERIFICAR SE É ADMINISTRADOR
// ==========================================

function ehAdministrador() {
  return possuiCargo("Administrador");
}

// ==========================================
// VERIFICAR SE É ADMIN OU GERENTE
// ==========================================

function ehGestor() {
  return possuiCargo("Administrador", "Gerente");
}
