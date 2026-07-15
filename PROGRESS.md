# PROGRESS.md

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
