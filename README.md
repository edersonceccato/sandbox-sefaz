# Sandbox SEFAZ/ANTT — Ambiente de Treinamento

API backend que **simula** um emissor de documentos fiscais e de transporte para
**AMBIENTE DE TREINAMENTO**. Ela **nunca** fala com SEFAZ, prefeitura, ANTT ou
qualquer webservice oficial. O sistema cliente manda os dados, a API responde
como se fosse o emissor real (mesmos códigos de status/rejeição, mesmas regras de
prazo e as mesmas dependências entre documentos) e devolve **XML + PDF simulados**.

> ⚠️ **NADA DISSO TEM VALOR FISCAL OU LEGAL.** Todo XML e PDF trazem a marca
> `AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL`. O ambiente fiscal informado é
> sempre `tpAmb = 2` (homologação).

---

## Documentos suportados

| Documento | Emissão | Cancelamento | Regras especiais |
|-----------|:-------:|:------------:|------------------|
| **NF-e** (mod. 55) | ✅ | ✅ (24h) | Finalidade Complementar (`finNFe=2`) exige NF-e referenciada |
| **CT-e** (mod. 57) | ✅ | ✅ (7 dias) | Todos os `tpCTe` e `tpServico`; **bloqueio por MDF-e ativo (528)** |
| **MDF-e** (mod. 58) | ✅ | ✅ (24h) | **Encerramento (132)** + vínculo com CT-e/NF-e transportados |
| **NFS-e** (ABRASF) | ✅ | ✅ (30d, configurável) | Padrão ABRASF (aproximação — ver seção Fontes) |
| **CIOT** (ANTT) | ✅ | ✅ (até 24h antes do início) | **Frete abaixo do piso mínimo bloqueia a geração** |
| **Vale-Pedágio** (ANTT) | ✅ | ✅ | Não permite pagamento em espécie; até o embarque |

### Tipos de CT-e cobertos
- **tpCTe**: `0` Normal · `1` Complemento de Valores · `2` Anulação · `3` Substituto
- **tpServico**: `0` Normal · `1` Subcontratação · `2` Redespacho · `3` Redespacho Intermediário · `4` Multimodal

---

## Stack

- **Node.js + TypeScript**
- **Fastify** (servidor HTTP)
- **Prisma** (ORM) + **PostgreSQL externo** (você fornece a `DATABASE_URL`)
- **Zod** (validação de payload)
- **PDFKit** (geração dos PDFs simulados)
- **PM2** (gerenciamento de processo — `ecosystem.config.js`)

---

## Instalação

### 1. Pré-requisitos
- Node.js 18+
- Um PostgreSQL acessível (você já tem instalado no seu servidor). **Não** usamos
  Docker/Postgres embutido — a API só precisa de uma `DATABASE_URL`.

### 2. Passos

```bash
# 1. Instalar dependências
npm install

# 2. Configurar ambiente
cp .env.example .env
#   edite o .env e aponte DATABASE_URL para o seu Postgres

# 3. Criar as tabelas (escolha UMA opção)
#    a) via Prisma (recomendado — cria e versiona as migrações)
npx prisma migrate deploy
#    b) OU aplicando o SQL manualmente
#       psql "<sua DATABASE_URL>" -f sql/schema.sql

# 4. Gerar o Prisma Client
npm run prisma:generate

# 5a. Rodar em desenvolvimento (hot reload)
npm run dev

# 5b. OU rodar em produção com PM2
npm run build
pm2 start ecosystem.config.js
```

A API sobe em `http://localhost:3333` (configurável via `PORT`/`HOST`).

---

## Variáveis de ambiente (`.env`)

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `DATABASE_URL` | — | **Obrigatória.** Conexão com o Postgres externo. |
| `PORT` | `3333` | Porta da API. |
| `HOST` | `0.0.0.0` | Host de bind. |
| `TP_AMB` | `2` | Ambiente fiscal (2 = homologação/treinamento). |
| `PRAZO_CANCELAMENTO_NFE_HORAS` | `24` | Prazo de cancelamento da NF-e. |
| `PRAZO_CANCELAMENTO_CTE_HORAS` | `168` | Prazo da CT-e (7 dias). |
| `PRAZO_CANCELAMENTO_MDFE_HORAS` | `24` | Prazo do MDF-e. |
| `PRAZO_CANCELAMENTO_NFSE_HORAS` | `720` | Prazo da NFS-e (30 dias — varia por município). |
| `PRAZO_ENCERRAMENTO_CIOT_DIAS` | `5` | Prazo de encerramento do CIOT. |

---

## Como o sandbox responde

Toda **rejeição fiscal** volta com **HTTP 200** e corpo
`{ sucesso: false, cstat, mensagem, aviso }` — exatamente como os webservices
oficiais, que devolvem o `cStat` no corpo e não como erro HTTP.

Erros **estruturais** (payload malformado, campo faltando) voltam com **HTTP 400**
e `{ message, errors: [{ campo, mensagem }] }`.

### Resposta de emissão com sucesso
```json
{
  "sucesso": true,
  "cstat": "100",
  "mensagem": "Autorizado o uso da NF-e",
  "documentoId": "uuid...",
  "chaveAcesso": "3526071122233300018155001000001001147995096 1",
  "protocolo": "135...",
  "xml": "<?xml ...>",
  "pdfBase64": "JVBERi0xLjMK...",
  "aviso": "AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL"
}
```

### O campo `_simular` (treinamento)
Todo endpoint de **emissão** e **cancelamento** aceita um campo opcional
`_simular` com **qualquer código do catálogo daquele documento**. Ele força
aquele código, sem precisar montar um payload inválido de verdade.

- Se o código for de **rejeição**, a API devolve a rejeição na hora.
- Se for de **sucesso**, a API processa e grava normalmente com aquele `cStat`.
- Se o código **não existir** no catálogo do documento, volta **400**.

```bash
# Forçar "Uso Denegado" (301) numa NF-e válida
curl -X POST http://localhost:3333/nfe/emitir -H 'Content-Type: application/json' -d '{
  "emitente": { "cnpj": "11222333000181", "nome": "Empresa" },
  "destinatario": { "documento": "52998224725", "nome": "Cliente" },
  "numero": 1, "valorTotal": 100, "_simular": "301"
}'
```

Para ver todos os códigos disponíveis de um documento:
`GET /catalogos/:tipo` (ex.: `/catalogos/cte`).

---

## Endpoints

### Documentos
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/nfe/emitir` | Emite NF-e |
| POST | `/nfe/cancelar` | Cancela NF-e |
| POST | `/cte/emitir` | Emite CT-e (todos os tpCTe/tpServico) |
| POST | `/cte/cancelar` | Cancela CT-e (bloqueia se MDF-e ativo) |
| POST | `/mdfe/emitir` | Emite MDF-e e vincula CT-e/NF-e |
| POST | `/mdfe/encerrar` | Encerra MDF-e (evento 132) |
| POST | `/mdfe/cancelar` | Cancela MDF-e |
| POST | `/nfse/emitir` | Emite NFS-e |
| POST | `/nfse/cancelar` | Cancela NFS-e |
| POST | `/ciot/emitir` | Gera CIOT |
| POST | `/ciot/cancelar` | Cancela CIOT |
| POST | `/vale-pedagio/emitir` | Emite Vale-Pedágio |
| POST | `/vale-pedagio/cancelar` | Cancela Vale-Pedágio |

### Consulta / apoio
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Health check |
| GET | `/documentos?tipo=CTE` | Lista documentos emitidos |
| GET | `/documentos/:chave` | Consulta um documento |
| GET | `/catalogos` | Lista os catálogos |
| GET | `/catalogos/:tipo` | Todos os códigos de um documento |

---

## Payloads de exemplo por documento

### NF-e — emissão
```json
{
  "emitente": { "cnpj": "11222333000181", "nome": "Transportadora Treino LTDA", "uf": "SP" },
  "destinatario": { "documento": "52998224725", "nome": "Cliente Exemplo" },
  "naturezaOperacao": "Venda de mercadoria",
  "serie": 1, "numero": 1001, "finNFe": "1", "valorTotal": 1500.50
}
```
NF-e Complementar: `"finNFe": "2"` + `"chaveReferenciada": "<44 dígitos>"`.

### CT-e — emissão
```json
{
  "emitente": { "cnpj": "11222333000181", "nome": "Transportadora", "uf": "SP" },
  "remetente": { "documento": "11222333000181", "nome": "Remetente" },
  "destinatario": { "documento": "52998224725", "nome": "Destinatario" },
  "tomador": "remetente",
  "tpCTe": "0", "tpServico": "0",
  "serie": 1, "numero": 2001, "valorTotal": 800.00
}
```
Complemento/Anulação/Substituto (`tpCTe` 1/2/3): informe `chaveReferenciada`.

### MDF-e — emissão
```json
{
  "emitente": { "cnpj": "11222333000181", "nome": "Transportadora", "uf": "SP" },
  "serie": 1, "numero": 3001, "modal": "1", "ufInicio": "SP", "ufFim": "RJ",
  "documentos": [ { "tipo": "CTE", "chave": "<44 dígitos do CT-e>" } ]
}
```
Encerramento: `POST /mdfe/encerrar` com `{ "chaveAcesso": "<44 dígitos>" }`.

### NFS-e — emissão
```json
{
  "prestador": { "cnpj": "11222333000181", "nome": "Prestador", "inscricaoMunicipal": "123456" },
  "tomador": { "documento": "52998224725", "nome": "Tomador" },
  "itemListaServico": "14.01",
  "discriminacao": "Servico de transporte rodoviario de cargas",
  "aliquota": 5, "valorTotal": 300.00, "codigoMunicipio": "3550308"
}
```
O cancelamento usa `chaveAcesso = "<numero>-<codigoVerificacao>"` (retornado na emissão).

### CIOT — emissão
```json
{
  "contratante": { "documento": "11222333000181", "nome": "Embarcador" },
  "contratado": { "documento": "52998224725", "nome": "Motorista" },
  "veiculo": { "placa": "ABC1D23" },
  "carga": { "origem": "Sao Paulo/SP", "destino": "Rio de Janeiro/RJ", "pesoKg": 15000 },
  "frete": { "valor": 5000.00, "formaPagamento": "PIX", "pisoMinimo": 3000.00 },
  "inicioViagem": "2026-12-31T08:00:00Z"
}
```
Se `frete.valor < frete.pisoMinimo`, a geração é **bloqueada** (`CIOT-102`).

### Vale-Pedágio — emissão
```json
{
  "contratante": { "cnpj": "11222333000181", "nome": "Embarcador" },
  "transportador": { "documento": "52998224725", "nome": "Motorista" },
  "veiculo": { "placa": "ABC1D23", "eixos": 6 },
  "rota": { "origem": "Sao Paulo/SP", "destino": "Rio de Janeiro/RJ" },
  "valor": 250.00, "formaPagamento": "CARTAO"
}
```
`formaPagamento` = `ESPECIE`/`DINHEIRO` → rejeita com `VP-103`.

---

## Cenário crítico CT-e ↔ MDF-e (regra de dependência)

A ordem abaixo é validada de ponta a ponta (ver `Validação`):

1. Emitir **CT-e** → `100`
2. Emitir **MDF-e** vinculando o CT-e → `100`
3. Cancelar o **CT-e** → **bloqueado com `528`** ("Vedado o cancelamento, existe MDF-e Autorizado para o CT-e")
4. **Encerrar** o MDF-e → `132`
5. Cancelar o **CT-e** de novo → **agora `101`** (homologado)

O bloqueio só sai quando o MDF-e passa por **encerramento** (não basta estar
apenas emitido/autorizado).

---

## Coleção Postman

Importe `postman/sandbox-sefaz.postman_collection.json`. Ela vem com:
- Todas as rotas, agrupadas por documento, **com os corpos já preenchidos**
  usando a mesma base que a SEFAZ/ANTT esperam (CNPJ/CPF válidos por módulo 11).
- Scripts de teste que **capturam automaticamente** a chave/identificador de cada
  emissão em variáveis de coleção (`chaveNfe`, `chaveCte`, `chaveMdfe`, `idNfse`,
  `ciot`, `codigoVp`), para os cancelamentos rodarem em sequência.

**Fluxo sugerido:** rode as pastas de cima para baixo. Para o cenário crítico,
rode `CT-e → Emitir CT-e Normal`, depois `MDF-e → Emitir MDF-e`, depois
`CT-e → Cancelar CT-e` (vai dar 528), `MDF-e → Encerrar MDF-e`, e de novo
`CT-e → Cancelar CT-e` (agora 101).

---

## Fontes usadas em cada catálogo de código

Requisito não-negociável: os códigos são reais, não inventados. Abaixo, a fonte
de cada catálogo e o que ficou como **aproximação**.

| Catálogo | Fonte | Observação |
|----------|-------|------------|
| **NF-e** (`cStat`) | Tabela pública replicada pela biblioteca open-source [`nfephp-org/sped-nfe`](https://github.com/nfephp-org/sped-nfe) (`storage/cstat.json`). | Base real da tabela oficial da SEFAZ. |
| **CT-e** (`cStat`) | Mesma família SEFAZ. Códigos-chave confirmados em fontes públicas: **528** "Vedado o cancelamento, existe MDF-e Autorizado para o CT-e", **501** (prazo de anulação 60 dias), **220** (prazo de cancelamento). | Subconjunto dos códigos mais usados. |
| **MDF-e** (`cStat`) | Mesma família SEFAZ. Confirmado publicamente: **132** "Encerramento de MDF-e homologado". | Subconjunto dos códigos mais usados. |
| **NFS-e** | Padrão **ABRASF** (série `E` de erro, `L` de alerta). | ⚠️ **APROXIMAÇÃO.** Não existe tabela **nacional** única de NFS-e — cada prefeitura define a sua. Usamos o ABRASF por ser o mais adotado. Os marcadores de sucesso `A000`/`A001` são **próprios deste sandbox** (o ABRASF não usa código numérico de sucesso, retorna o XML da `CompNfse`). |
| **CIOT** (ANTT) | Regras reais da **Resolução ANTT nº 6.078 / Portaria SUROC nº 16/2026**: CIOT obrigatório para todo transporte remunerado; **frete abaixo do piso mínimo bloqueia a geração**; cancelamento até **24h antes do início**; encerramento em até 5 dias. | ⚠️ **APROXIMAÇÃO nos códigos.** A ANTT **não** publica tabela numérica de status como a SEFAZ. Os códigos `CIOT-xxx` são marcadores **deste sandbox**; as **regras** que eles representam são reais. |
| **Vale-Pedágio** (ANTT) | **Lei nº 10.209/2001** + regulamentação ANTT (Lei 10.561/2002): obrigatório no transporte de carga; responsabilidade do embarcador; fornecido **até o embarque**; **vedada antecipação em espécie**; multa de R$ 3.000/veículo/viagem. | ⚠️ **APROXIMAÇÃO nos códigos.** Sem tabela numérica oficial. Os códigos `VP-xxx` são marcadores **deste sandbox**; as **regras** são reais. |

### Prazos de cancelamento
- **NF-e**: 24h · **CT-e**: 7 dias · **MDF-e**: 24h · **NFS-e**: 30 dias (configurável, varia por município)
- **CIOT**: até **24h antes do início** do transporte (pesquisado — ANTT)
- **Vale-Pedágio**: sem prazo legal específico de cancelamento na fonte pesquisada

---

## Estrutura de pastas

```
src/
  catalogos/        # catálogos de código (nfe, cte, mdfe, nfse, ciot, valepedagio)
  config/           # leitura/validação do .env
  database/         # cliente Prisma (singleton)
  modules/          # um módulo por documento (routes, schemas, service)
    nfe/ cte/ mdfe/ nfse/ ciot/ valepedagio/ consulta/
  shared/
    motor/          # motor comum de emissão e cancelamento (+ _simular)
    xml/            # geração de XML (tags oficiais, simplificado)
    pdf/            # geração de PDF com marca d'água de treinamento
    repositorio/    # acesso ao banco (repository genérico)
    utils/          # validadores (CNPJ/CPF/chave), datas, UF
    erros/          # erros HTTP padronizados
  app.ts            # montagem do Fastify + rotas
  server.ts         # ponto de entrada
prisma/schema.prisma
sql/schema.sql      # schema SQL equivalente (alternativa ao Prisma migrate)
postman/            # coleção Postman pronta
ecosystem.config.js # PM2
```

---

## Aviso final

Este sistema é um **simulador de treinamento**. Ele **não** substitui nenhum emissor oficial, **não** transmite
nada para SEFAZ/ANTT/prefeituras e **não** produz documentos com validade
fiscal ou legal.
