import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Contract fixtures isolate UI behavior and avoid automated traffic to public map services.
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  await page.route('**/api/reports**', route => route.fulfill({ json: { reports: [], updatedAt: Date.now() } }));
  await page.route('**/api/config', route => route.fulfill({ json: { cycling: false, walking: false, transit: false, traffic: false } }));
  await page.route('**/api/routes?**', route => route.fulfill({ json: {
    provider: 'OSRM · OpenStreetMap', traffic: false,
    routes: [{ id: '0', name: 'Rua Tuiuti', distance: 4700, duration: 840, geometry: { type: 'LineString', coordinates: [[-46.57525, -23.54075], [-46.5701, -23.55], [-46.5556924, -23.5585218]] }, steps: [{ instruction: 'Siga à direita em Rua Tuiuti', distance: 150, location: [-46.57525, -23.54075] }, { instruction: 'Você chegou ao destino', distance: 0, location: [-46.5556924, -23.5585218] }] }],
  } }));
});

test('calculates a route, displays instructions, saves and removes a destination', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Encontrar caminhos' }).click();
  await expect(page.getByRole('button', { name: /RECOMENDADO Rua Tuiuti/ })).toBeVisible();
  await expect(page.getByText('Estimativa sem trânsito ao vivo')).toBeVisible();
  await page.getByRole('button', { name: 'Ver passo a passo' }).click();
  await expect(page.getByRole('dialog')).toContainText('Você chegou ao destino');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Salvar destino' }).click();
  await page.getByRole('button', { name: 'Salvos', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Parque CERET/ })).toBeVisible();
  await page.getByRole('button', { name: 'Remover Parque CERET' }).click();
  await expect(page.getByText('Guarde os lugares que importam')).toBeVisible();
  expect(errors).toEqual([]);
});

test('search only runs on explicit request and untrusted labels stay as text', async ({ page }) => {
  let searches = 0;
  await page.route('**/api/search?**', route => { searches++; return route.fulfill({ json: { places: [{ name: '<img src=x onerror=alert(1)>', label: 'Lugar de teste', lat: -23.55, lon: -46.57 }] } }); });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Destino' }).fill('Praça de teste');
  expect(searches).toBe(0);
  await page.getByRole('textbox', { name: 'Destino' }).press('Enter');
  await expect(page.getByRole('button', { name: /<img src=x/ })).toBeVisible();
  expect(searches).toBe(1);
  expect(await page.locator('#search-results img').count()).toBe(0);
  await page.getByRole('button', { name: /<img src=x/ }).click();
  await expect(page.getByRole('textbox', { name: 'Destino' })).toHaveValue('<img src=x onerror=alert(1)>');
});

test('displays integration status instead of invented transit or bicycle results', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Transporte', exact: true }).click();
  await expect(page.getByText('O transporte público vem a seguir')).toBeVisible();
  await page.getByRole('button', { name: 'Bicicleta', exact: true }).click();
  await expect(page.getByText('Mais caminhos sustentáveis')).toBeVisible();
  await expect(page.locator('.route-card')).toHaveCount(0);
});

test('shows actionable errors and recovers after retry', async ({ page }) => {
  let fail = true;
  let finishConfig!: () => void;
  const configReady = new Promise<void>(resolve => { finishConfig = resolve; });
  await page.route('**/api/config', async route => { await configReady; await route.fulfill({ json: { cycling: false, walking: false, transit: false, traffic: false } }); });
  await page.route('**/api/routes?**', route => route.fulfill(fail ? { status: 502, json: { error: 'Provedor temporariamente indisponível.' } } : { json: { routes: [], provider: 'OSRM', traffic: false } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Encontrar caminhos' }).click();
  await expect(page.getByText('Provedor temporariamente indisponível.')).toBeVisible();
  const configResponse = page.waitForResponse('**/api/config');
  finishConfig();
  await configResponse;
  await expect(page.getByText('Provedor temporariamente indisponível.')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText('Nenhum trajeto foi encontrado. Experimente outro destino.')).toBeVisible();
});

test('mobile layout fits the viewport and the map can be revealed', async ({ page }) => {
  // Real routing engines can snap endpoints away from the requested place.
  await page.route('**/api/routes?**', route => route.fulfill({ json: { provider: 'OSRM · OpenStreetMap', traffic: false, routes: [{ id: '0', name: 'Rua de acesso ao parque', duration: 600, distance: 4000, steps: [], geometry: { type: 'LineString', coordinates: [[-46.57525, -23.54075], [-46.57, -23.55]] } }] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Encontrar caminhos' }).click();
  await expect(page.locator('.route-card')).toHaveCount(1);
  await expect(async () => {
    const map = (await page.locator('#map').boundingBox())!;
    for (const marker of await page.locator('.place-marker').all()) {
      const box = (await marker.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(map.x);
      expect(box.y).toBeGreaterThanOrEqual(map.y);
      expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width);
      expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
    }
  }).toPass({ timeout: 7000 });
  await page.getByRole('button', { name: 'Recolher painel' }).click();
  await expect(page.getByRole('button', { name: 'Planejar trajeto', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Planejar trajeto', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Encontrar caminhos' })).toBeVisible();
});

test('combines arrival estimates and community incidents in the same route', async ({ page }) => {
  let confirmed = false;
  const report = { id: 'test-report', type: 'construction', lon: -46.5701, lat: -23.55, note: 'Obras na faixa da direita', createdAt: Date.now(), expiresAt: Date.now() + 5400000, confirmations: 0, mine: false, confirmed: false };
  await page.route('**/api/reports**', async route => {
    if (route.request().method() === 'POST') { confirmed = true; return route.fulfill({ json: { report: { ...report, confirmations: 1, confirmed: true } } }); }
    return route.fulfill({ json: { reports: [{ ...report, confirmations: confirmed ? 1 : 0, confirmed }], updatedAt: Date.now() } });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Obras · relato da comunidade' })).toBeVisible();
  await page.getByRole('button', { name: 'Encontrar caminhos' }).click();
  await expect(page.locator('.arrival-time')).toHaveText(/Chega às \d{2}:\d{2}/);
  await expect(page.locator('[data-route-incidents]')).toHaveText('1 relato próximo');
  await page.locator('#route-alerts').getByRole('button', { name: /Obras/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Obras na faixa da direita');
  await page.getByRole('button', { name: 'Também vi isso' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(confirmed).toBe(true);
  await page.getByRole('button', { name: 'Mostrar ocorrências da comunidade' }).click();
  await expect(page.locator('.incident-marker')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar ocorrências da comunidade' }).click();
  await expect(page.locator('.incident-marker')).toHaveCount(1);
});

test('publishes with consent, filters the feed and lets the author end the report', async ({ page }) => {
  let reports: Record<string, unknown>[] = [], posts = 0;
  await page.route('**/api/reports**', async route => {
    if (route.request().method() === 'POST') {
      const input = route.request().postDataJSON(); posts++;
      expect(input.consent).toBe(true);
      reports = [{ ...input, id: 'test-own-report', createdAt: Date.now(), expiresAt: Date.now() + 5400000, mine: true, confirmed: false, confirmations: 0 }];
      return route.fulfill({ status: 201, json: { report: reports[0] } });
    }
    if (route.request().method() === 'DELETE') { reports = []; return route.fulfill({ json: { deleted: true } }); }
    return route.fulfill({ json: { reports, updatedAt: Date.now() } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Relatar ocorrência', exact: true }).click();
  await page.getByRole('button', { name: 'Escolher no mapa' }).click();
  await expect(page.locator('#pick-point-prompt')).toBeVisible();
  await page.getByRole('button', { name: 'Relatar ocorrência', exact: true }).click();
  await expect(page.locator('#pick-point-prompt')).not.toBeVisible();
  await page.getByRole('radio', { name: 'Via bloqueada', exact: true }).check();
  await page.getByRole('button', { name: 'Usar centro do mapa' }).click();
  await page.getByLabel('Conte um pouco mais').fill('<img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Publicar relato' }).click();
  expect(posts).toBe(0);
  await page.getByRole('checkbox', { name: /Concordo em publicar/ }).check();
  await page.getByRole('button', { name: 'Publicar relato' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'Comunidade', exact: true }).click();
  await expect(page.locator('.community-card')).toHaveCount(1);
  await expect(page.locator('.community-card')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('.community-card img').count()).toBe(0);
  await page.getByRole('button', { name: 'Obras', exact: true }).click();
  await expect(page.getByText('Nenhum relato desse tipo')).toBeVisible();
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  await page.locator('.community-card').click();
  await page.getByRole('button', { name: 'Encerrar meu relato' }).click();
  await page.getByRole('button', { name: 'Sim, encerrar relato' }).click();
  await expect(page.locator('.community-card')).toHaveCount(0);
  await expect(page.locator('.incident-marker')).toHaveCount(0);
});
