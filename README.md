# Terra Mob

Mobilidade urbana sustentável. Projeto acadêmico A3 de **Jônatas Alencar D’Avila** e **Luana Caroline de França Lima**.

Esta primeira implementação parte da tela de trajetos enviada como referência: navegação lateral, formulário de origem/destino, seleção de transporte, comparação de rotas e mapa com trajetos selecionáveis. O Terra Mob tem identidade própria; não reproduz código, marcas ou serviços privados de Google Maps, Moovit ou Waze.

## O que funciona nesta versão

- Mapa interativo MapLibre com base OpenStreetMap e atribuição visível.
- Busca explícita de lugares/endereço com Nominatim, sem autocomplete; seleção entre resultados reais.
- Rotas reais de carro com OSRM: geometria, alternativas quando o provedor as oferece, distância, duração estimada e instruções em português. Os tempos **não incluem trânsito ao vivo**.
- Inversão de pontos, seleção de alternativas pelo cartão ou pela linha no mapa e link compartilhável com coordenadas.
- Favoritos e destinos recentes neste navegador, exportação JSON e exclusão com confirmação.
- GPS solicitado pelo usuário, acompanhamento de posição e leitura manual das instruções pelo navegador. Não há recálculo automático nem anúncios de manobras por proximidade. GPS/voz precisam de validação em dispositivo físico.
- Rotas próprias de caminhada e bicicleta via OpenRouteService **quando a chave do provedor estiver configurada**. Não usamos o perfil de carro para esses modos.
- Layout para desktop e celular, zoom, enquadramento e duas opções de contraste da base cartográfica.

**Ainda não implementados:** transporte público integrado, trânsito ao vivo, alertas colaborativos, pontuação, contas, armazenamento D1 e painel de gestores. O resumo inicial descreve a visão do produto; o repositório recebido continha apenas um README, sem DER, migrações ou testes anteriores. Não há dados fictícios de trânsito, horários ou alertas na aplicação.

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

Os testes de interface usam fixtures e bloqueiam tiles públicos para evitar tráfego automatizado. São distintos da validação manual da API com provedores reais. Os testes da API verificam coordenadas, contratos dos provedores, falhas, rate limit, perfis de transporte e ausência de falsas previsões. A compilação verifica TypeScript e gera os assets de produção.

## Provedores, cobertura e condições

| Recurso | Fonte | Condições e limitações |
| --- | --- | --- |
| Mapa | [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) | Dados ODbL; atribuição permanente. Tiles públicos têm uso condicionado, sem SLA. Sem download offline, scraping ou pré-carregamento. O navegador respeita o cache HTTP. Contrate ou hospede os tiles para escalar. |
| Endereços | [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) | Serviço público para uso moderado, máximo de 1 requisição/s para a aplicação inteira, identificação e atribuição obrigatórias, sem autocomplete ou extração sistemática. Não envie dados pessoais/confidenciais. O Worker usa cache de 24 h e um Durable Object global com intervalo mínimo de 1,1 s. |
| Carro | [OSRM demo](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) | Uso razoável e não comercial; no máximo 1 requisição/s, sem garantia de atualização ou disponibilidade. Cache de 60 s e limite global. Rede viária OSM com cobertura variável; sem trânsito ao vivo. |
| A pé e bicicleta | [OpenRouteService](https://openrouteservice.org/plans/) | Exige chave. A cobertura segue a rede OSM; limites, custos, atribuição adicional e elegibilidade dependem do plano. Confirmar os termos atuais antes de ativar/contratar; a página de planos não pôde ser consultada nesta rede. Integração implementada, ainda não validada com uma chave real. |
| Transporte público SP | [SPTrans Olho Vivo](https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/) | Não integrado. Exige acesso autorizado; veículos/linhas ao vivo não são um planejador completo. Planejamento exige dados da rede e horários (por exemplo GTFS autorizado), calendário e motor de itinerários multimodais. A documentação retornou HTTP 403 nesta rede; revisar condições antes de integrar. |
| Trânsito | A definir | OSRM/OSM não fornecem o trânsito ao vivo do Google Maps ou Waze. É necessário contratar/autorizar uma fonte própria e seguir suas condições, inclusive restrições de exibição e cache. |

As políticas de tiles e Nominatim e a página do OSRM demo foram consultadas durante a implementação. Serviços públicos não geram cobrança por chamada nesta configuração acadêmica, mas não constituem infraestrutura ilimitada ou contratada. Cloudflare Workers/Durable Objects têm limites e preços próprios; consulte [Cloudflare](https://developers.cloudflare.com/workers/platform/pricing/) antes de publicar. Não é possível garantir as mesmas informações ou previsões de aplicativos proprietários usando fontes diferentes.

Para trocar o provedor de geocodificação ou rotas sem alterar o código, configure `NOMINATIM_BASE_URL` ou `OSRM_BASE_URL` no servidor, com endpoint HTTPS compatível e sem barra final. Reavalie os termos, atribuição, autenticação e rate limits do novo provedor. Não são URLs aceitas de usuários da API. Mudar a configuração não invalida imediatamente o cache já existente.

## Chave opcional e publicação

Para caminhada/bicicleta, obtenha uma chave do OpenRouteService por uma conta autorizada. Na nuvem, configure `ORS_API_KEY` nas configurações seguras do ambiente; o script de desenvolvimento reaproveita a variável injetada. Fora da nuvem, o Wrangler aceita `.dev.vars` (ignorado pelo Git). Não envie chaves no chat, não as inclua no frontend nem as versione. Em produção, use `npx wrangler secret put ORS_API_KEY` com autenticação Cloudflare autorizada.

Endpoints HTTPS necessários: `tile.openstreetmap.org` (browser), `nominatim.openstreetmap.org`, `router.project-osrm.org` e, opcionalmente, `api.openrouteservice.org`. A troca de provedor exige liberar seu domínio no ambiente. Navegadores de desenvolvimento precisam confiar na CA do proxy fornecida pela plataforma; não use `ignoreHTTPSErrors` nem flags que desativam a validação de certificados.

O comando `npm run deploy` compila e publica na conta Cloudflare autenticada, criando o namespace SQLite do Durable Object de controle de consultas. Ele não foi executado: esta implementação foi validada localmente. O Durable Object não é o banco D1 do produto. Persistência de usuários e deslocamentos deve ser construída numa próxima etapa com migrações D1, autenticação e autorização antes de expor dados pessoais.

## Privacidade e próximos incrementos

Favoritos e recentes ficam em `localStorage`. Buscas e coordenadas são enviadas ao Worker e aos provedores; há cache temporário. GPS só é iniciado por ação do usuário e permissão do navegador. O acompanhamento é interrompido ao ocultar a página e ao trocar o trajeto. Exportação e exclusão nesta versão abrangem apenas os dados locais; não apagam logs operacionais de terceiros. Links compartilhados contêm coordenadas, sem chave ou identidade.

Próximos incrementos: integrar transporte público autorizado de São Paulo; escolher fonte de trânsito com licença compatível; implementar autenticação, D1 e os recursos colaborativos do resumo; evoluir navegação assistida com testes em campo. As referências de Moovit e Waze podem orientar essas próximas interfaces.
