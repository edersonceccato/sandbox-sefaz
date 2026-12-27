# CLAUDE.md — Contexto do projeto para o Claude Code

Este arquivo registra **o que estamos construindo, por quê e como**, para que
qualquer sessão futura (com ou sem contexto anterior) continue de onde parou.

## O que é

Um **sandbox de emissão/cancelamento de documentos fiscais e de transporte** para
**AMBIENTE DE TREINAMENTO**. A API **simula** os
emissores oficiais (SEFAZ, prefeituras, ANTT) sem nunca falar com eles. O cliente
manda os dados, a API responde com os **mesmos códigos e regras reais** e devolve
**XML + PDF simulados**. **Nada tem valor fiscal.**

## Requisito não-negociável

Fidelidade aos **códigos e regras reais**. Não inventar código. Cada catálogo foi
montado a partir de fonte pública pesquisada (ver a seção "Fontes" do README).

## Stack e decisões

- Node.js + TypeScript, **Fastify**, **Prisma**, **PostgreSQL externo** (só
  `DATABASE_URL`, sem Docker), **Zod**, **pdfmake** + **qrcode** (PDFs), **PM2**.
- Código, variáveis, funções e comentários **em português**.
- Estrutura **modular por responsabilidade** (um módulo por documento; motor,
  xml, pdf, catálogos, repositório e utils compartilhados).

## Documentos são CLONES fiéis dos reais (atualização 2026-07-15)

A partir de arquivos reais fornecidos pelo usuário, XML e PDF foram reescritos
para serem cópias fiéis dos oficiais (não mais versões simplificadas):

- **XML**: `cteProc`, `mdfeProc`, `nfeProc`, NFS-e **Padrão Nacional** (`NFSe`+`DPS`),
  com QR Code, `protXXX` e eventos de cancelamento (`procEvento...`, tpEvento 110111).
- **CIOT/VPO**: devolvem **JSON de integração** no formato real da integradora ANTT.
- **PDF (pdfmake)**: `dacte.pdf.ts`, `damdfe.pdf.ts`, `danfse.pdf.ts`, `danfe.pdf.ts`,
  `comprovantes-antt.pdf.ts` — código de barras, QR Code real (exceto DANFE) e marca d'água.
- **Arquivos**: módulo `arquivos` expõe `GET /documentos/:chave/{xml,pdf,evento,visualizar}`.
  `visualizar` é uma página HTML de preview (PDF embutido + XML + downloads).
- Banco ganhou `pdfBase64`, `xmlEvento`, `protocoloCancelamento`.
- Geradores de XML/PDF são alimentados por objetos ricos montados nos services a
  partir dos schemas Zod (participante com endereço/IE, itens, componentes, etc.).

## Documentação OpenAPI automática (atualização 2026-08-05)

Swagger UI em **`/docs`** (+ `/docs/json` e `/docs/yaml`), gerado **das próprias
rotas** — mexeu no schema, a doc muda junto.

- **zod 4**: mensagens padrão de validação em português (`z.config` em `app.ts`). `overrides` no
  `package.json` corrige dependências do Prisma 6 com alerta no `npm audit`; remover ao trocar de versão.
- **`fastify-type-provider-zod`**: `validatorCompiler` global valida o corpo/params/
  query pelos schemas Zod declarados em cada rota (o helper `shared/utils/validar.ts`
  saiu; o formato de erro 400 `{ message, errors:[{campo,mensagem}] }` foi mantido no
  `setErrorHandler` via `hasZodFastifySchemaValidationErrors`).
- **Serializer é "documental"**: `setSerializerCompiler` devolve `JSON.stringify` puro.
  Os schemas de resposta servem só para o OpenAPI — nada é removido nem quebra
  (Decimal do Prisma, `dados` variável, etc.).
- **`src/docs/openapi.ts`**: registro do swagger, tags, descrição geral e um
  `transform` próprio que (1) deixa passar respostas binárias (PDF/XML/HTML) declaradas
  com `respostaArquivo()` e (2) transforma os campos `exemplo`/`exemploResposta` da rota
  em `examples` do JSON Schema (é o que preenche o *Try it out*).
- **`src/docs/exemplos.ts`**: payloads de exemplo (mesmos da coleção Postman).
- **`src/shared/schemas/respostas.ts`**: schemas de resposta compartilhados. O helper
  `documental()` (um `z.preprocess` no-op) deixa o tipo de ENTRADA `unknown` para o
  TypeScript aceitar devolver o objeto cru do Prisma sem perder a doc.
- **Respostas ganharam o bloco `arquivos`** com as URLs de `visualizar`/`pdf`/`xml`/
  `evento` (absolutas se `URL_PUBLICA` estiver no `.env`).

## Rejeições reais do CT-e (atualização 2026-12-20)

O pessoal reportou que "os erros não funcionavam": o CT-e só validava o CNPJ do
emitente, e alguns códigos do catálogo tinham **significado errado**.

- **Catálogo**: `src/catalogos/cte-moc400.ts` = tabela oficial completa de rejeições
  do **MOC CT-e 4.00, Anexo I** (393 códigos, texto oficial, gerado — não editar à mão).
  `cte.ts` junta com os códigos de status/evento; a tabela oficial vence em conflito.
- **Regras**: `regraVioladaCte()` em `cte.service.ts` (~90 regras: CNPJ/CPF/IE/município
  de cada participante, tomador, CFOP 676/519/524/908, valores, documentos, RNTRC 580,
  complemento/substituto contra o original, duplicidade 204).
- **IE por UF** com DV real (algoritmos do Sintegra): `shared/utils/inscricao-estadual.ts`.
  **Município IBGE** (DV + UF): `municipioIbgeValido()` em `validadores.ts`.
- **RNTRC/ANTT**: o CT-e não tem cStat próprio de RNTRC; a SEFAZ rejeita pelo schema do
  modal → **580**.
- **tpCTe=2 (Anulação)** não existe no leiaute 4.00 → **215**.
- `cfop` virou obrigatório (400 se faltar/formato errado); remetente/destinatário viraram
  opcionais no schema (a falta é a rejeição 469/470, como no MOC).
- Teste de ponta a ponta: `BASE_URL=... npx tsx scripts/testar-erros-cte.ts` (75 cenários).

## Auditoria de todos os documentos (atualização 2026-12-27)

- **Regras e catálogos oficiais** também em NF-e (`nfe-moc7.ts`), MDF-e (`mdfe-moc300.ts`,
  regras em `mdfe.regras.ts`) e NFS-e (`nfse-regras.ts`). Fontes no cabeçalho de cada catálogo.
- **Cancelamento/encerramento**: os códigos mudaram para os oficiais (ex.: NF-e fora do prazo
  **501**, repetido **573**; MDF-e encerrado **609**, evento repetido **631**; NFS-e **E0822/E0840**).
- **MDF-e**: CIOT obrigatório para prestador (**684**); carga lotação exige `lotacao`, `ncm` e
  `pagamento`; mesma placa/UF em aberto dá **611**. Só o modal rodoviário existe (senão **580**).
- **CIOT**: `CIOT-2xx/3xx` = código oficial da ANTT. **VPO**: só TAG ou leitura de placa.
- **CNPJ alfanumérico**: use `limparDocumento()` para CNPJ/CPF/chave (mantém letras) e
  `somenteDigitos()` só para IE, IBGE, CEP, NCM, CFOP e telefone.
- **Concorrência**: `umPorVez()` (`shared/motor/fila.ts`) serializa emissão por emitente e
  cancelamento por chave. Vale para um processo só (PM2 com `instances: 1`).
- **`_simular`** só aceita código de sucesso da própria operação; código de outra dá 400.
- **Código de barras** é CODE-128C real, lido por leitor. O DANFE não tem QR Code (rejeição 393).
- **Exemplos**: nunca usar dados reais (nome, placa, CNPJ, chave) em exemplos, Postman ou README.
- **Testes** (com a API no ar): `BASE_URL=... npx tsx scripts/testar-<nfe|nfce|nfse|erros-cte|cteos|mdfe|ciot-vpo>.ts`.

## Eventos e documentos novos (atualização 2026-12-27)

- **Motor de eventos**: `processarEvento()` (`shared/motor/evento.ts`) grava em `documentos_eventos`.
  Evento novo = catálogo + `validar` + XML; usa a mesma fila `cancelar|<chave>` do cancelamento.
- **Impostos da NF-e/NFC-e**: `nfe.impostos.ts` calcula o que falta e confere o que vem. CRT 3 exige
  `itens[].impostos` com `ibsCbs` (1115). Alíquotas e datas do IBS/CBS ficam só em `VIGENCIAS_IBSCBS`.
- **NFC-e** (`modules/nfce`) reaproveita o fluxo da NF-e por `PerfilNota`; **CT-e OS** em `modules/cteos`;
  CT-e Simplificado em `/cte/simplificado/emitir`.
- **Manifestação do destinatário** (`manifestarNfe`): confirmação válida impede o emitente de cancelar (**221**).
- **Inutilização** (`nfe.inutilizacao.ts`, tabela `inutilizacoes`): vale para NF-e e NFC-e; a numeração automática pula a faixa.
- **NFC-e off-line**: campo `contingencia` (tpEmis 9). É o que o cancelamento por substituição (110112) exige da nota substituta.
- **CT-e substituto**: exige desacordo no original (**739**); `alteraTomador` troca o tomador (**740/741/742**).
- **Piso mínimo**: `ciot.piso.ts` calcula pela tabela da ANTT; `src/catalogos/piso-minimo.ts` é gerado, trocar a cada portaria.
- **CIOT** vencido encerra sozinho na consulta (`encerrarCiotVencido`).
- **PDF**: `carimbo.ts` põe CANCELADA/SUBSTITUIDA depois do evento.

## Modelo de dados

Um único modelo genérico `Documento` guarda todos os tipos (campo `tipo`:
`NFE|NFCE|CTE|CTEOS|MDFE|NFSE|CIOT|VALEPEDAGIO`). Estados: `AUTORIZADO`, `CANCELADO`,
`ENCERRADO`, `REJEITADO`. `DocumentoVinculado` liga o MDF-e aos CT-e/NF-e
transportados (é o que sustenta a regra de bloqueio 528).

## Regras de negócio implementadas (as importantes)

- **Validação real**: CNPJ/CPF por **módulo 11**; chave de acesso de **44 dígitos
  com DV real** (módulo 11, padrão SEFAZ); campos obrigatórios por tipo.
- **Rejeição fiscal ≠ erro HTTP**: rejeição volta **200** com
  `{ sucesso:false, cstat, mensagem }` (imita o webservice). Erro estrutural = 400.
- **`_simular`**: campo opcional que força qualquer código do catálogo daquele
  documento (sucesso ou rejeição). Código inexistente → 400.
- **Prazos**: NF-e 24h · NFC-e 30 min · CT-e 7 dias · MDF-e 24h · NFS-e 30 dias (configuráveis).
- **CT-e ↔ MDF-e (crítico)**: o CT-e **não pode ser cancelado** enquanto houver
  MDF-e **AUTORIZADO** que o transporta → rejeita com **528**. Só libera depois do
  **encerramento** do MDF-e (evento **132** → status `ENCERRADO`).
- **CIOT**: frete abaixo do **piso mínimo** bloqueia a geração (`CIOT-102`);
  cancelamento só **até 24h antes do início** da viagem (`CIOT-107`).
- **Vale-Pedágio**: **veda pagamento em espécie** (`VP-103`); deve ser fornecido
  **até o embarque** (`VP-102`).

## Onde está cada coisa

- Catálogos de código: `src/catalogos/*.ts`
- Regras por documento: `src/modules/<doc>/<doc>.service.ts`
- Motor comum (emissão + `_simular`): `src/shared/motor/motor.ts`
- Motor de cancelamento (prazo, dependências): `src/shared/motor/cancelamento.ts`
- Validadores (CNPJ/CPF/chave): `src/shared/utils/`
- XML: `src/shared/xml/gerador-xml.ts` · PDF: `src/shared/pdf/gerador-pdf.ts`
- Acesso ao banco: `src/shared/repositorio/documentos.repository.ts`
- Swagger/OpenAPI: `src/docs/openapi.ts` · exemplos: `src/docs/exemplos.ts`
- Schemas de resposta (documentação): `src/shared/schemas/respostas.ts`

## Validação feita (não só leitura de código)

Subimos um Postgres de teste (container na porta 5433), rodamos as migrações,
subimos o servidor e testamos via `curl` **todos** os cenários exigidos para cada
documento: emissão com sucesso, rejeição por validação real (CNPJ inválido),
cancelamento dentro e fora do prazo (código certo), e o fluxo completo
CT-e→MDF-e→bloqueio 528→encerramento 132→cancelamento 101. Todos passaram.
Ver `PROGRESS.md` para o resultado detalhado.

## Como continuar / rodar

Ver `README.md` (instalação, endpoints, payloads, coleção Postman e as fontes de
cada catálogo). Para testar rápido: `npm run dev` e importar a coleção em
`postman/`.

## Pendências / possíveis próximos passos

- NF-e: ICMS desonerado/monofásico, CRT 4 (MEI), IBS/CBS fora dos CST 000/200/410.
- EPEC; eventos de pagamento do MDF-e; TAC-Agregado no CIOT;
  BP-e e GTV-e.
- IBS/CBS de 2028 em diante (`VIGENCIAS_IBSCBS` em `nfe.impostos.ts` repete 2027) e revisar os
  adiamentos de 2027 em cada documento (NF-e, CT-e e NFS-e têm datas diferentes).
- Autenticação e isolamento por usuário, se for hospedado para várias pessoas
  (`GET /documentos` lista tudo). Declarar o `securityScheme` no `registrarDocumentacao`.
