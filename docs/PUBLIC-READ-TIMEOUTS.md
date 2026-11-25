# Prazos de leitura na homepage e em Competições

A homepage e o índice `/competicoes`, em todos os idiomas, limitam cada leitura pública a **4 segundos**. As três leituras da homepage correm em paralelo. Cada uma preserva os resultados que conseguiu obter e pode falhar independentemente das restantes. Um catálogo vazio e um catálogo indisponível têm mensagens distintas.

A leitura usa uma ligação privada e uma transação só de leitura. O PostgreSQL aplica `statement_timeout` de **2,5 segundos por instrução** dentro da transação. O prazo de 4 segundos inclui a aquisição da ligação e a transação inteira. Ao terminar ou expirar, o cliente fecha e o socket é encerrado. Chamadas simultâneas para a mesma leitura partilham a operação até à limpeza. Há até quatro operações que podem ter ligações abertas por instância e sem fila de pedidos. Se a limpeza falhar, essa leitura permanece fechada a novos pedidos até a instância ser reiniciada.

O índice de Competições usa o catálogo guardado diretamente. A sincronização continua disponível através da recolha existente e a visita ao índice deixa de a disparar. O prazo abrange as leituras desportivas destas duas páginas e não altera as rotas de detalhe nem os tempos de carregamento de imagens e de outros recursos do browser.

O cenário bloqueado pode ser repetido localmente com o build em modo de teste. A opção `E2E_STALLED_DB` abre um servidor TCP local que aceita o protocolo inicial e nunca responde às consultas. O teste espera que cada corpo HTTP termine e verifica a mensagem localizada, canonical e hreflang. Nenhuma base de dados é criada.

```bash
E2E_TEST_MODE=1 npm run build
E2E_STALLED_DB=1 E2E_PRODUCTION_BUILD=1 npm run test:e2e -- --project=chromium tests/e2e/public-read-timeouts.spec.mjs
```
