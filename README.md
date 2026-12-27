# Sandbox SEFAZ/ANTT — Ambiente de Treinamento

API backend que **simula** um emissor de documentos fiscais e de transporte para
**AMBIENTE DE TREINAMENTO**. Ela **nunca** fala com SEFAZ, prefeitura, ANTT ou
qualquer webservice oficial. O sistema cliente manda os dados, a API responde
como se fosse o emissor real (mesmos códigos de status/rejeição, mesmas regras de
prazo e as mesmas dependências entre documentos) e devolve **XML/JSON e PDF
clones dos documentos oficiais**:

- **XML fiel** ao layout oficial: `cteProc`, `mdfeProc`, `nfeProc` e a NFS-e
  Nacional (`NFSe` + `DPS`), com `protCTe`/`protNFe`, QR Code e eventos de
  cancelamento (`procEventoCTe` etc.). CIOT e Vale-Pedágio devolvem o **JSON de
  integração** no formato das integradoras da ANTT.
- **PDF com a mesma cara** dos documentos reais: **DACTE, DAMDFE, DANFSe v2.1 e
  DANFE**, além de DACTE OS e DANFE NFC-e, mais comprovantes de CIOT e Vale-Pedágio — com código de barras, QR
  Code e a marca d'água diagonal de treinamento.

> ⚠️ **NADA DISSO TEM VALOR FISCAL OU LEGAL.** Todo XML e PDF trazem a marca
> `AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL`. O ambiente é sempre `tpAmb = 2`
> (homologação) e o XML **não** é assinado digitalmente.

---

## 📘 Documentação interativa (Swagger)

Com a API no ar, a documentação completa fica em:

| URL | O que é |
|-----|---------|
| **http://localhost:3333/docs** | **Swagger UI** — documentação navegável com botão *Try it out* para testar cada rota direto do navegador |
| `http://localhost:3333/docs/json` | Especificação **OpenAPI 3** em JSON (importe no Insomnia, Postman, Bruno, ou gere um client com `openapi-generator`) |
| `http://localhost:3333/docs/yaml` | A mesma especificação em YAML |

A documentação é **gerada automaticamente a partir das rotas**: cada rota declara
seus schemas Zod (corpo, parâmetros e **respostas**), e eles viram OpenAPI —
então a documentação nunca fica desatualizada em relação ao código.

O que o pessoal encontra lá:

- **Todo endpoint com o corpo de exemplo já preenchido** — é só abrir *Try it out*
  e clicar em *Execute* (os CNPJ/CPF dos exemplos são válidos no módulo 11).
- **O que cada rota retorna, campo a campo**, inclusive as rotas `GET`.
- **As rotas de arquivo com o botão “Download file”**: emita um documento pelo
  Swagger, copie o `chaveAcesso` da resposta e baixe ali mesmo o **PDF**, o **XML**
  ou o **XML do evento** — ou abra a página de preview em
  `/documentos/{chave}/visualizar`.
- As **regras de negócio e os códigos de rejeição** de cada documento na descrição
  de cada rota.

> Em produção, defina `URL_PUBLICA` no `.env` para o Swagger apontar para o
> endereço público do sandbox (e para os links de arquivo saírem absolutos).

---

## Documentos suportados

| Documento | Emissão | Cancelamento | Regras especiais |
|-----------|:-------:|:------------:|------------------|
| **NF-e** (mod. 55) | ✅ | ✅ (24h) | Simples e regime normal (ICMS, ST, DIFAL, IPI, PIS, COFINS, IBS/CBS); carta de correção, comprovante de entrega, manifestação do destinatário e inutilização |
| **NFC-e** (mod. 65) | ✅ | ✅ (30 min) | QR Code versão 3, bobina de 80 mm, formas de pagamento e troco; contingência off-line e cancelamento por substituição |
| **CT-e** (mod. 57) | ✅ | ✅ (7 dias) | ~90 regras reais do MOC 4.00 (CFOP, IE, RNTRC, municípios, tomador...); **bloqueio por MDF-e ativo (528)**; CT-e Simplificado; carta de correção, comprovante de entrega e desacordo |
| **CT-e OS** (mod. 67) | ✅ | ✅ (7 dias) | Transporte de pessoas, de valores e excesso de bagagem |
| **MDF-e** (mod. 58) | ✅ | ✅ (24h) | **Encerramento (132)** + vínculo com CT-e/NF-e transportados; inclusão de condutor e de NF-e; consulta de não encerrados |
| **NFS-e** (Nacional) | ✅ | ✅ (30d, configurável) | Padrão Nacional (SEFIN/SPED): `NFSe` + `DPS`, DANFSe v2.1; IBS/CBS e substituição |
| **CIOT** (ANTT) | ✅ | ✅ (até 24h antes do início) | **Frete abaixo do piso mínimo bloqueia a geração**; retificação e encerramento |
| **Vale-Pedágio** (ANTT) | ✅ | ✅ | Não permite pagamento em espécie; até o embarque |

### Tipos de CT-e cobertos
- **tpCTe**: `0` Normal · `1` Complemento de Valores · `3` Substituto (`2` Anulação foi extinto no leiaute 4.00 → rejeição **215**)
- **tpServico**: `0` Normal · `1` Subcontratação · `2` Redespacho · `3` Redespacho Intermediário · `4` Multimodal

---

## Stack

- **Node.js + TypeScript**
- **Fastify** (servidor HTTP)
- **Prisma** (ORM) + **PostgreSQL externo** (você fornece a `DATABASE_URL`)
- **Zod** (validação de payload) + **fastify-type-provider-zod** (os mesmos schemas
  validam a requisição e geram a documentação)
- **@fastify/swagger** + **@fastify/swagger-ui** (OpenAPI 3 automático em `/docs`)
- **pdfmake** (geração dos PDFs — DACTE/DAMDFE/DANFSe/DANFE) + **qrcode** (QR Code)
- **PM2** (gerenciamento de processo — `ecosystem.config.js`)

---

## Instalação

### 1. Pré-requisitos
- Node.js 22+
- Um PostgreSQL acessível, no seu computador ou no seu servidor. A API só precisa da
  `DATABASE_URL`; se o banco ainda não existir, o `prisma migrate deploy` cria.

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
| `HOST` | `0.0.0.0` | Host de bind. A API não tem login: use `127.0.0.1` para só o seu computador acessar. |
| `URL_PUBLICA` | *(vazio)* | URL pública do sandbox (ex.: `https://sandbox.exemplo.com.br`). Usada no servidor exibido no Swagger e nos links do campo `arquivos`. Vazia = links relativos. |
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
  "arquivos": {
    "visualizar": "/documentos/<chave>/visualizar",
    "pdf": "/documentos/<chave>/pdf",
    "xml": "/documentos/<chave>/xml"
  },
  "aviso": "AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL"
}
```

O bloco **`arquivos`** vem em toda emissão/cancelamento bem-sucedido com as URLs
prontas para baixar/visualizar o que foi gerado (no cancelamento entra também
`arquivos.evento`, com o XML do evento). Se `URL_PUBLICA` estiver configurada, os
links saem absolutos.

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
  "emitente": { "documento": "11222333000181", "nome": "Empresa" },
  "destinatario": { "documento": "52998224725", "nome": "Cliente" },
  "numero": 1, "valorTotal": 100, "_simular": "301"
}'
```

Para ver todos os códigos disponíveis de um documento:
`GET /catalogos/:tipo` (ex.: `/catalogos/cte`).

### Numeração automática dos documentos

O campo `numero` (nNF/nCT/nMDF) é **opcional**. Se você **não informar**, o
servidor atribui o **próximo número sequencial** automaticamente — uma sequência
por **tipo + série + CNPJ do emitente** (ex.: a 1ª CT-e série 1 daquele CNPJ vira
`1`, a 2ª vira `2`, e assim por diante). O número entra na chave de acesso.

- Se você **informar** um `numero`, ele é respeitado e a sequência é ajustada para
  não colidir (informar `500` faz o próximo automático virar `501`).
- A NFS-e numera `nNFSe` e `nDPS` do mesmo jeito (sequencial por prestador).
- A numeração é atômica no banco (tabela `contadores`), segura sob emissões
  concorrentes.

---

## Como pegar o XML e o PDF (para o ERP salvar e para você baixar)

Há duas formas — use a que encaixar no seu fluxo:

1. **Direto na resposta da emissão** (bom para o ERP salvar programaticamente):
   o JSON de emissão já traz `xml` (string) e `pdfBase64` (base64). O ERP grava
   `xml` num `.xml` e o `pdfBase64` decodificado num `.pdf`. As URLs de download
   já vêm prontas no bloco `arquivos` da mesma resposta.

2. **Endpoints de arquivo** (bom para baixar na máquina / ver preview — e é o que
   o Swagger UI usa no botão *Download file*):
   - `GET /documentos/:chave/pdf` → abre o PDF no navegador; `?download=1` baixa.
   - `GET /documentos/:chave/xml` → baixa o `.xml` (ou `.json` para CIOT/VPO), já
     com o cabeçalho `Content-Disposition: attachment`.
   - `GET /documentos/:chave/visualizar` → **página de preview**: abre no
     navegador com o PDF embutido, o XML ao lado e botões para baixar os dois.

```bash
# Salvar os arquivos na máquina via curl:
curl -o cte.pdf "http://localhost:3333/documentos/<chave>/pdf?download=1"
curl -o cte.xml "http://localhost:3333/documentos/<chave>/xml"
# Ou só abrir no navegador:
#   http://localhost:3333/documentos/<chave>/visualizar
```

`:chave` é a chave de 44 dígitos (NF-e/CT-e/MDF-e), a chave de 50 dígitos da
NFS-e, o número do CIOT ou o código do Vale-Pedágio — todos retornados no campo
`chaveAcesso` da emissão.

---

## Endpoints

### Documentos
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/nfe/emitir` | Emite NF-e |
| POST | `/nfe/cancelar` | Cancela NF-e |
| POST | `/nfe/carta-correcao` | Carta de correção (evento 110110, até 20 por nota) |
| POST | `/nfe/comprovante-entrega` | Comprovante de entrega (110130). Para desfazer: `/nfe/comprovante-entrega/cancelar` |
| GET | `/nfe/status?uf=SP` | Status do serviço (107; 108 e 109 com `_simular`) |
| POST | `/nfce/emitir` | Emite NFC-e |
| POST | `/nfce/cancelar` | Cancela NFC-e (30 minutos) |
| POST | `/nfe/manifestacao` | Manifestação do destinatário: ciência, confirmação, desconhecimento ou operação não realizada |
| POST | `/nfe/inutilizar` · `/nfce/inutilizar` | Inutiliza uma faixa de numeração (102); depois, emitir com o número dá **206** |
| POST | `/nfce/cancelar-substituicao` | Cancela por substituição (110112, 7 dias) a NFC-e trocada por outra emitida em contingência |
| GET | `/nfce/status?uf=SP` | Status do serviço |
| POST | `/cte/emitir` | Emite CT-e (todos os tpCTe/tpServico) |
| POST | `/cte/simplificado/emitir` | Emite CT-e Simplificado (várias entregas num CT-e só) |
| POST | `/cte/cancelar` | Cancela CT-e (bloqueia se MDF-e ativo) |
| POST | `/cte/carta-correcao` | Carta de correção (evento 110110) |
| POST | `/cte/comprovante-entrega` | Comprovante de entrega (110180). Para desfazer: `/cte/comprovante-entrega/cancelar` |
| POST | `/cte/desacordo` | Prestação em desacordo, do tomador (610110). Para desfazer: `/cte/desacordo/cancelar` |
| GET | `/cte/status?uf=SP` | Status do serviço |
| POST | `/cteos/emitir` | Emite CT-e OS |
| POST | `/cteos/cancelar` | Cancela CT-e OS |
| GET | `/cteos/status?uf=SP` | Status do serviço |
| POST | `/mdfe/emitir` | Emite MDF-e e vincula CT-e/NF-e |
| POST | `/mdfe/encerrar` | Encerra MDF-e (evento 132) |
| POST | `/mdfe/cancelar` | Cancela MDF-e |
| POST | `/mdfe/incluir-condutor` | Inclui condutor (evento 110114) |
| POST | `/mdfe/incluir-dfe` | Inclui NF-e em MDF-e emitido com `carregamentoPosterior: true` (110115) |
| GET | `/mdfe/nao-encerrados?documento=` | MDF-e ainda não encerrados do emitente (111/112) |
| GET | `/mdfe/status` | Status do serviço |
| POST | `/nfse/emitir` | Emite NFS-e |
| POST | `/nfse/substituir` | Emite a NFS-e nova e cancela a original por substituição |
| POST | `/nfse/cancelar` | Cancela NFS-e |
| POST | `/ciot/emitir` | Gera CIOT |
| GET | `/ciot/piso-minimo` | Calcula o piso mínimo de frete da ANTT (distância, eixos, tipo de carga) |
| POST | `/ciot/retificar` | Retifica CIOT |
| POST | `/ciot/encerrar` | Encerra CIOT |
| POST | `/ciot/cancelar` | Cancela CIOT |
| POST | `/vale-pedagio/emitir` | Emite Vale-Pedágio |
| POST | `/vale-pedagio/cancelar` | Cancela Vale-Pedágio |

### Arquivos (download e preview)
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/documentos/:chave/xml` | Baixa o **XML** (ou **JSON**, no caso de CIOT/VPO) como arquivo |
| GET | `/documentos/:chave/pdf` | Abre o **PDF** no navegador (`?download=1` força o download) |
| GET | `/documentos/:chave/evento` | Baixa o XML do **evento de cancelamento** (se houver) |
| GET | `/documentos/:chave/eventos` | Lista os **eventos** do documento (carta de correção, entrega, condutor...) |
| GET | `/documentos/:chave/visualizar` | **Página de preview** (HTML): mostra o PDF embutido, o XML e botões para baixar tudo na sua máquina |

### Documentação
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/docs` | **Swagger UI** (documentação interativa) |
| GET | `/docs/json` | Especificação OpenAPI 3 em JSON |
| GET | `/docs/yaml` | Especificação OpenAPI 3 em YAML |

### Consulta / apoio
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Health check |
| GET | `/documentos?tipo=CTE` | Lista documentos emitidos |
| GET | `/documentos/:chave` | Consulta um documento (JSON com xml, pdf, status...) |
| GET | `/catalogos` | Lista os catálogos |
| GET | `/catalogos/:tipo` | Todos os códigos de um documento |

---

## Payloads de exemplo por documento

Os exemplos abaixo são **resumidos** (só o mínimo). A coleção Postman
(`postman/`) traz os corpos **completos**, com endereço, IE, IBGE, componentes de
valor, seguro, CIOT, vale-pedágio etc. — a mesma base que a SEFAZ/ANTT pedem.

Os participantes seguem o formato rico `{ "documento": "<CPF/CNPJ>", "nome": "...",
"ie": "...", "endereco": { "logradouro", "numero", "bairro", "codMunicipio",
"municipio", "uf", "cep", "fone" } }` (tudo além de `documento`/`nome` é opcional).

### NF-e — emissão
```json
{
  "emitente": {
    "documento": "11222333000181", "ie": "123456785004", "nome": "Empresa Treino LTDA",
    "endereco": { "logradouro": "Rua A", "numero": "10", "bairro": "Centro", "codMunicipio": "3548500", "municipio": "Santos", "uf": "SP", "cep": "11013151" }
  },
  "destinatario": {
    "documento": "52998224725", "nome": "Cliente Exemplo",
    "endereco": { "logradouro": "Rua B", "numero": "20", "bairro": "Centro", "codMunicipio": "3550308", "municipio": "Sao Paulo", "uf": "SP", "cep": "01000000" }
  },
  "naturezaOperacao": "VENDA DE MERCADORIA", "serie": 1, "finNFe": "1",
  "itens": [ { "descricao": "PRODUTO A", "ncm": "84714900", "cfop": "5102", "unidade": "UN", "quantidade": 2, "valorUnitario": 750.25, "valorTotal": 1500.50 } ],
  "valorTotal": 1500.50
}
```
Sem `emitente.crt`, o emitente é do **Simples Nacional** (CRT 1) e os impostos podem faltar. No **regime normal** (`"crt": "3"`),
cada item leva `impostos`; o que não vier calculado (base, valor) o sandbox calcula, e o que vier ele confere como a SEFAZ:
```json
"impostos": {
  "icms": { "cst": "00", "pICMS": 18 },
  "ipi": { "cst": "50", "pIPI": 10 },
  "pis": { "cst": "01", "pPIS": 1.65 },
  "cofins": { "cst": "01", "pCOFINS": 7.6 },
  "ibsCbs": { "cst": "000", "cClassTrib": "000001" }
}
```
Substituição tributária (`pMVAST`, `pICMSST`) e DIFAL (`icmsUfDest`) têm exemplo pronto na coleção Postman.
No regime normal, item sem `ibsCbs` é rejeitado (**1115**), como na homologação da SEFAZ.

NF-e Complementar: `"finNFe": "2"` + `"chaveReferenciada": "<44 dígitos>"`.

### NFC-e — emissão
```json
{
  "emitente": { "...": "igual ao da NF-e" },
  "itens": [ { "descricao": "CAFE TORRADO 500G", "ncm": "09012100", "cfop": "5102", "unidade": "UN", "quantidade": 2, "valorUnitario": 18.90 } ],
  "valorTotal": 37.80,
  "pagamentos": [ { "meio": "01", "valor": 50 } ],
  "troco": 12.20
}
```
`destinatario` é opcional até R$ 10.000,00. Cartão e PIX pedem o grupo `cartao` em cada pagamento (**391**).

### CT-e — emissão
```json
{
  "emitente": { "documento": "11222333000181", "ie": "123456785004", "nome": "Transportadora", "endereco": { "uf": "SP", "codMunicipio": "3548500" } },
  "remetente": { "documento": "11222333000181", "nome": "Remetente" },
  "destinatario": { "documento": "52998224725", "nome": "Destinatario" },
  "tomador": "destinatario", "tpCTe": "0", "tpServico": "0", "serie": 1, "numero": 2001,
  "cfop": "6353", "rntrc": "12345678",
  "inicioPrestacao": { "uf": "SP", "municipio": "GUARULHOS", "codMunicipio": "3518800" },
  "terminoPrestacao": { "uf": "MT", "municipio": "VARZEA GRANDE", "codMunicipio": "5108402" },
  "valorTotal": 800.00,
  "componentes": [ { "nome": "VALOR FRETE", "valor": 800.00 } ],
  "carga": { "produtoPredominante": "OUTROS", "pesoKg": 15000, "valorCarga": 200000 },
  "documentos": [ { "tipo": "NFE", "chave": "<44 dígitos da NF-e>" } ]
}
```
Complemento/Substituto (`tpCTe` 1/3): informe `chaveReferenciada` (CT-e emitido no sandbox). O Substituto só passa depois
que o tomador registra o **desacordo** (`POST /cte/desacordo`) no CT-e original; sem ele, rejeição **739**. Para trocar o
tomador, envie também `"alteraTomador": true` (**740**, **741**, **742**).

**Validações reais do CT-e (MOC 4.00, Anexo I).** Obrigatórios: `cfop`, IE do emitente,
`rntrc` (8 dígitos ou `ISENTO`), `carga.valorCarga` e `documentos`. Cada regra violada devolve o
cStat oficial (HTTP 200): CNPJ/CPF/IE/município de cada participante, tomador, CFOP
(676/519/524/908), valores (531/650/675/581), documentos (693/694/521/747/843/527/844),
RNTRC (580), complemento/substituto contra o CT-e original e duplicidade de número (204).
A lista completa por código está na descrição da rota no Swagger (`/docs`). Para conferir tudo
de uma vez: `BASE_URL=http://localhost:3333 npx tsx scripts/testar-erros-cte.ts` (75 cenários).
Na coleção Postman, a pasta **"CT-e - Rejeicoes SEFAZ (MOC 4.00)"** tem uma requisição por regra.

> Ficam **só via `_simular`** as regras que dependem de base que o sandbox não tem: IE ativa no
> cadastro da UF (716/232...), NF-e/CT-e de outros sistemas inexistentes (661/748), razão social de
> homologação (646-649), datas de emissão (212/228) e o bloco IBS/CBS.

**Container / lacre no CT-e:** informe `containers` (e opcionalmente
`unidadeTransporte`) dentro de cada documento transportado. No XML sai como
`infUnidCarga` (dentro do `infNFe`):
```json
"documentos": [
  {
    "tipo": "NFE", "chave": "<44 dígitos>",
    "containers": [ { "numero": "MSKU1234567", "lacres": ["ABC12345", "XYZ98765"] } ],
    "unidadeTransporte": { "tipo": "1", "id": "CARRETA-ABC1D23" }
  }
]
```
```xml
<infNFe><chave>...</chave>
  <infUnidCarga><tpUnidCarga>1</tpUnidCarga><idUnidCarga>MSKU1234567</idUnidCarga>
    <lacUnidCarga><nLacre>ABC12345</nLacre></lacUnidCarga></infUnidCarga>
</infNFe>
```
`tpUnidCarga`: 1=Container · 2=ULD · 3=Pallet · 4=Outros.

### MDF-e — emissão
```json
{
  "emitente": {
    "documento": "11222333000181", "ie": "123456785004", "nome": "Transportadora",
    "endereco": { "logradouro": "Rua Exemplo", "numero": "41", "bairro": "Centro", "codMunicipio": "3548500", "municipio": "Santos", "uf": "SP", "cep": "11013151" }
  },
  "serie": 1, "modal": "1", "ufInicio": "SP", "ufFim": "MT", "percurso": ["MS", "GO"],
  "municipioCarregamento": { "codMunicipio": "3518800", "municipio": "GUARULHOS" },
  "documentos": [ { "tipo": "CTE", "chave": "<44 dígitos do CT-e>", "codMunDescarga": "5108402", "municipioDescarga": "VARZEA GRANDE" } ],
  "veiculo": { "placa": "ABC1D23", "renavam": "12345678900", "uf": "SP", "condutor": { "nome": "Motorista", "cpf": "52998224725" } },
  "rntrc": "00000000",
  "ciotRef": "<número do CIOT já emitido>",
  "valePedagioRef": "<código do Vale-Pedágio já emitido>",
  "contratante": { "nome": "Embarcador", "documento": "11222333000181" },
  "lotacao": { "cepCarregamento": "07042250", "cepDescarregamento": "78120850" },
  "pagamento": {
    "nome": "Transportadora", "documento": "11222333000181",
    "componentes": [ { "tipo": "04", "valor": 11400 } ], "valorContrato": 11400, "indicador": "0",
    "banco": { "codBanco": "001", "codAgencia": "0001" }
  },
  "seguros": [ { "seguradora": "SEGURADORA EXEMPLO S.A.", "cnpj": "11222333000181", "apolice": "0000000001", "averbacao": "0000000000000000000000001" } ],
  "produtoPredominante": "OUTROS", "ncm": "39032000", "pesoKg": 15855, "valorCarga": 219241.86
}
```
- **CIOT** é obrigatório para quem presta serviço de transporte (rejeição **684**, desde 23/11/2026).
- Com **um único documento** (carga lotação), `lotacao`, `ncm` e `pagamento` também são obrigatórios (**726**, **301**, **302**).
- A mesma **placa** só emite de novo para a mesma UF de descarga depois de **encerrar** o MDF-e anterior (**611**).

Encerramento: `POST /mdfe/encerrar` com `{ "chaveAcesso": "<44 dígitos>" }`.

**Fluxo por pedido — uma única emissão de MDF-e:** o cara emite o **CIOT**
(`/ciot/emitir`), o **Vale-Pedágio** (`/vale-pedagio/emitir`) e o(s) **CT-e**
(`/cte/emitir`), e depois faz **uma só chamada** `/mdfe/emitir` mandando tudo que
quer vincular de uma vez:

- os CT-e/NF-e transportados em `documentos[]`;
- o CIOT em `ciotRef` (número do CIOT emitido);
- o Vale-Pedágio em `valePedagioRef` (código do VPO emitido).

O sistema busca o CIOT/VPO referenciados e preenche os grupos `infCIOT` / `valePed`
do XML com os dados reais deles. **Não existe "MDF-e vinculado ao CT-e" e
"MDF-e vinculado ao CIOT" separados — é uma emissão só**, e você vincula o que
quiser. Sem Vale-Pedágio, o grupo `valePed` simplesmente **não sai** no XML; nada é inventado. (Há ainda os campos manuais
`ciot`/`valePedagio` para uso avançado, mas o recomendado é referenciar.)

### NFS-e (Nacional) — emissão
```json
{
  "prestador": { "documento": "11222333000181", "nome": "Prestador LTDA", "inscricaoMunicipal": "123456", "optanteSimples": true, "endereco": { "uf": "SC" } },
  "tomador": { "documento": "52998224725", "nome": "Tomador" },
  "municipio": "Itajai", "codMunicipio": "4208203", "serieDps": "1001",
  "servico": { "codTribNacional": "160201", "descricaoTributacao": "Outros servicos de transporte", "descricao": "TRANSPORTE RODOVIARIO DE CARGA" },
  "valores": { "valorServico": 4853.65, "aliquota": 2, "issRetido": false }
}
```
O cancelamento usa `chaveAcesso = "<chave de 50 dígitos>"` (retornada na emissão).

### CIOT — emissão
```json
{
  "contratante": { "documento": "11222333000181", "nome": "Embarcador" },
  "contratado": { "documento": "52998224725", "nome": "Motorista" },
  "veiculo": { "placa": "ABC1D23", "eixos": 6 },
  "carga": { "origem": "Sao Paulo/SP", "destino": "Rio de Janeiro/RJ", "pesoKg": 15000, "tipoCarga": 5 },
  "distanciaKm": 435,
  "frete": { "valor": 5000.00, "formaPagamento": "PIX" },
  "inicioViagem": "2026-12-31T08:00:00Z",
  "fimViagem": "2027-01-05T18:00:00Z"
}
```
Troque `inicioViagem` por uma data entre hoje e 30 dias à frente (fora disso: `CIOT-208`/`CIOT-271`).
Na carga lotação (`tipoOperacao` 1, o padrão), frete abaixo do piso mínimo **bloqueia** a geração (`CIOT-102`).

O piso é calculado pela tabela da ANTT (**Portaria SUROC 22/2026**): `distância × CCD + CC`, a partir de `distanciaKm`,
`veiculo.eixos` e `carga.tipoCarga` (1 a 12, códigos da ANTT). São opcionais: `altoDesempenho`, `apenasTracao` e
`retornoVazioKm`. Se faltar algum dos três primeiros, vale o `frete.pisoMinimo` que você informar. Para só consultar:
`GET /ciot/piso-minimo?distanciaKm=435&eixos=6&tipoCarga=5`. A ANTT reajusta a tabela algumas vezes por ano: os valores
ficam em `src/catalogos/piso-minimo.ts`.

### Vale-Pedágio — emissão
```json
{
  "contratante": { "cnpj": "11222333000181", "nome": "Embarcador" },
  "transportador": { "documento": "52998224725", "nome": "Motorista" },
  "veiculo": { "placa": "ABC1D23", "eixos": 6 },
  "rota": { "origem": "Sao Paulo/SP", "destino": "Rio de Janeiro/RJ" },
  "valor": 250.00, "formaPagamento": "TAG"
}
```
`formaPagamento` aceita `TAG`, `OCR`, `PLACA` ou `LEITURA DE PLACA`; qualquer outra (inclusive cartão e cupom, já extintos) rejeita com `VP-103`.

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

Importe `postman/sandbox-sefaz.postman_collection.json` (15 pastas, 137 requests). Vem com:
- Todas as rotas (emissão, cancelamento, download de XML/PDF e preview), agrupadas
  por documento, **com os corpos já preenchidos** com todos os campos que a
  SEFAZ/ANTT pedem (CNPJ/CPF válidos por módulo 11).
- Scripts de teste que **capturam automaticamente** a chave/identificador de cada
  emissão em variáveis de coleção (`chaveNfe`, `chaveCte`, `chaveMdfe`,
  `chaveNfse`, `ciot`, `codigoVp`), para os cancelamentos e downloads rodarem em
  sequência.

**Fluxo sugerido:** rode as pastas de cima para baixo. Para o cenário crítico,
rode `CT-e → Emitir CT-e Normal`, depois `MDF-e → Emitir MDF-e`, depois
`CT-e → Cancelar CT-e` (vai dar 528), `MDF-e → Encerrar MDF-e`, e de novo
`CT-e → Cancelar CT-e` (agora 101). Depois `CT-e → Preview no navegador` para ver
o DACTE e baixar o XML/PDF.

---

## Fontes usadas em cada catálogo de código

Requisito não-negociável: os códigos são reais, não inventados. Abaixo, a fonte
de cada catálogo e o que ficou como **aproximação**.

| Catálogo | Fonte | Observação |
|----------|-------|------------|
| **NF-e** (`cStat`) | [MOC 7.0, Anexo I](https://www.confaz.fazenda.gov.br/legislacao/arquivo-manuais/moc7-anexo-i-leiaute-e-rv.pdf) e notas técnicas, com complemento de [`nfephp-org/sped-nfe`](https://github.com/nfephp-org/sped-nfe). | 934 códigos em `src/catalogos/nfe-moc7.ts`. |
| **CT-e** (`cStat`) | **Tabela oficial completa de rejeições do MOC CT-e 4.00, Anexo I** (393 códigos, incluindo as NTs da reforma tributária), transcrita de [buscadorncm.com.br/cte/rejeicoes](https://buscadorncm.com.br/cte/rejeicoes) para `src/catalogos/cte-moc400.ts`. Códigos de status/evento fora dessa tabela (100, 101, 135, 217, 220, **528**...) continuam em `cte.ts`. | Completo. Os códigos antigos 306/319/320/321/489/490 tinham significado errado e foram corrigidos pelo texto oficial. |
| **MDF-e** (`cStat`) | **MOC MDF-e 3.00b** e notas técnicas 2024.001, 2024.002, 2025.001 e 2026.001 ([portal SVRS](https://dfe-portal.svrs.rs.gov.br/Mdfe/Documentos)); tabela de rejeições em `src/catalogos/mdfe-moc300.ts`. | 219 rejeições oficiais. Só o modal rodoviário é simulado; os demais rejeitam com 580. |
| **NFS-e** | [Documentação técnica do Sistema Nacional NFS-e](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica), leiaute 1.02: XML `NFSe` + `DPS`, evento `e101101` e **DANFSe v2.1**. | Códigos `E` **oficiais** (Anexos I e II). `A000`/`A001` (sucesso) são marcadores **deste sandbox**: a API real não devolve código de sucesso. |
| **CIOT** (ANTT) | Regras reais da **Resolução ANTT nº 6.078 / Portaria SUROC nº 16/2026**: CIOT obrigatório para todo transporte remunerado; **frete abaixo do piso mínimo bloqueia a geração**; cancelamento até **24h antes do início**; encerramento em até 5 dias. | Códigos `CIOT-000` a `CIOT-110` são marcadores **deste sandbox**. Os `CIOT-2xx`/`CIOT-3xx` são o prefixo mais o **código oficial da ANTT** ([DCS PEF v1.2](https://www.gov.br/antt/pt-br/assuntos/cargas/ciot-para-todos-1/dcs_pef_v1-2.pdf)). Equivalências no cabeçalho de `src/catalogos/ciot.ts`. |
| **Vale-Pedágio** (ANTT) | **Lei nº 10.209/2001** + regulamentação ANTT (Lei 10.561/2002): obrigatório no transporte de carga; responsabilidade do embarcador; fornecido **até o embarque**; **vedada antecipação em espécie**; multa de R$ 3.000/veículo/viagem. | ⚠️ **APROXIMAÇÃO nos códigos.** Sem tabela numérica oficial. Os códigos `VP-xxx` são marcadores **deste sandbox**; as **regras** são reais. |

### Prazos de cancelamento
- **NF-e**: 24h · **NFC-e**: 30 minutos · **CT-e e CT-e OS**: 7 dias · **MDF-e**: 24h · **NFS-e**: 30 dias (configurável, varia por município)
- **CIOT**: até **24h antes do início** do transporte (pesquisado — ANTT)
- **Vale-Pedágio**: sem prazo legal específico de cancelamento na fonte pesquisada

---

## Testes

Com a API no ar e um banco de teste, cada documento tem o seu script de ponta a ponta:

```bash
BASE_URL=http://localhost:3333 npx tsx scripts/testar-nfe.ts
# também: testar-nfce, testar-erros-cte, testar-cteos, testar-mdfe, testar-nfse, testar-ciot-vpo
```

## O que o sandbox ainda não simula

- Contingência EPEC e SVC, BP-e e GTV-e. O QR Code da NFC-e off-line leva um hash no lugar da assinatura digital.
- NF-e: ICMS desonerado e monofásico, MEI (CRT 4) e IBS/CBS fora dos CST 000, 200 e 410.
- MDF-e: só o modal rodoviário, sem os eventos de pagamento.
- Regras que dependem de cadastro oficial (IE ativa, razão social, documentos de outros sistemas): use `_simular`.
- Autenticação: quem acessa a API vê todos os documentos. Não use dados reais.

---

## Estrutura de pastas

```
src/
  catalogos/        # catálogos de código (nfe, cte, mdfe, nfse, ciot, valepedagio)
  config/           # leitura/validação do .env
  database/         # cliente Prisma (singleton)
  docs/             # Swagger/OpenAPI (config + payloads de exemplo)
  modules/          # um módulo por documento (routes, schemas, service)
    nfe/ nfce/ cte/ cteos/ mdfe/ nfse/ ciot/ valepedagio/ consulta/ arquivos/
  shared/
    motor/          # motor comum de emissão e cancelamento (+ _simular)
    xml/            # geração de XML fiel (cte.xml, mdfe.xml, nfse.xml, nfe.xml, ciot-vpo)
    pdf/            # geração de PDF com pdfmake (dacte, damdfe, danfse, danfe, comprovantes-antt)
    repositorio/    # acesso ao banco (repository genérico)
    schemas/        # schemas Zod compartilhados (endereço, participante, respostas)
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

---

## Licença

[MIT](LICENSE) © 2026 Ederson Arruda Ceccato ([tradução em português](LICENSE.pt-BR.md))
