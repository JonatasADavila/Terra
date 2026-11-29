# Terra A3 — Mobilidade Urbana Sustentável

> **Entrega A3:** consulte [sql/README.md](sql/README.md) para executar os scripts MySQL. Código do Terra v3.1 (revisão 8b1edd9). O arquivo de configuração mantém os nomes das conexões locais, sem o identificador do site publicado.

Interface própria responsiva, mapa OpenStreetMap colorido, trajetos e etapas dentro do aplicativo. Backend executado em Worker/Vinext com banco D1 e identidade autenticada pela plataforma Sites.

## Implementado

- Pesquisa geográfica integrada via API própria, proxy Nominatim com cache e limitador global no banco.
- Rotas de caminhada/bicicleta/carro via OSRM/FOSSGIS, alternativas e etapas internas, sem abrir Google Maps.
- Transporte público integrado VBB/transport.rest para Berlim/Brandemburgo: itinerários, linhas, horários, paradas e geometria. Fora da cobertura, informa indisponibilidade. Serviços externos não têm garantia de disponibilidade.
- Acompanhamento GPS em primeiro plano. Percursos a pé/bicicleta opcionais mediante autorização; validação de coordenadas, precisão, tempo e velocidade no backend.
- Conta com nome, consentimento, exportação e exclusão dos registros ativos do Terra. Identidade e login gerenciados pela plataforma; sem sistema paralelo de senhas/JWT.
- Favoritos privados persistentes, categorias casa/trabalho/lugar.
- Relatos persistentes de ciclovias, iluminação, lotação, atrasos e obstáculos; expiração, confirmação única, veto à autoconfirmação e encerramento pelo autor/gestor.
- Atualização da comunidade a cada 30s na aba aberta, e por mudança de viewport. Não é WebSocket/SignalR.
- Recompensas por GPS plausível, idempotência e teto de 100 pontos/dia UTC. Sem premiação financeira. Modelo básico não impede GPS adulterado.
- Painel gestor com registros agregados reais, concentração de incidentes e CSV. ADMIN_EMAIL é configurado apenas no servidor; usuários não podem escolher papel.

## Limites em relação à arquitetura acadêmica

Esta implementação hospedada usa D1/SQLite e login da plataforma; não é a implantação do pacote C#/PostGIS, Redis, GraphHopper e OTP. A arquitetura completa continua um trabalho separado de infraestrutura. Serviços de mapas/rotas externos estão integrados à interface própria, mas não são motores próprios hospedados pelo Terra.

Não há trânsito ao vivo de veículos privados, cobertura mundial de transporte coletivo, autenticação bcrypt/JWT própria, SLA de dois segundos, navegação garantida em segundo plano ou certificação LGPD. Estimativa ambiental exibida é condicional e ilustrativa (180 g CO2/veículo-km, 1 ocupante, escapamento), sem afirmar economia medida.

GPS bruto só é enviado para validar conclusão e não é persistido no banco, que armazena totais. Excluir dados remove registros ativos da conta Terra, não a identidade ChatGPT nem imediatamente backups operacionais da plataforma. Nenhum dado pessoal foi semeado para simular atividade.

## Arquivos

- `app/route.ts` e `lib/shell.ts`: HTML principal.
- `public/terra.html`: fonte legível do shell; regenerar lib/shell.ts após alterações no HTML.
- `public/terra.css`, `public/terra.js`: interface e interações.
- `app/api/[...path]/route.ts`: API autenticada.
- `lib/mobility.ts`: validação GPS e normalização do transporte.
- `db/schema.ts` / `drizzle/`: schema e migrações geradas.

## Testes realizados

- Build Vinext/Worker e TypeScript sem erros.
- Sintaxe JS e referências da interface.
- Validação GPS e normalização de transporte (fixture somente nos testes).
- API em SQLite em memória: identidade, papel, isolamento entre contas, confirmação única, consentimento, idempotência de pontos, exportação e exclusão.
- Endpoint real de transporte respondeu inicialmente; tentativa posterior sofreu timeout. Frontend informa falhas de fonte, sem inventar dados.
- QA visual em navegador e navegação GPS em dispositivo físico não foram executadas: ferramenta de navegador suportada indisponível no ambiente.

Comandos: `node tests/mobility.test.mjs`, `node tests/api.test.mjs`, `node node_modules/typescript/bin/tsc --noEmit`.

## Operação

Preservar audiência privada existente. Não expor cabeçalhos autenticados diretamente sem a camada de confiança da plataforma. Alterações de banco devem gerar novas migrações; nunca modificar migração aplicada. Fontes comunitárias têm limites globais e não são infraestrutura apropriada para expansão comercial sem contratação/instâncias próprias.

### Correção de localização — v2.1

- Localização consultada apenas por ação do usuário; a abertura não dispara rotas de exemplo que bloqueiam o botão GPS.
- A consulta de localização pode interromper um cálculo antigo. Respostas antigas não sobrescrevem a nova origem nem desbloqueiam uma consulta posterior.
- A aquisição tenta alta precisão e, em caso de sinal indisponível/timeout, uma segunda consulta de localização do aparelho. Permissão negada não é contornada; há diagnóstico de HTTPS, política de incorporação e orientação para habilitar a permissão.
- Exibição da precisão e horário da posição, marcador com círculo de incerteza. Dados imprecisos não rendem pontos. Distância ao traçado usa segmentos, evitando avisos falsos entre vértices distantes.
- Cancelar ou concluir interrompe o monitoramento antes da requisição ao servidor. Falha de salvamento mantém os pontos apenas em memória para nova tentativa; recarregar a página os descarta.
- Cache de provedores é opcional: falhas de leitura/gravação não impedem a consulta. A disponibilidade do motor externo continua necessária.
- Verificação: `node tests/gps.test.mjs`, `node tests/location-flow.test.mjs`, `node tests/mobility.test.mjs`, `node tests/api.test.mjs`, TypeScript e build. Geolocalização e respostas de provedores são simuladas nos testes. Não houve teste em dispositivo físico; o navegador de QA não está disponível neste ambiente.

### Navegação e mapa — v2.2

- Traçado com contorno branco de 13 px, linha de 8 px e setas de direção. Durante a navegação, o trecho concluído fica apagado e o restante permanece destacado.
- Projeção do GPS sobre segmentos da rota com progresso acumulado, próxima manobra, rua, distância pela via, distância restante e previsão estimada de chegada. Há tratamento de sinal impreciso e limites de avanço para reduzir saltos em cruzamentos.
- Orientação falada em português via Web Speech API. Ativada por clique, com botões para silenciar e repetir; avisos deduplicados em 300 m, 100 m, 25 m e chegada. A disponibilidade e a qualidade da voz dependem do navegador/sistema. Não há IA generativa nem reconhecimento de fala.
- Recálculo após pelo menos três amostras fora da rota por seis segundos, intervalo mínimo automático de 30 segundos, ou botão manual. Uma resposta atrasada não reabre uma navegação encerrada. A sessão de registro continua a mesma.
- Mapa vetorial com MapLibre GL JS 5.6.2, adaptador Leaflet 0.0.22 e estilo Liberty/OpenFreeMap modificado localmente: água azul, parques verdes, sem edifícios 3D, edifícios discretos somente em zoom próximo e menor densidade de POIs. Categorias hospitais, restaurantes, lojas e aeroportos filtram pontos mapeados; clique define o destino. Não são posições de aeronaves ao vivo nem um diretório completo de estabelecimentos.
- Fonte pública de mapas: OpenFreeMap / OpenMapTiles / OSM, com atribuição visível. Se WebGL ou a fonte vetorial falhar, há retorno ao mapa OSM padrão identificado na interface. A consulta HTTP de verificação do OpenFreeMap neste ambiente foi recusada pelo provedor (403/1010); renderização real não foi validada. Os arquivos das bibliotecas e licenças foram incluídos no aplicativo.
- Login: permanece a autenticação efetiva pelo ChatGPT e criação automática do perfil Terra. Esta hospedagem não expõe configuração de provedores externos. Google e cadastro independente por email NÃO foram implementados. Dependem de arquitetura de autenticação e hospedagem compatíveis, além do registro das credenciais OAuth. Nenhum botão finge uma integração inexistente.
- Limites: navegador em primeiro plano, mapa orientado ao norte (sem rotação de câmera), sem garantia de atualização com tela bloqueada, sem trânsito ao vivo e sem promessa de equivalência a navegação comercial. A navegação por manobras está disponível em caminhada, bicicleta e carro; o transporte público mantém seu itinerário regional por etapas.
- Testes: `node tests/navigation.test.mjs` e `node tests/location-flow.test.mjs`, além da suíte existente e build. São testes de lógica com coordenadas/voz simuladas, não um percurso físico nem QA visual.

### Correção de movimento e rotas — v2.3

- Removida a ponte MapLibre/Leaflet. Mapa vetorial e trajetos usam diretamente o mesmo motor MapLibre; Leaflet só é usado como alternativa exclusiva se WebGL não puder ser iniciado.
- Polilinhas e círculos reunidos em uma única fonte GeoJSON, com alterações agrupadas em um frame. Câmera ignora deslocamentos inferiores a 2 pixels. Atualização do traçado durante GPS exige avanço de 5 metros.
- Alertas durante movimento: debounce mínimo de 900 ms e intervalo de 10 segundos entre consultas disparadas pela câmera; consultas simultâneas coalescidas; dados idênticos não recriam cartões e marcadores; movimento automático durante navegação não consulta alertas.
- Trajetos de todos os modais: azul `#1a73e8`, linha única contínua de 6 px. Sem borda branca, setas decorativas na linha ou trecho verde. A seta da próxima manobra continua no painel.
- Testes de operações com mapa simulado e verificações da navegação aprovados. Não há medição de FPS no dispositivo do usuário nem QA visual disponível neste ambiente.


## Recomendação sustentável (v2.4)
A comparação Todos consulta caminhada, bicicleta, transporte público (cobertura regional) e carro. Regras transparentes priorizam caminhada até 25 minutos, bike até 40 minutos e depois transporte público; os limites podem ser ajustados ou desativados. Dentro de cada prioridade, usa menor duração e desempata pela distância. Não força modo ativo fora dos limites. A sugestão final só aparece após concluir consultas; seleção manual durante a consulta é preservada. Preferências duram a sessão da página.

A mensagem amigável usa tempo/distância calculados e compara com o carro quando disponível. Não há modelo generativo, trânsito ao vivo, roteamento por congestionamento, análise de relevo/clima/segurança ou tarifas globais. Economia descrita refere-se a combustível/passagem ao caminhar e combustível com bicicleta própria, sem inventar preços. Testes de regras e fluxo com provedores simulados; sem validação em navegador/aparelho nesta atualização.


## Transporte público v2.5
- VBB: normalização de cores oficiais quando presentes, cor Terra por modal nos demais casos, sentido/plataforma, paradas e horários, tempo total/a bordo/a pé/entre etapas. Cores do mapa seguem a legenda. Preço exibido somente quando `journey.price` informa valor e moeda; ausência não significa gratuidade.
- Atualização da viagem por refreshToken a cada 30 s em primeiro plano, cancelamentos preservados e sinalizados, falhas mantêm consulta anterior com aviso. Quadro de saídas consultado por parada e sentido. Horários VBB em Europe/Berlin. Não há posições GPS de veículos VBB.
- São Paulo: endpoints autenticados `/api/transit/sp/lines`, `/stops`, `/live` e painel próprio. Configure o segredo de runtime `SPTRANS_TOKEN` pelo mecanismo nativo de Sites. A chave e o cookie do Olho Vivo ficam no servidor. Sem a chave, o painel informa conexão pendente e não simula serviços. Login upstream via HTTPS; limites por usuário, timeout e descarte de respostas antigas.
- Posições SPTrans atualizam a cada 30 s e são ocultadas após 3 min, sem horário ou após falha. Previsões usam o relógio da fonte e America/Sao_Paulo, com virada de dia. Cadastro SPTrans necessário: https://www.sptrans.com.br/desenvolvedores/ .
- Planejamento completo entre endereços de São Paulo NÃO foi ativado: requer GTFS atualizado e um motor de planejamento, além do Olho Vivo. A lista de paradas não é convertida em polilinha fictícia; não há duração calculada da viagem em SP sem itinerário.
- Tarifas SP: referência comum consultada em 14/10/2026, R$5,30 ônibus / R$5,40 trilhos / R$9,38 integração comum sujeita às regras do Bilhete Único. Fonte https://www.sptrans.com.br/tarifas/ . Não se calcula tarifa individual, gratuidades, VT, benefícios, domingos ou soma de integrações automaticamente. Atualização desta tabela é manual.
- Validação: testes com fixtures de itinerários, cancelamento, preço ausente, cores, XSS, virada de dia, API/cookie/rate limit, resposta atrasada e erro offline. Sem validação visual em navegador, sem credenciais SPTrans reais e sem teste físico de ônibus/GPS.

### Desafios, ranking e trânsito — v2.4

- O convite ao movimento aparece depois de um cálculo com recomendação de caminhada, bicicleta ou patinete e fecha sem iniciar a navegação. O GPS de registro depende de consentimento separado. Em navegação sem registro, o navegador não acumula amostras para premiação.
- Novos registros pontuam 1 por 100 m válidos e 1 por 5 minutos em movimento, até 100 por dia no fuso America/Sao_Paulo. Registros antigos preservam sua pontuação. GPS é teste de plausibilidade e não comprova o modal. Sessões exigem distância e movimento mínimos e excluem intervalos acima de 90 segundos.
- Ranking por dia, semana (segunda a domingo), mês e ano, com posições empatadas e top 20. Opt-in com apelido único; a consulta só retorna pontuação/apelido/posição das outras contas inscritas. Sair da tabela preserva pontos pessoais. A visibilidade do site continua privada. Migração adiciona `users.ranking_alias` e índice por status/data/conta dos percursos.
- Patinete usa estimativa sobre rede ciclável e não garante permissão ou infraestrutura adequada. O custo informado do patinete e o combustível do carro são estimativas separadas; não há preço em tempo real. Tarifas desconhecidas não são exibidas como gratuitas.
- Camada de corredores pela SPTrans Olho Vivo (`/KMZ/Corredor`) usa cores por velocidade reportada e informa quando não há dados. Fica desativada sem `SPTRANS_TOKEN`; não substitui incidentes de trânsito nem entra no cálculo da rota. Categoria comunitária inclui obras, colisões e lentidão. Dados oficiais de CET por evento e roteamento GTFS ponto a ponto em São Paulo ainda exigem fontes e integração específicas.
- Pendências recuperadas: acesso da banca, teste de campo de GPS/voz, credenciais de produção e logins sociais, DER/privacidade revisados, custos que incluam todas as tarifas/aluguel, ingestão GTFS e regras de cobertura, monitoramento/backups para lançamento. C#/PostGIS continua em arquitetura separada. Os dados de trânsito do teste são exemplos sintéticos, não medições reais.

### Ranking, convite e localização — v2.5

- Ranking tem uma aba no menu principal. O cadastro de apelido fica acima da classificação e funciona mesmo antes do primeiro ponto. Falha ao carregar histórico não impede usar a classificação.
- O convite central abre a partir de rotas reais ativas. Modais preferidos com duração acima do limite podem ser apresentados como alternativa, com aviso, sem alterar a recomendação ou iniciar o GPS. Ao dispensar, a mesma oferta não reabre sozinha no mesmo cálculo.
- A localização tenta refinar posições aproximadas; navegação exige precisão adequada. O resultado tardio não substitui origem escolhida manualmente e uma estimativa com erro superior a 1 km não é usada como origem. Endereço ou origem no mapa funcionam sem GPS para planejamento.
- Validação das geometrias do provedor impede que resultados sem coordenadas válidas quebrem a seleção de rota. O comportamento de pontos, visibilidade e consentimento é o mesmo da versão anterior.

### Planejamento no celular — v2.7

- O fluxo começa com destino e origem confirmados, passa pela escolha do meio de transporte e abre o mapa em tela cheia somente ao escolher uma rota. Também é possível explorar o mapa ou marcar um ponto manualmente.
- A sugestão inicial convida a pedalar quando há uma rota ciclável e a preferência permite. Dispensar o convite mantém as alternativas disponíveis; aceitar leva à navegação com instruções na tela e por voz quando o navegador oferece suporte.

### MySQL e tempo de cálculo — v2.8

- A consulta começa sem pausas no navegador e mostra alternativas à medida que chegam. Requisições ao roteador público continuam espaçadas pelo limitador no servidor. Bicicleta e patinete podem compartilhar a mesma resposta de geometria.
- A infraestrutura publicada usa D1 por padrão. A implementação MySQL 8.4, o importador de SQLite e a configuração de ativação estão em [db/mysql](db/mysql/README.md). Use `node scripts/generate-mysql-queries.mjs --check` para conferir o catálogo de consultas.

### Impacto urbano em São Paulo — v3.0

O menu **Camadas → Impacto urbano · SP** reúne três visualizações independentes. Elas não alteram o roteamento. No celular, use **Explorar mapa sem trajeto** para abri-las.

- **Sinistros:** [Infosiga/Detran-SP](https://infosiga.detran.sp.gov.br/), ano de 2025 e município de São Paulo. O arquivo aberto de outubro de 2026 tinha 26.323 ocorrências fatais e não fatais, das quais 22.132 tinham coordenadas válidas na extensão verificada. O mapa mostra 15.051 ocorrências em 2.879 células de aproximadamente 250 m (pelo menos três por célula; o zoom reduz o detalhamento). Não inclui notificações sem boletim nem endereços individuais. Pontos são centros aproximados de células e não uma taxa por veículo. Para reproduzir: `python3 scripts/build-sp-crashes.py dados_infosiga.zip public/data/sp-crashes-2025.json`.
- **Trânsito e volume:** amostra da [CET, relatório MSVP 2019, tabelas 4 e 5](https://www.cetsp.com.br/media/1113490/relatorio-msvp-2019-revisao-2-junho-22.pdf): contagens de automóveis em três pontos e horários de pico. Os marcadores são aproximados, nas referências viárias descritas pela CET. Relatos recentes ficam em cor separada. A integração de velocidades dos corredores em tempo real continua condicionada à SPTrans e só mostra valores quando a fonte devolve dados.
- **Qualidade do ar:** endpoint público do [QUALAR/CETESB](https://arcgis.cetesb.sp.gov.br/server/rest/services/QUALAR/CETESB_QUALAR/MapServer/6), atualizado sob demanda e com cache de cinco minutos. O mapa indica observações das estações, sem atribuir a origem do poluente. Leituras inválidas ou com mais de seis horas aparecem sem leitura recente.
- **Comparar custos diretos:** quando há trajetória de carro e consumo informado, cenário de CO₂ no escapamento para gasolina C com 30% de etanol: distância em km ÷ km/L × 2,035 kg/L. Fatores por volume da [Tabela 6 do Inventário Nacional, ano-base 2024](https://dados.mma.gov.br/dataset/emissoes-atmosfericas-veiculos-automotores): 2,23 kg/L de gasolina A e 1,58 kg/L de etanol anidro. Inclui o CO₂ do etanol no escapamento, não inclui ciclo de vida e não estima poluição local.

Quando a consulta à CETESB estiver indisponível, o mapa mostra o recorte oficial de referência de 14/11/2026, 18h (São Paulo), com data visível e opção de nova tentativa. As cores no recorte descrevem a coleta indicada.

### Painel de impacto e Notícias — v3.1

- **Impacto** é público para consultar a rede QUALAR/CETESB por município/estação (com consulta direta à fonte pública no navegador se o servidor estiver indisponível) e simular CO₂ de escapamento; o histórico exige login. A calculadora também é acessível em Comparar custos diretos e reaproveita a distância quando disponível.
- O histórico pessoal combina percursos concluídos por GPS e lançamentos manuais por modal em dia, semana (segunda a domingo), mês e ano, no fuso de São Paulo. Os registros manuais não alteram ranking ou pontos. A estimativa de CO₂ evitado só usa caminhada, bicicleta e patinete elétrico marcados como substituição de carro, supondo a mesma distância e 10 km/L. A comparação com transporte coletivo na calculadora aceita apenas um fator fornecido pelo usuário. O cenário não demonstra causalidade sobre a qualidade do ar.
- **Notícias** consulta no servidor a página oficial da SPTrans, a CET e a editoria de Meio Ambiente da Agência Brasil enquanto aberta, com cache de cinco minutos. Quando a consulta do servidor falha, a SPTrans e a Agência Brasil também podem ser consultadas diretamente do navegador por CORS, sem credenciais ou localização. A CET usa a cópia de referência se a consulta do servidor não funcionar. São manchetes datadas e links, sem reprodução de matérias. Exibe a hora da consulta, última resposta disponível ou coleta de referência com data, conforme o caso. O Olho Vivo segue separado: ele monitora operação/frota, não é a fonte editorial.
- A migração D1 `0002` cria `mobility_logs`. Para bancos MySQL já inicializados, aplique `db/mysql/upgrade-mobility-logs.sql` antes de publicar essa versão com o MySQL. Em ambiente novo, a tabela está em `db/mysql/schema.sql`. Exportação/exclusão da conta inclui lançamentos manuais.
