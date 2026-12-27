# PROGRESS.md

## 2026-12-20 — Rejeicoes reais do CT-e (MOC 4.00)

### Problema
Reportado: "os erros nao estao funcionando". O CT-e so validava o CNPJ do emitente
(qualquer CFOP/IE/RNTRC passava) e os codigos 306/319/320/321/489/490 do catalogo
tinham significado diferente do oficial.

### O que foi feito
- `src/catalogos/cte-moc400.ts`: tabela oficial de rejeicoes do MOC CT-e 4.00 (393 codigos).
- `cte.service.ts`: ~90 regras reais com o cStat oficial (participantes, tomador, CFOP,
  valores, documentos, RNTRC, complemento/substituto, duplicidade).
- `inscricao-estadual.ts` (IE com DV das 27 UFs) e `municipioIbgeValido()`.
- Postman: payloads de CT-e completos + pasta "CT-e - Rejeicoes SEFAZ (MOC 4.00)" (25 requisicoes).
- `scripts/testar-erros-cte.ts`: 75 cenarios de ponta a ponta.

### Validacao (servidor real + Postgres descartavel)
- 75/75 cenarios do script ✅; colecao Postman de CT-e inteira com os cStat esperados ✅.
- IE: 29 de 30 exemplos do Sintegra validam e nenhum com DV trocado passa ✅
  (o de TO e duvida sobre o exemplo, nao sobre o algoritmo).
- Fluxo critico: CT-e 100 -> MDF-e 100 -> cancelar 528 -> encerrar 132 -> cancelar 101 ✅.

---

## 2026-08-05 — Documentacao OpenAPI/Swagger automatica nas rotas

### O que foi feito
- **Swagger UI em `/docs`** (+ `/docs/json` e `/docs/yaml`) com `@fastify/swagger`
  e `@fastify/swagger-ui`, gerado das proprias rotas via `fastify-type-provider-zod`.
- **Validacao passou para o Fastify**: `setValidatorCompiler(validatorCompiler)`; cada
  rota declara `schema.body/params/querystring`. O helper `shared/utils/validar.ts`
  foi removido e o formato do erro 400 (`{ message, errors:[{campo,mensagem}] }`) foi
  mantido no `setErrorHandler`.
- **Serializer documental** (`JSON.stringify` puro): schemas de resposta so documentam,
  nao filtram nem quebram a resposta real.
- `src/docs/openapi.ts` (config + transform proprio: respostas binarias e exemplos),
  `src/docs/exemplos.ts` (payloads prontos no *Try it out*),
  `src/shared/schemas/respostas.ts` (schemas de resposta compartilhados).
- **Rotas GET documentadas com o retorno completo**, inclusive as de arquivo, que
  aparecem com o botao **Download file** (PDF `application/pdf`, XML `application/xml`,
  preview `text/html`).
- **Novo bloco `arquivos`** em toda emissao/cancelamento com as URLs de
  `visualizar`/`pdf`/`xml`/`evento`. Nova env opcional `URL_PUBLICA` (deixa os links e
  o server do Swagger absolutos).

### Validacao (curl real, servidor na 3334)
- Spec com **22 rotas**, 9 tags, todas com response schema; `/docs` e assets 200.
- Emissao NF-e usando **o proprio exemplo publicado no Swagger** -> 100 ✅; download de
  `pdf` (application/pdf, `%PDF`), `xml` e `visualizar` (HTML) ✅; `evento` 404 antes e
  200 depois do cancelamento ✅.
- Rejeicao fiscal 207 continua **HTTP 200** ✅; erro estrutural 400 com a lista de
  campos ✅; `_simular` inexistente -> 400 ✅.
- NFS-e A000, CIOT CIOT-000, VPO VP-000 pelos exemplos do Swagger ✅.
- **Cenario critico revalidado**: CT-e 100 -> MDF-e 100 (com `ciotRef`/`valePedagioRef`)
  -> cancelar CT-e **528** -> encerrar MDF-e **132** -> cancelar CT-e **101** ✅.

---

## 2026-07-15 — Numeracao automatica (auto-incremento) dos documentos

### O que foi feito
- Novo modelo `Contador` (tabela `contadores`) + migration `contadores`.
- `contadores.repository.ts`: UPSERT atomico (INSERT ... ON CONFLICT ... RETURNING)
  para `proximo()` e `garantirMinimo()`; helper `resolverNumeroDocumento()`.
- `numero` virou **opcional** em NF-e/CT-e/MDF-e. Sem numero -> servidor atribui o
  proximo da sequencia (chave `TIPO|serie|CNPJ`). Com numero -> respeita e ajusta
  a sequencia (GREATEST) para nao colidir.
- NFS-e: `nNFSe`/`nDPS`/`nDFSe` agora sequenciais (antes eram aleatorios).
- Postman: removido o `numero` fixo dos 15 corpos de emissao (demonstra o
  auto-incremento). README documenta a numeracao.

### Validacao (curl real)
- CT-e/NF-e/MDF-e sem numero -> 1, 2, 3... ✅
- CT-e com numero=500 -> usa 500; proximo auto -> 501 ✅
- NFS-e -> nNFSe/nDPS 1,2... ✅

---

## 2026-07-15 — DACTE mais fiel + logo placeholder

### O que foi feito
- **DACTE (`dacte.pdf.ts`) reescrito** para ficar bem mais parecido com o real:
  strip horizontal MODAL|FL|MODELO|SERIE|NUMERO + DATA E HORA no cabecalho;
  coluna esquerda TIPO CT-E / TIPO SERVICO / IND. GLOBALIZADO / TOMADOR ao lado do
  codigo de barras; novas faixas OUTRAS CARACTERISTICAS, QTD/PESO/CUBAGEM/VOLUMES,
  % RED. BC, USO EXCLUSIVO DO EMISSOR e RESERVADO AO FISCO.
- **Placeholder de logo** (`logoPlaceholder()` em base-pdf) no cabecalho do DACTE
  (o usuario troca depois pela logo real).
- **Rodape** de todos os PDFs agora traz o aviso de treinamento, e o
  DACTE tem uma linha centralizada com o mesmo aviso no fim.

---

## 2026-07-15 — Container no CT-e + vínculo real de CIOT/Vale-Pedágio no MDF-e

### O que foi feito
- **Container/lacre no CT-e**: `documentos[].containers` e
  `documentos[].unidadeTransporte` → saem no XML como `infUnidCarga`
  (tpUnidCarga=1, idUnidCarga, `lacUnidCarga>nLacre`) e `infUnidTransp`, dentro do
  `infNFe`. Também aparecem nos "Documentos Originários" do DACTE.
- **CIOT/Vale-Pedágio no MDF-e por referência**: novos campos `ciotRef` e
  `valePedagioRef`. O service busca o CIOT/VPO emitido e preenche `infCIOT`/`valePed`
  com os dados reais. **Sem referência → grupos saem em branco** (só `RNTRC`).
  Corrige o comportamento: o exemplo antigo do Postman tinha CIOT/vale hardcoded.
- **Postman**: exemplo de MDF-e sem CIOT/vale (blank) + novo "MDF-e com CIOT e
  Vale-Pedágio vinculados" (usa `ciotRef`/`valePedagioRef`), e novo "CT-e com
  Container". 50 requests.

### Validação (curl real)
- MDF-e sem CIOT/VPO → XML sem `infCIOT`/`valePed` (só `RNTRC`). ✅
- Emitir CIOT+VPO e referenciar no MDF-e → `infCIOT` e `valePed` preenchidos. ✅
- CT-e com container → `infUnidCarga`/`lacUnidCarga`/`infUnidTransp` no XML. ✅

---

## 2026-07-15 — Documentos como CLONES fiéis dos reais (XML + PDF)

### O que foi feito
Reescrita da geração de documentos para serem **cópias fiéis** dos oficiais, a
partir de arquivos reais fornecidos pelo usuário (pasta `Downloads/Documentos
fiscais`: CT-e, MDF-e, NFS-e com XML+PDF; CIOT e VPO com JSON de integração).

- **XML fiel ao layout oficial**: CT-e (`cteProc`), MDF-e (`mdfeProc` com
  infANTT/CIOT/valePed/veicTracao/seg), NF-e (`nfeProc`), NFS-e **Padrão
  Nacional** (`NFSe` + `DPS`) — antes era ABRASF simplificado. Eventos de
  cancelamento reais (`procEventoCTe`/`procEventoMDFe`/`procEventoNFe`,
  `tpEvento 110111`; encerramento `110112`). QR Code e `protXXX` inclusos.
- **CIOT e VPO**: retornam o **JSON de integração** no formato real da
  integradora ANTT (CIOT com Ciot/Verificador/Senha; VPO com ProtocoloValePedagio).
- **PDF com a mesma cara**: migrado de PDFKit para **pdfmake**. Novos layouts
  **DACTE, DAMDFE, DANFSe v1.0, DANFE** + comprovantes CIOT/VPO, com código de
  barras (da chave), **QR Code real** (lib `qrcode`) e marca d'água diagonal.
- **Download e preview**: novo módulo `arquivos` com
  `GET /documentos/:chave/{xml,pdf,evento,visualizar}`. A rota `visualizar` é uma
  página HTML com o PDF embutido + XML + botões de download.
- **Banco**: novas colunas `pdfBase64`, `xmlEvento`, `protocoloCancelamento`
  (migration `arquivos_e_evento`).
- **Schemas ricos**: participantes com `documento`/`ie`/`endereco`, itens da NF-e,
  componentes de valor do CT-e, veículo/CIOT/vale-pedágio/seguros do MDF-e, etc.
- **Postman** refeito: 48 requests, corpos completos, + rotas de download/preview.

### Validação executada (curl real + inspeção visual dos PDFs)
Todos os 6 documentos emitem com XML/JSON fiel e PDF renderizado (DACTE, DAMDFE e
DANFSe conferidos visualmente contra os arquivos reais — bateram). Cadeia crítica
CT-e→MDF-e mantida (528→132→101) e evento `procEventoCTe` (110111) gerado.
Endpoints de download entregam arquivo com `Content-Disposition` correto
(XML p/ fiscais, JSON p/ CIOT/VPO) e a página de preview responde 200.

### Dependências
+ `pdfmake@0.2.20`, `qrcode`. PDFKit removido do uso (geradores antigos apagados).

---

## 2026-07-14

### O que foi feito
Construção **do zero** do Sandbox SEFAZ/ANTT (ambiente de treinamento): API REST em Node.js + Fastify + Prisma + TypeScript que simula a
emissão e o cancelamento de **NF-e, CT-e, MDF-e, NFS-e, CIOT e Vale-Pedágio**,
com códigos e regras reais, XML + PDF simulados, e o campo `_simular`.

### Pesquisa de fontes (antes de codar os catálogos)
- **NF-e cStat**: tabela pública de `nfephp-org/sped-nfe` (`storage/cstat.json`).
- **CT-e**: família SEFAZ; confirmados **528** (bloqueio por MDF-e), **501**, **220**.
- **MDF-e**: confirmado **132** (encerramento homologado).
- **NFS-e**: padrão **ABRASF** (aproximação — sem tabela nacional única).
- **CIOT**: Resolução ANTT nº 6.078 / Portaria SUROC 16/2026 (piso mínimo bloqueia
  geração; cancelamento até 24h antes do início; encerramento em 5 dias).
- **Vale-Pedágio**: Lei 10.209/2001 + ANTT (obrigatório; até o embarque; sem espécie).

### Arquivos criados (principais)
- Config: `package.json`, `tsconfig.json`, `.env.example`, `.env`, `.gitignore`,
  `ecosystem.config.js`
- Banco: `prisma/schema.prisma`, `sql/schema.sql`, migração `prisma/migrations/*`
- Catálogos: `src/catalogos/{tipos,nfe,cte,mdfe,nfse,ciot,valepedagio}.ts`
- Compartilhado: `src/shared/motor/{motor,cancelamento}.ts`,
  `src/shared/xml/gerador-xml.ts`, `src/shared/pdf/gerador-pdf.ts`,
  `src/shared/repositorio/documentos.repository.ts`,
  `src/shared/utils/{validadores,chave-acesso,datas,uf,validar}.ts`,
  `src/shared/erros/erros-http.ts`
- Módulos: `src/modules/{nfe,cte,mdfe,nfse,ciot,valepedagio,consulta}/*`
- App: `src/app.ts`, `src/server.ts`
- Docs: `README.md`, `CLAUDE.md`, este `PROGRESS.md`
- Postman: `postman/sandbox-sefaz.postman_collection.json` (7 pastas, 30 requests)

### Validação executada (curl real, Postgres em container na porta 5433)
Todos os cenários passaram:

| Documento | Sucesso | Rejeição validação | Cancel dentro prazo | Cancel fora prazo |
|-----------|:-------:|:------------------:|:-------------------:|:-----------------:|
| NF-e | 100 ✅ | 207 (CNPJ) ✅ | 101 ✅ | 220 ✅ |
| CT-e | 100 ✅ | 207 (CNPJ) ✅ | 101 ✅ | 220 ✅ |
| MDF-e | 100 ✅ | 396 (sem vínculo) ✅ | — | 220 ✅ |
| NFS-e | A000 ✅ | E001 (CNPJ) ✅ | A001 ✅ | E160 ✅ |
| CIOT | CIOT-000 ✅ | CIOT-102 (piso) ✅ | CIOT-001 ✅ | CIOT-107 ✅ |
| Vale-Pedágio | VP-000 ✅ | VP-103 (espécie) ✅ | VP-001 ✅ | — |

**Cenário crítico CT-e ↔ MDF-e** (todos ✅):
1. Emitir CT-e → 100
2. Emitir MDF-e vinculando o CT-e → 100
3. Cancelar CT-e → **bloqueado 528**
4. Encerrar MDF-e → **132**
5. Cancelar CT-e de novo → **101**

Extras verificados: chave de 44 dígitos com **DV módulo 11 válido**; CNPJ/CPF por
módulo 11 (válidos aceitos, inválidos rejeitados); PDF real (assinatura `%PDF`);
`_simular` forçando 301; NF-e Complementar sem referência → 400 estrutural.

### Observações
- Rejeição fiscal volta HTTP 200 (imita webservice); erro estrutural volta 400.
- Catálogos CT-e/MDF-e trazem o subconjunto de códigos mais usados; NF-e completa.
- NFS-e, CIOT e Vale-Pedágio têm códigos aproximados (documentado no README) — as
  regras são reais, os códigos numéricos próprios (não há tabela oficial única).

## 2026-12-27 — Auditoria de todos os documentos

Banco vazio, todos os testes rodados duas vezes seguidas, com saída 0:
NF-e 126 verificações · NFS-e 105 · CIOT/VPO 84 · CT-e e MDF-e todos os cenários.
Coleção Postman executada inteira. Código de barras e QR Code lidos por leitor.
O detalhe das mudanças está no CLAUDE.md, seção "Auditoria de todos os documentos".

## 2026-12-27 — Eventos, consultas e documentos novos

Entraram: NFC-e, CT-e OS e CT-e Simplificado; NF-e no regime normal; IBS/CBS na NF-e e na NFS-e;
carta de correção, comprovante de entrega, desacordo, condutor e NF-e no MDF-e, retificação e
encerramento do CIOT, substituição da NFS-e; status do serviço, MDF-e não encerrados e PDF "CANCELADA".

Os 7 scripts de teste rodaram duas vezes cada, com saída 0 e nenhum erro 500:
NF-e 284 verificações · NFC-e 82 · NFS-e 179 · CIOT/VPO 124 · CT-e, CT-e OS e MDF-e todos os cenários.
Coleção Postman (126 requisições) executada inteira em banco vazio. Nada foi comparado com a SEFAZ real.

## 2026-12-27 — Substituições, piso mínimo, inutilização e manifestação

Entraram: CT-e substituto com desacordo obrigatório (739) e troca de tomador (740, 741, 742); piso mínimo
de frete calculado pela Portaria SUROC 22/2026; NFC-e em contingência off-line e cancelamento por
substituição (110112); inutilização de numeração da NF-e e da NFC-e; manifestação do destinatário.

Os 7 scripts de teste rodaram duas vezes cada, em banco vazio e em banco já usado, com saída 0 e nenhum erro 500:
NF-e 331 verificações · NFC-e 126 · NFS-e 179 · CIOT/VPO 139 · CT-e, CT-e OS e MDF-e todos os cenários.
Coleção Postman (137 requisições) executada inteira em banco vazio. Nada foi comparado com a SEFAZ ou a ANTT reais.
