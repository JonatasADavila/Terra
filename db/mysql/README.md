# Terra A3 — MySQL 8.4

O esquema de sete tabelas usa InnoDB, chaves estrangeiras, índices e UTF‑8 (`utf8mb4`). Identificadores, aliases, coordenadas, datas em milissegundos, histórico e pontuação são preservados na importação. A tabela `confirmations` liga usuários a alertas, com chave primária composta. O login do site continua sendo feito pela plataforma; o banco armazena o perfil e o consentimento, sem senhas de usuários do Terra.

## Criar do zero para a A3

Abra `schema.sql` no MySQL Workbench. Crie um banco dedicado, selecione-o e execute o arquivo:

```sql
CREATE DATABASE terra CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
USE terra;
```

Alternativamente, numa pasta com os arquivos deste pacote, copie `.env.example` para `.env`, configure duas senhas distintas e execute `docker compose up -d`. O MySQL local ficará em `127.0.0.1:3307`, banco e usuário `terra`. O arquivo SQL é aplicado na criação inicial do volume. O pacote não contém credenciais ou dados pessoais.

## Migrar dados existentes

1. Prepare um banco MySQL vazio e aplique `schema.sql`. Use uma cópia consistente do SQLite/D1 com as migrações do Terra já aplicadas. Se o D1 for exportado em SQL, carregue a exportação oficial em um SQLite local antes da importação (por exemplo, `sqlite3 terra-copia.sqlite ".read exportacao-d1.sql"`). Proteja a cópia: ela pode conter nomes, favoritos com coordenadas e relatos.
2. Instale as dependências com Node.js 24+ e `npm ci` nesta pasta. Configure `TERRA_MYSQL_URL` no ambiente, no formato `mysql://usuario:senha@host:3306/terra` (codifique caracteres especiais do usuário/senha no URL). Para uma autoridade certificadora própria, configure também `TERRA_MYSQL_CA_FILE`.
3. Execute `node migrate.mjs /caminho/terra-copia.sqlite`. O importador não edita a origem. Ele recusa um destino com registros, preserva as relações e confere contagens antes de confirmar a transação. Em caso de erro, as inserções são revertidas.

## Conectar ao site hospedado

A publicação atual do Terra usa D1 até que um servidor permanente seja configurado. O código do Site já aceita MySQL via HTTPS, usando o adaptador `db/database.ts` e a ponte deste pacote. Para hospedar a ponte, configure `TERRA_MYSQL_URL` e um `TERRA_MYSQL_BRIDGE_TOKEN` aleatório de alta entropia. Use uma conta MySQL dedicada, limitada a SELECT, INSERT, UPDATE e DELETE nas tabelas do Terra. Execute `npm start` em um servidor Node.js com acesso ao MySQL. A ponte escuta apenas no loopback e deve ficar atrás de um proxy HTTPS com certificado válido. Ela aceita apenas operações cadastradas e parâmetros; não coloque o token no navegador nem exponha a porta do MySQL.

Faça a virada em uma janela de manutenção: suspenda as gravações no D1, exporte o estado final, importe em um MySQL vazio, valide contagens e teste uma conta autorizada. No ambiente do Site, configure `TERRA_MYSQL_BRIDGE_URL` (URL HTTPS terminada em `/terra-db`), o token como segredo e `TERRA_DATABASE=mysql`. Confirme favoritos, ranking, alertas e histórico antes de reabrir a gravação. Guarde a origem para reversão; após novas gravações no MySQL, não volte ao D1 sem reconciliar os dados.

Para atualizar um banco Terra anterior à v3.1, aplique `upgrade-mobility-logs.sql` uma vez antes de usar o novo Painel de impacto. Ele acrescenta `mobility_logs`. O importador continua aceitando backups SQLite anteriores a essa tabela.
