# Scripts SQL — Terra A3

Banco acadêmico: **MySQL 8.4 / InnoDB**. Os dados de demonstração são fictícios.

No MySQL Workbench, conecte-se a uma instância de estudo, abra cada arquivo como script e execute-o inteiro nesta ordem:

| Arquivo | Conteúdo |
| --- | --- |
| `01_banco_e_tabelas.sql` | Cria `terra_a3` e as sete tabelas do esquema do projeto, com chaves, restrições e índices. |
| `02_views.sql` | Cria duas visões para consultar deslocamentos e confirmações de alertas. |
| `03_triggers.sql` | Impede que o autor confirme o próprio alerta, por inserção ou alteração. |
| `04_procedure.sql` | Resume quantidade de deslocamentos, distância e CO₂ evitado estimado por modal e origem dos registros. |
| `05_dados_teste.sql` | Insere registros fictícios nas sete tabelas. |
| `06_consultas.sql` | Demonstra JOINs, filtros, agrupamentos, subconsulta e execução da procedure. |

Os scripts 01 e 05 são destinados à primeira execução em um banco de estudo vazio. Use uma conta com permissões de criação de banco, tabelas, visões, gatilhos e procedures. Na linha de comando, também é possível rodar a partir da raiz do projeto:

```bash
for arquivo in sql/0*.sql; do
  mysql --default-character-set=utf8mb4 -u SEU_USUARIO -p < "$arquivo" || exit 1
done
```

Resultados esperados: as duas ocorrências ativas aparecem com 1 e 0 confirmações; `CicloTeste` aparece com 45 pontos; o registro manual de 5 km de bicicleta tem estimativa de 1,018 kg de CO₂ evitado. A estimativa usa um cenário de referência de 10 km/L e 2,035 kg de CO₂/L; ela não mede a poluição do ar.

Para conferir o gatilho e a chave composta, rode separadamente depois da carga; ambas as operações devem falhar:

```sql
USE terra_a3;
-- Autor tentando confirmar o próprio alerta: erro 1644.
INSERT INTO confirmations VALUES ('a3-a1','a3-u1',1795132800000);
-- Usuário tentando repetir uma confirmação: erro 1062.
INSERT INTO confirmations VALUES ('a3-a1','a3-u2',1795132800000);
```

`db/mysql/` contém o esquema e as ferramentas do adaptador MySQL da aplicação. Esta pasta `sql/` contém a demonstração acadêmica e não altera o banco da instância hospedada.

Os seis scripts foram executados em MySQL Community Server 8.4.13. A verificação confirmou as sete tabelas, os valores esperados e a rejeição das operações que violam a regra de confirmação, a chave composta, a integridade referencial e a restrição de severidade.
