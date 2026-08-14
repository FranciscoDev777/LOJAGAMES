const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();

const PORT = 3000;
const JWT_SECRET = "gamestore-secret-key";

// ==========================================
// MIDDLEWARES
// ==========================================

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, "public")));

// ==========================================
// BANCO DE DADOS
// ==========================================

const db = new sqlite3.Database("./gamestore.db", (err) => {
  if (err) {
    console.error("Erro ao conectar ao banco:", err.message);
  } else {
    console.log("Banco de dados conectado.");
  }
});

db.run("PRAGMA foreign_keys = ON");

// ==========================================
// TABELAS
// ==========================================

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      cargo TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS setores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      descricao TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS produtos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL,
      plataforma TEXT,
      descricao TEXT,
      preco REAL NOT NULL,
      estoque INTEGER NOT NULL DEFAULT 0,
      setor_id INTEGER,

      FOREIGN KEY (setor_id)
      REFERENCES setores(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      senha_cliente TEXT NOT NULL,
      cliente TEXT,
      observacao TEXT,
      forma_pagamento TEXT,

      status TEXT NOT NULL
      DEFAULT 'Recebido',

      valor_total REAL NOT NULL
      DEFAULT 0,

      pago INTEGER NOT NULL
      DEFAULT 0,

      retirado INTEGER NOT NULL
      DEFAULT 0,

      data_criacao DATETIME
      DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS itens_pedido (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      pedido_id INTEGER NOT NULL,
      produto_id INTEGER NOT NULL,

      quantidade INTEGER NOT NULL,
      preco_unitario REAL NOT NULL,
      subtotal REAL NOT NULL,

      FOREIGN KEY (pedido_id)
      REFERENCES pedidos(id),

      FOREIGN KEY (produto_id)
      REFERENCES produtos(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS caixa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      pedido_id INTEGER,

      tipo TEXT NOT NULL,
      valor REAL NOT NULL,

      forma_pagamento TEXT,
      descricao TEXT,

      data_movimentacao DATETIME
      DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (pedido_id)
      REFERENCES pedidos(id)
    )
  `);

  console.log("Tabelas verificadas/criadas.");
});

// ==========================================
// ADMIN PADRÃO
// ==========================================

function criarAdmin() {
  db.get(
    `
    SELECT *
    FROM usuarios
    WHERE email = ?
    `,
    ["admin@gamestore.com"],
    async (err, usuario) => {
      if (err) {
        console.error("Erro ao verificar administrador:", err.message);

        return;
      }

      if (!usuario) {
        try {
          const senha = await bcrypt.hash("123456", 10);

          db.run(
            `
            INSERT INTO usuarios
            (
              nome,
              email,
              senha,
              cargo
            )
            VALUES (?, ?, ?, ?)
            `,
            ["Administrador", "admin@gamestore.com", senha, "Administrador"],
            (err) => {
              if (err) {
                console.error("Erro ao criar administrador:", err.message);
              } else {
                console.log("Administrador padrão criado.");
              }
            },
          );
        } catch (erro) {
          console.error(erro);
        }
      }
    },
  );
}

criarAdmin();

// ==========================================
// AUTENTICAÇÃO
// ==========================================

function autenticarToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      mensagem: "Token não informado.",
    });
  }

  const partes = authHeader.split(" ");

  if (partes.length !== 2 || partes[0] !== "Bearer") {
    return res.status(401).json({
      mensagem: "Token inválido.",
    });
  }

  const token = partes[1];

  jwt.verify(token, JWT_SECRET, (err, usuario) => {
    if (err) {
      return res.status(403).json({
        mensagem: "Token inválido ou expirado.",
      });
    }

    req.usuario = usuario;

    next();
  });
}

// ==========================================
// PERMISSÃO POR CARGO
// ==========================================

function permitirCargos(...cargos) {
  return function (req, res, next) {
    if (!req.usuario || !cargos.includes(req.usuario.cargo)) {
      return res.status(403).json({
        mensagem: "Você não possui permissão para realizar esta ação.",
      });
    }

    next();
  };
}

// ==========================================
// TESTE
// ==========================================

app.get("/api", (req, res) => {
  res.json({
    mensagem: "API GameStore funcionando!",
  });
});

// ==========================================
// LOGIN
// ==========================================

app.post("/api/login", (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({
      mensagem: "Informe o e-mail e a senha.",
    });
  }

  db.get(
    `
      SELECT *
      FROM usuarios
      WHERE email = ?
      `,
    [email.trim().toLowerCase()],
    async (err, usuario) => {
      if (err || !usuario) {
        return res.status(401).json({
          mensagem: "E-mail ou senha incorretos.",
        });
      }

      const senhaCorreta = await bcrypt.compare(senha, usuario.senha);

      if (!senhaCorreta) {
        return res.status(401).json({
          mensagem: "E-mail ou senha incorretos.",
        });
      }

      const token = jwt.sign(
        {
          id: usuario.id,

          nome: usuario.nome,

          email: usuario.email,

          cargo: usuario.cargo,
        },

        JWT_SECRET,

        {
          expiresIn: "8h",
        },
      );

      res.json({
        mensagem: "Login realizado com sucesso.",

        token,

        usuario: {
          id: usuario.id,

          nome: usuario.nome,

          email: usuario.email,

          cargo: usuario.cargo,
        },
      });
    },
  );
});

// ==========================================
// USUÁRIO LOGADO
// ==========================================

app.get("/api/me", autenticarToken, (req, res) => {
  res.json({
    usuario: req.usuario,
  });
});

// ==========================================
// USUÁRIOS
// ==========================================

app.get(
  "/api/usuarios",

  autenticarToken,

  permitirCargos("Administrador", "Gerente"),

  (req, res) => {
    db.all(
      `
      SELECT
        id,
        nome,
        email,
        cargo

      FROM usuarios

      ORDER BY nome
      `,
      [],
      (err, usuarios) => {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao buscar usuários.",
          });
        }

        res.json(usuarios);
      },
    );
  },
);

app.post(
  "/api/usuarios",

  autenticarToken,

  permitirCargos("Administrador", "Gerente"),

  async (req, res) => {
    const { nome, email, senha, cargo } = req.body;

    if (!nome || !email || !senha || !cargo) {
      return res.status(400).json({
        mensagem: "Preencha todos os campos.",
      });
    }

    const cargos = [
      "Administrador",
      "Gerente",
      "Atendente",
      "Estoque",
      "Caixa",
      "Retirada",
    ];

    if (!cargos.includes(cargo)) {
      return res.status(400).json({
        mensagem: "Cargo inválido.",
      });
    }

    const emailNormalizado = email.trim().toLowerCase();

    db.get(
      `
      SELECT id
      FROM usuarios
      WHERE email = ?
      `,
      [emailNormalizado],
      async (err, existente) => {
        if (existente) {
          return res.status(409).json({
            mensagem: "Este e-mail já está cadastrado.",
          });
        }

        const senhaHash = await bcrypt.hash(senha, 10);

        db.run(
          `
          INSERT INTO usuarios
          (
            nome,
            email,
            senha,
            cargo
          )
          VALUES (?, ?, ?, ?)
          `,
          [nome.trim(), emailNormalizado, senhaHash, cargo],
          function (err) {
            if (err) {
              return res.status(500).json({
                mensagem: "Erro ao cadastrar usuário.",
              });
            }

            res.status(201).json({
              mensagem: "Usuário cadastrado com sucesso.",

              usuario: {
                id: this.lastID,

                nome: nome.trim(),

                email: emailNormalizado,

                cargo,
              },
            });
          },
        );
      },
    );
  },
);

// ==========================================
// PRODUTOS
// ==========================================

app.get(
  "/api/produtos",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Estoque", "Atendente"),

  (req, res) => {
    db.all(
      `
      SELECT
        produtos.*,
        setores.nome
        AS setor_nome

      FROM produtos

      LEFT JOIN setores
      ON produtos.setor_id =
      setores.id

      ORDER BY produtos.id DESC
      `,
      [],
      (err, produtos) => {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao buscar produtos.",
          });
        }

        res.json(produtos);
      },
    );
  },
);

app.post(
  "/api/produtos",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Estoque"),

  (req, res) => {
    const { nome, categoria, plataforma, descricao, preco, estoque, setor_id } =
      req.body;

    if (!nome || !categoria || preco === undefined) {
      return res.status(400).json({
        mensagem: "Nome, categoria e preço são obrigatórios.",
      });
    }

    const precoNumero = Number(preco);

    const estoqueNumero = Number(estoque || 0);

    db.run(
      `
      INSERT INTO produtos
      (
        nome,
        categoria,
        plataforma,
        descricao,
        preco,
        estoque,
        setor_id
      )

      VALUES
      (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        nome.trim(),
        categoria,
        plataforma || "",
        descricao || "",
        precoNumero,
        estoqueNumero,
        setor_id || null,
      ],
      function (err) {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao cadastrar produto.",
          });
        }

        res.status(201).json({
          mensagem: "Produto cadastrado com sucesso.",

          id: this.lastID,
        });
      },
    );
  },
);

// ==========================================
// SETORES
// ==========================================

app.get(
  "/api/setores",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Estoque"),

  (req, res) => {
    db.all(
      `
      SELECT *
      FROM setores
      ORDER BY nome
      `,
      [],
      (err, setores) => {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao buscar setores.",
          });
        }

        res.json(setores);
      },
    );
  },
);

app.post(
  "/api/setores",

  autenticarToken,

  permitirCargos("Administrador", "Gerente"),

  (req, res) => {
    const { nome, descricao } = req.body;

    if (!nome) {
      return res.status(400).json({
        mensagem: "Nome obrigatório.",
      });
    }

    db.run(
      `
      INSERT INTO setores
      (
        nome,
        descricao
      )
      VALUES (?, ?)
      `,
      [nome.trim(), descricao || ""],
      function (err) {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao cadastrar setor.",
          });
        }

        res.status(201).json({
          mensagem: "Setor cadastrado com sucesso.",

          id: this.lastID,
        });
      },
    );
  },
);

// ==========================================
// PEDIDOS
// ==========================================

app.get(
  "/api/pedidos",

  autenticarToken,

  permitirCargos(
    "Administrador",
    "Gerente",
    "Atendente",
    "Estoque",
    "Caixa",
    "Retirada",
  ),

  (req, res) => {
    db.all(
      `
      SELECT *
      FROM pedidos
      ORDER BY id DESC
      `,
      [],
      (err, pedidos) => {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao buscar pedidos.",
          });
        }

        res.json(pedidos);
      },
    );
  },
);

// ==========================================
// CRIAR PEDIDO
// ==========================================

app.post(
  "/api/pedidos",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Atendente"),

  (req, res) => {
    const { cliente, senha_cliente, observacao, forma_pagamento, itens } =
      req.body;

    if (!senha_cliente) {
      return res.status(400).json({
        mensagem: "Informe a senha do cliente.",
      });
    }

    if (!Array.isArray(itens) || itens.length === 0) {
      return res.status(400).json({
        mensagem: "Adicione produtos ao pedido.",
      });
    }

    let valorTotal = 0;

    const itensCalculados = [];

    function processar(index) {
      if (index >= itens.length) {
        salvarPedido();
        return;
      }

      const item = itens[index];

      db.get(
        `
        SELECT *
        FROM produtos
        WHERE id = ?
        `,
        [item.produto_id],
        (err, produto) => {
          if (err || !produto) {
            return res.status(400).json({
              mensagem: "Produto não encontrado.",
            });
          }

          const quantidade = Number(item.quantidade);

          if (quantidade <= 0) {
            return res.status(400).json({
              mensagem: "Quantidade inválida.",
            });
          }

          if (produto.estoque < quantidade) {
            return res.status(400).json({
              mensagem: `Estoque insuficiente para ${produto.nome}.`,
            });
          }

          const subtotal = Number(produto.preco) * quantidade;

          valorTotal += subtotal;

          itensCalculados.push({
            produto,
            quantidade,
            subtotal,
          });

          processar(index + 1);
        },
      );
    }

    function salvarPedido() {
      db.run(
        `
        INSERT INTO pedidos
        (
          senha_cliente,
          cliente,
          observacao,
          forma_pagamento,
          valor_total
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        [
          senha_cliente,
          cliente || "",
          observacao || "",
          forma_pagamento || "",
          valorTotal,
        ],
        function (err) {
          if (err) {
            return res.status(500).json({
              mensagem: "Erro ao criar pedido.",
            });
          }

          const pedidoId = this.lastID;

          let concluido = 0;

          itensCalculados.forEach((item) => {
            db.run(
              `
                  INSERT INTO itens_pedido
                  (
                    pedido_id,
                    produto_id,
                    quantidade,
                    preco_unitario,
                    subtotal
                  )

                  VALUES (?, ?, ?, ?, ?)
                  `,
              [
                pedidoId,
                item.produto.id,
                item.quantidade,
                item.produto.preco,
                item.subtotal,
              ],
            );

            db.run(
              `
                  UPDATE produtos
                  SET estoque =
                  estoque - ?
                  WHERE id = ?
                  `,
              [item.quantidade, item.produto.id],
              () => {
                concluido++;

                if (concluido === itensCalculados.length) {
                  res.status(201).json({
                    mensagem: "Pedido criado com sucesso.",

                    pedido_id: pedidoId,

                    valor_total: valorTotal,
                  });
                }
              },
            );
          });
        },
      );
    }

    processar(0);
  },
);

// ==========================================
// STATUS
// ==========================================

app.put(
  "/api/pedidos/:id/status",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Estoque"),

  (req, res) => {
    const { status } = req.body;

    if (
      req.usuario.cargo === "Estoque" &&
      !["Em separação", "Pronto para retirada"].includes(status)
    ) {
      return res.status(403).json({
        mensagem: "Estoque só pode separar ou marcar o pedido como pronto.",
      });
    }

    const statusPermitidos = [
      "Recebido",
      "Em separação",
      "Pronto para retirada",
      "Pago",
      "Finalizado",
      "Cancelado",
    ];

    if (!statusPermitidos.includes(status)) {
      return res.status(400).json({
        mensagem: "Status inválido.",
      });
    }

    db.run(
      `
      UPDATE pedidos
      SET status = ?
      WHERE id = ?
      `,
      [status, req.params.id],
      function (err) {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao alterar status.",
          });
        }

        res.json({
          mensagem: "Status atualizado.",
        });
      },
    );
  },
);

// ==========================================
// PAGAMENTO
// ==========================================

app.post(
  "/api/pedidos/:id/pagamento",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Caixa"),

  (req, res) => {
    const { forma_pagamento } = req.body;

    const formas = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito"];

    if (!formas.includes(forma_pagamento)) {
      return res.status(400).json({
        mensagem: "Forma de pagamento inválida.",
      });
    }

    db.get(
      `
      SELECT *
      FROM pedidos
      WHERE id = ?
      `,
      [req.params.id],
      (err, pedido) => {
        if (err || !pedido) {
          return res.status(404).json({
            mensagem: "Pedido não encontrado.",
          });
        }

        if (pedido.pago) {
          return res.status(400).json({
            mensagem: "Pedido já pago.",
          });
        }

        db.run(
          `
          UPDATE pedidos
          SET
            pago = 1,
            forma_pagamento = ?,
            status = 'Pago'

          WHERE id = ?
          `,
          [forma_pagamento, req.params.id],
          (err) => {
            if (err) {
              return res.status(500).json({
                mensagem: "Erro ao registrar pagamento.",
              });
            }

            db.run(
              `
              INSERT INTO caixa
              (
                pedido_id,
                tipo,
                valor,
                forma_pagamento,
                descricao
              )

              VALUES (?, ?, ?, ?, ?)
              `,
              [
                pedido.id,
                "Entrada",
                pedido.valor_total,
                forma_pagamento,
                `Pagamento pedido #${pedido.id}`,
              ],
              (err) => {
                if (err) {
                  return res.status(500).json({
                    mensagem: "Erro ao registrar no caixa.",
                  });
                }

                res.json({
                  mensagem: "Pagamento registrado com sucesso.",
                });
              },
            );
          },
        );
      },
    );
  },
);

// ==========================================
// RETIRADA
// ==========================================

app.put(
  "/api/pedidos/:id/retirada",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Retirada"),

  (req, res) => {
    db.get(
      `
      SELECT *
      FROM pedidos
      WHERE id = ?
      `,
      [req.params.id],
      (err, pedido) => {
        if (err || !pedido) {
          return res.status(404).json({
            mensagem: "Pedido não encontrado.",
          });
        }

        if (!pedido.pago) {
          return res.status(400).json({
            mensagem: "Pedido precisa estar pago.",
          });
        }

        db.run(
          `
          UPDATE pedidos
          SET
            retirado = 1,
            status = 'Finalizado'

          WHERE id = ?
          `,
          [req.params.id],
          (err) => {
            if (err) {
              return res.status(500).json({
                mensagem: "Erro ao registrar retirada.",
              });
            }

            res.json({
              mensagem: "Pedido finalizado.",
            });
          },
        );
      },
    );
  },
);

// ==========================================
// CAIXA
// ==========================================

app.get(
  "/api/caixa",

  autenticarToken,

  permitirCargos("Administrador", "Gerente", "Caixa"),

  (req, res) => {
    db.all(
      `
      SELECT *
      FROM caixa
      ORDER BY id DESC
      `,
      [],
      (err, movimentacoes) => {
        if (err) {
          return res.status(500).json({
            mensagem: "Erro ao buscar caixa.",
          });
        }

        res.json(movimentacoes);
      },
    );
  },
);

// ==========================================
// FUNÇÃO RESUMO
// ==========================================

function gerarResumo(callback) {
  const dados = {};

  db.get(
    `
    SELECT
      COUNT(*) AS total_vendas,

      COALESCE(
        SUM(valor_total),
        0
      ) AS faturamento

    FROM pedidos

    WHERE pago = 1
    `,
    [],
    (err, vendas) => {
      if (err) {
        return callback(err);
      }

      dados.total_vendas = vendas.total_vendas;

      dados.faturamento = vendas.faturamento;

      db.get(
        `
        SELECT
        COUNT(*) AS total_produtos
        FROM produtos
        `,
        [],
        (err, produtos) => {
          if (err) {
            return callback(err);
          }

          dados.total_produtos = produtos.total_produtos;

          db.get(
            `
            SELECT
            COUNT(*) AS pedidos_abertos

            FROM pedidos

            WHERE
              status != 'Finalizado'
              AND
              status != 'Cancelado'
            `,
            [],
            (err, pedidos) => {
              if (err) {
                return callback(err);
              }

              dados.pedidos_abertos = pedidos.pedidos_abertos;

              callback(null, dados);
            },
          );
        },
      );
    },
  );
}

// ==========================================
// DASHBOARD
// ==========================================

app.get(
  "/api/dashboard/resumo",

  autenticarToken,

  (req, res) => {
    gerarResumo((err, dados) => {
      if (err) {
        return res.status(500).json({
          mensagem: "Erro ao carregar dashboard.",
        });
      }

      const cargo = req.usuario.cargo;

      if (cargo === "Administrador" || cargo === "Gerente") {
        return res.json(dados);
      }

      if (cargo === "Atendente") {
        return res.json({
          pedidos_abertos: dados.pedidos_abertos,
        });
      }

      if (cargo === "Estoque") {
        return res.json({
          total_produtos: dados.total_produtos,

          pedidos_abertos: dados.pedidos_abertos,
        });
      }

      if (cargo === "Caixa") {
        return res.json({
          total_vendas: dados.total_vendas,

          faturamento: dados.faturamento,
        });
      }

      if (cargo === "Retirada") {
        return res.json({
          pedidos_abertos: dados.pedidos_abertos,
        });
      }

      return res.status(403).json({
        mensagem: "Cargo sem acesso.",
      });
    });
  },
);

// ==========================================
// RELATÓRIO GERENCIAL
// ==========================================

app.get(
  "/api/relatorios/resumo",

  autenticarToken,

  permitirCargos("Administrador", "Gerente"),

  (req, res) => {
    gerarResumo((err, dados) => {
      if (err) {
        return res.status(500).json({
          mensagem: "Erro ao gerar relatório.",
        });
      }

      res.json(dados);
    });
  },
);

// ==========================================
// HOME
// ==========================================

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

// ==========================================
// 404 API
// ==========================================

app.use("/api", (req, res) => {
  res.status(404).json({
    mensagem: "Rota não encontrada.",
  });
});

// ==========================================
// SERVIDOR
// ==========================================

app.listen(PORT, () => {
  console.log("");
  console.log("==============================");

  console.log("      GAMESTORE ONLINE");

  console.log("==============================");

  console.log(`Servidor: http://localhost:${PORT}`);

  console.log("");
});
