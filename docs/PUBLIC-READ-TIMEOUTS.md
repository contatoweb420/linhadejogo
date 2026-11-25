# Prazos de leitura na homepage e em Competições

A homepage e o índice `/competicoes`, em todos os idiomas, limitam cada leitura pública a **4 segundos**. As três leituras da homepage correm em paralelo. Cada uma preserva os resultados que conseguiu obter e pode falhar independentemente das restantes. Um catálogo vazio e um catálogo indisponível têm mensagens distintas.

A leitura usa uma ligação privada e uma transação só de leitura. O PostgreSQL aplica `statement_timeout` de **2,5 segundos por instrução** dentro da transação. O prazo de 4 segundos inclui a aquisição da ligação e a transação inteira. Ao terminar ou expirar, inicia-se o encerramento do cliente. O socket TCP ou TLS é encerrado independentemente da promessa do driver. O lugar continua ocupado até ao evento de fecho do transporte. Um pedido que chegue durante a limpeza recebe o estado de indisponibilidade e pode voltar a tentar depois da libertação. O SQLSTATE `57014` é uma resposta do PostgreSQL. O prazo da aplicação usa um código diferente.

Chamadas simultâneas para a mesma leitura partilham a operação ativa. O limite de **quatro operações por processo** inclui as que estão em limpeza. Uma quinta operação falha de imediato, sem fila. Cada operação cria uma ligação. Pedidos espaçados originam novos handshakes. O limite multiplica-se pelo número de instâncias Vercel e não inclui as ligações dos restantes consumidores da aplicação. Os limites e o comportamento do pooler de Production exigem validação separada.

O índice de Competições usa o catálogo guardado diretamente. A sincronização continua disponível através da recolha existente e a visita ao índice deixa de a disparar. O prazo abrange as leituras desportivas destas duas páginas e não altera as rotas de detalhe nem os tempos de carregamento de imagens e de outros recursos do browser.

O cenário bloqueado pode ser repetido localmente com o build em modo de teste. A opção `E2E_STALLED_DB` abre um servidor TCP local que aceita o protocolo inicial e nunca responde às consultas. O teste espera que cada corpo HTTP termine e verifica a mensagem localizada, canonical e hreflang. Nenhuma base de dados é criada.

```bash
E2E_TEST_MODE=1 npm run build
E2E_STALLED_DB=1 E2E_PRODUCTION_BUILD=1 npm run test:e2e -- --project=chromium tests/e2e/public-read-timeouts.spec.mjs
```

## Integração local com PostgreSQL

O script abaixo cria uma instância de teste isolada, limitada a loopback, com TLS e um certificado local. Precisa dos binários PostgreSQL, Python 3 e OpenSSL. A instância é parada no fim e os logs são preservados em `.cache/validacao-postgres`.

```bash
bash scripts/test-public-read-postgres.sh /caminho/para/binarios/postgresql
```

O teste exige TLS com verificação do certificado, confirma uma leitura normal, observa o `SELECT` lento no servidor e exige a resposta de cancelamento do PostgreSQL. Depois verifica a recuperação e a ausência de sessões da aplicação. O teste de concorrência conta as sessões no servidor e verifica o limite com quatro operações distintas e doze chamadores. A ligação é direta ao PostgreSQL descartável. Nenhum pooler foi validado neste cenário.
