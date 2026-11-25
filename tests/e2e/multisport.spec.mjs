import { test, expect } from "./fixtures.mjs";

const origin = process.env.E2E_PRODUCTION_BUILD === "1" ? "https://www.linhadejogo.com" : "http://127.0.0.1:3101";

test("homepage connects all sports and existing services", async ({ page }) => {
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  await page.goto("/pt-pt");
  await page.getByRole("button", { name: "Recusar analytics", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("O Mundo Desportivo num só lugar");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${origin}/pt-pt`);
  const robots = await page.request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain(`Sitemap: ${origin}/sitemap.xml`);
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const sitemapXml = await sitemap.text();
  for (const lang of ["pt-pt", "pt-br", "en-us"]) {
    expect(sitemapXml).toContain(`<loc>${origin}/${lang}/modalidades/tenis</loc>`);
  }
  const preferences = page.getByRole("contentinfo").getByRole("button", { name: "Preferências de cookies" });
  await expect(preferences).toHaveCSS("position", "static");
  await preferences.click();
  await page.getByRole("button", { name: "Recusar analytics", exact: true }).click();
  await page.getByRole("link", { name: "Explorar Modalidades" }).click();
  await expect(page).toHaveURL(/#modalidades$/);
  const nav = page.getByRole("navigation", { name: "Modalidades", exact: true });
  for (const [label, sport] of [["Futebol", "futebol"], ["MMA/UFC", "mma-ufc"], ["Basquetebol", "basquetebol"], ["Ténis", "tenis"], ["Outros", "outros"]]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", `/pt-pt/modalidades/${sport}`);
    const response = await page.request.get(`/pt-pt/modalidades/${sport}`);
    expect(response.status()).toBe(200);
  }
  await nav.getByRole("link", { name: "Ténis", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ténis", exact: true })).toBeVisible();
  await expect(page.getByText("Ainda não há resultados ou eventos disponíveis para esta modalidade.")).toBeVisible();
  await expect(nav.getByRole("link", { name: "Ténis", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator('link[rel="alternate"][hreflang="en-US"]')).toHaveAttribute("href", `${origin}/en-us/modalidades/tenis`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${origin}/pt-pt/modalidades/tenis`);
  await nav.getByRole("link", { name: "Início", exact: true }).click();
  await page.getByRole("button", { name: "Ativar tema claro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("link", { name: "Acesso à redação" })).toHaveAttribute("href", "/pt-pt/redacao");
  await expect(page.getByRole("link", { name: "Pesquisar" })).toHaveAttribute("href", "/pt-pt/pesquisa");
  for (const [name, path] of [["Classificações", "competicoes"], ["Estatísticas Avançadas", "avaliacao"], ["Notícias em Tempo Real", "noticias"], ["Análises Especializadas", "analise"]]) {
    await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", `/pt-pt/${path}`);
  }
  expect(failures).toEqual([]);
});

for (const [label, width, height] of [["desktop", 1440, 1000], ["tablet", 768, 1024], ["telemovel", 390, 844], ["telemovel-compacto", 320, 720]]) {
  test(`homepage fits ${label}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Viewport is set explicitly for this check");
    await page.setViewportSize({ width, height });
    await page.goto("/pt-pt");
    await page.getByRole("button", { name: "Recusar analytics", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Os resultados estão temporariamente indisponíveis.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ler notícia" })).toBeVisible();
    await expect.poll(() => page.locator(".sports-hero__image").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const columns = await page.locator(".sports-columns").evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    expect(columns).toBe(width > 780 ? 3 : width > 560 ? 2 : 1);
    if (process.env.LINHA_EVIDENCE_DIR) {
      await page.mouse.move(0, 0);
      await page.screenshot({ path: `${process.env.LINHA_EVIDENCE_DIR}/${label}.png`, fullPage: true });
    }
  });
}
