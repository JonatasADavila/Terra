# Terra Mob

Mobilidade urbana sustentável. Projeto acadêmico A3 de **Jônatas Alencar D’Avila** e **Luana Caroline de França Lima**.

O Terra Mob reúne o planejamento e a descoberta de lugares da referência do Google Maps com a comparação de caminhos e a participação comunitária da referência do Waze. Tudo funciona no mesmo mapa e no mesmo planejador, com identidade própria. Não reproduz código, marcas ou serviços privados desses aplicativos. A integração de transporte público inspirada no Moovit continua pendente de fontes autorizadas.

## O que funciona nesta versão

- Mapa interativo MapLibre com base OpenStreetMap e atribuição visível.
- Busca explícita de lugares/endereço com Nominatim, sem autocomplete; seleção entre resultados reais.
- Rotas reais de carro com OSRM: geometria, alternativas quando o provedor as oferece, distância, duração estimada e instruções em português. Os tempos **não incluem trânsito ao vivo**.
- Inversão de pontos, seleção de alternativas pelo cartão ou pela linha no mapa e link compartilhável com coordenadas.
- Comparação por menor tempo estimado, diferença entre alternativas e horário estimado de chegada, considerando partida no momento do cálculo e horário de São Paulo. Não há previsão de trânsito futuro.
- Relatos compartilhados de trânsito intenso, acidente, obras, bloqueio, perigo e alagamento, com marcadores, filtros, confirmação e encerramento pelo autor. Sem dados fictícios de demonstração no app.
- Contexto da comunidade dentro de cada trajeto: avisos até 150 m dos segmentos da rota, na região consultada. Os relatos não alteram a geometria, a previsão de duração nem o roteamento automaticamente.
- Favoritos e destinos recentes neste navegador, exportação JSON e exclusão com confirmação.
- GPS solicitado pelo usuário, acompanhamento de posição e leitura manual das instruções pelo navegador. Não há recálculo automático nem anúncios de manobras por proximidade. GPS/voz precisam de validação em dispositivo físico.
- Rotas próprias de caminhada e bicicleta via OpenRouteService **quando a chave do provedor estiver configurada**. Não usamos o perfil de carro para esses modos.
- Layout para desktop e celular, zoom, enquadramento e duas opções de contraste da base cartográfica.

**Ainda não implementados:** transporte público integrado, fluxo de trânsito medido por provedor, pontuação, contas, armazenamento D1 e painel de gestores. Relatos dos usuários não são informações oficiais de trânsito e não equivalem à base do Waze. O resumo inicial descreve a visão do produto; o repositório recebido continha apenas um README, sem DER, migrações ou testes anteriores.

## Como a fusão funciona

| Referência | Característica incorporada | Integração no Terra Mob |
| --- | --- | --- |
| Google Maps | Busca, descoberta, diferentes modos e favoritos | Mesmos pontos de origem/destino e mesmo mapa para toda a experiência. |
| Waze | Alternativas, chegada estimada e ocorrências da comunidade | Relatos visíveis no mapa e na comparação de rotas; o botão Relatar publica no próprio Terra Mob. |
| Terra Mob | Mobilidade sustentável e controle dos dados | Mantém caminhada/bicicleta como perfis próprios, exportação e exclusão de dados, e identifica a procedência das informações. |

Para publicar, escolha uma das seis categorias, selecione o ponto no mapa (ou insira coordenadas/use seu centro), escreva uma descrição opcional e concorde explicitamente em compartilhá-los. Publique apenas em segurança e sem dados pessoais. Relatos expiram em 90 minutos; a interface atualiza a região a cada 45 segundos enquanto está visível e depois de mover o mapa. A ausência de relatos não significa via livre. O autor pode encerrar um relato; outros navegadores podem confirmar uma única vez, sem aumentar sua validade.

A comunidade usa um Durable Object SQLite próprio (`Community`), persistente no runtime local do Wrangler, com namespace compartilhado. Não precisa de chave de serviço externo. O cookie HttpOnly `terra_community`, SameSite=Strict (Secure em HTTPS), dura 30 dias e é uma credencial anônima para o navegador; seu hash identifica o autor no servidor. Não representa conta, pessoa verificada ou mecanismo antifraude completo. Limpar o cookie perde o controle dos relatos até expirarem. A API rejeita escritas de outra origem, limita o corpo a 2 KiB, as descrições a 160 caracteres, as publicações a 5 relatos ativos dos últimos 10 minutos por sessão e a capacidade total do feed a 500 relatos/100 KB. Também evita duplicações recentes do mesmo tipo a menos de 40 m. Essa é uma implementação acadêmica de uso moderado; publicação em escala exige autenticação, moderação e proteção adicional contra abuso.

## Desenvolvimento

Use Node.js **24.19 ou superior** e o checkout existente. Cada tarefa na nuvem já é isolada; não crie outro worktree a menos que seja solicitado.

```sh
cd /workspace/Terra
export npm_config_cache=/tmp/terra-npm-cache
npm ci
npm run build
npm test
```

Inicie dois processos, em terminais separados:

```sh
npm run dev:api
```

```sh
npm run dev
```

O Vite usa a porta 5173 e encaminha `/api` para a API local na porta 8787. O Worker também serve o build de `dist` na porta 8787; `npm run preview` sozinho serve apenas o frontend e não substitui a API. O build inicial é necessário porque o Wrangler usa `dist` como diretório de assets.

O script `scripts/dev-api.mjs` inicia o Wrangler com a configuração do repositório, encaminhando as requisições externas do workerd por um cliente Node compatível com o proxy do ambiente. A verificação TLS permanece ativa. Node usa as autoridades certificadoras do sistema. Não remova proxy nem desative TLS para resolver conectividade. Logs e cache do Wrangler usam os diretórios XDG existentes ou um caminho temporário gravável. Nenhuma credencial é escrita pelo script.

Validação funcional local:

```sh
curl --fail http://127.0.0.1:8787/api/health
curl --fail 'http://127.0.0.1:8787/api/routes?from=-46.57525,-23.54075&to=-46.5556924,-23.5585218&mode=driving'
```

Na interface, calcule o trajeto sugerido, confira o passo a passo e salve o destino. Os lugares sugeridos são pontos reais; as rotas só aparecem após consulta ao provedor. Uma alternativa não é garantida para todos os pares de pontos.

Testes de navegador:

```sh
# Se o ambiente já tem Chromium:
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:e2e

# Em outro computador, instale o navegador do Playwright uma vez:
npx playwright install chromium
npm run test:e2e
```

Os testes de interface usam fixtures e bloqueiam tiles públicos para evitar tráfego automatizado. Incluem consentimento/publicação, filtros, confirmação, remoção e contexto de ocorrências junto das rotas. São distintos da validação manual da API com provedores reais. Os testes da API verificam também propriedade dos relatos, deduplicação, expiração, limites, proteção de origem e apagamento de dados. O fluxo real com duas sessões independentes foi exercitado no runtime local e o relato de teste foi removido. A compilação verifica TypeScript e gera os assets de produção.

## Provedores, cobertura e condições

| Recurso | Fonte | Condições e limitações |
| --- | --- | --- |
| Mapa | [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) | Dados ODbL; atribuição permanente. Tiles públicos têm uso condicionado, sem SLA. Sem download offline, scraping ou pré-carregamento. O navegador respeita o cache HTTP. Contrate ou hospede os tiles para escalar. |
| Endereços | [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) | Serviço público para uso moderado, máximo de 1 requisição/s para a aplicação inteira, identificação e atribuição obrigatórias, sem autocomplete ou extração sistemática. Não envie dados pessoais/confidenciais. O Worker usa cache de 24 h e um Durable Object global com intervalo mínimo de 1,1 s. |
| Carro | [OSRM demo](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) | Uso razoável e não comercial; no máximo 1 requisição/s, sem garantia de atualização ou disponibilidade. Cache de 60 s e limite global. Rede viária OSM com cobertura variável; sem trânsito ao vivo. |
| A pé e bicicleta | [OpenRouteService](https://openrouteservice.org/plans/) | Exige chave. A cobertura segue a rede OSM; limites, custos, atribuição adicional e elegibilidade dependem do plano. Confirmar os termos atuais antes de ativar/contratar; a página de planos não pôde ser consultada nesta rede. Integração implementada, ainda não validada com uma chave real. |
| Transporte público SP | [SPTrans Olho Vivo](https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/) | Não integrado. Exige acesso autorizado; veículos/linhas ao vivo não são um planejador completo. Planejamento exige dados da rede e horários (por exemplo GTFS autorizado), calendário e motor de itinerários multimodais. A documentação retornou HTTP 403 nesta rede; revisar condições antes de integrar. |
| Trânsito | A definir | OSRM/OSM não fornecem o trânsito ao vivo do Google Maps ou Waze. É necessário contratar/autorizar uma fonte própria e seguir suas condições, inclusive restrições de exibição e cache. |
| Ocorrências | Comunidade Terra Mob | Dados enviados pelos usuários com consentimento, expiração de 90 minutos e atualização periódica. Não dependem de acesso ao Waze nem de uma API de trânsito. Sem garantia de veracidade ou cobertura; não representam velocidade medida das vias. |

As políticas de tiles e Nominatim e a página do OSRM demo foram consultadas durante a implementação. Serviços públicos não geram cobrança por chamada nesta configuração acadêmica, mas não constituem infraestrutura ilimitada ou contratada. Cloudflare Workers/Durable Objects têm limites e preços próprios; consulte [Cloudflare](https://developers.cloudflare.com/workers/platform/pricing/) antes de publicar. Não é possível garantir as mesmas informações ou previsões de aplicativos proprietários usando fontes diferentes.

Para trocar o provedor de geocodificação ou rotas sem alterar o código, configure `NOMINATIM_BASE_URL` ou `OSRM_BASE_URL` no servidor, com endpoint HTTPS compatível e sem barra final. Reavalie os termos, atribuição, autenticação e rate limits do novo provedor. Não são URLs aceitas de usuários da API. Mudar a configuração não invalida imediatamente o cache já existente.

## Chave opcional e publicação

Para caminhada/bicicleta, obtenha uma chave do OpenRouteService por uma conta autorizada. Na nuvem, configure `ORS_API_KEY` nas configurações seguras do ambiente; o script de desenvolvimento reaproveita a variável injetada. Fora da nuvem, o Wrangler aceita `.dev.vars` (ignorado pelo Git). Não envie chaves no chat, não as inclua no frontend nem as versione. Em produção, use `npx wrangler secret put ORS_API_KEY` com autenticação Cloudflare autorizada.

Endpoints HTTPS necessários: `tile.openstreetmap.org` (browser), `nominatim.openstreetmap.org`, `router.project-osrm.org` e, opcionalmente, `api.openrouteservice.org`. A troca de provedor exige liberar seu domínio no ambiente. Navegadores de desenvolvimento precisam confiar na CA do proxy fornecida pela plataforma; não use `ignoreHTTPSErrors` nem flags que desativam a validação de certificados.

O comando `npm run deploy` compila e publica na conta Cloudflare autenticada, usando as migrações `v1` (controle de consultas) e `v2` (comunidade) dos Durable Objects. Ele não foi executado: a implementação foi validada localmente. Os Durable Objects não são o banco D1 do produto. Persistência de usuários e deslocamentos deve ser construída numa próxima etapa com migrações D1, autenticação e autorização antes de expor dados pessoais.

## Privacidade e próximos incrementos

Favoritos e recentes ficam em `localStorage`. Buscas e coordenadas são enviadas ao Worker e aos provedores; há cache temporário. GPS só é iniciado por ação do usuário e permissão do navegador. O acompanhamento é interrompido ao ocultar a página e ao trocar o trajeto. A tela Gerenciar nos Salvos/Recentes exporta os lugares locais e os relatos ativos desta sessão. A exclusão remove também os relatos e as confirmações atribuídos ao navegador no feed compartilhado; falhas de exclusão no servidor são indicadas separadamente, sem afirmar sucesso total. Expiração é verificada nas leituras e por alarmes do Durable Object; não apaga logs ou backups operacionais de terceiros. Links compartilhados contêm coordenadas, sem chave ou identidade.

Próximos incrementos: integrar transporte público autorizado de São Paulo; escolher fonte de trânsito com licença compatível; implementar autenticação, moderação, D1 e painel de gestores; evoluir navegação assistida com testes em campo. A referência do Moovit poderá orientar a próxima etapa da mesma interface.
