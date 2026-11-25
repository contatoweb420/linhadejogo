import { expect, test } from "./fixtures.mjs";

test.describe("public routes with a permanently stalled PostgreSQL peer", () => {
  test.skip(process.env.E2E_STALLED_DB !== "1", "Requires the isolated TCP fixture");

  for (const [route, statusText] of [
    ["/pt-pt", "Os resultados estão temporariamente indisponíveis."],
    ["/en-us/competicoes", "Leagues are temporarily unavailable."],
  ]) {
    test(`completes the full response for ${route}`, async ({ request }, info) => {
      const origin = process.env.E2E_PRODUCTION_BUILD === "1" ? "https://www.linhadejogo.com" : "http://127.0.0.1:3101";
      const started = performance.now();
      const response = await request.get(route, { timeout: 9000 });
      const body = await response.text();
      const ms = Math.round(performance.now() - started);
      await info.attach("response-duration", { body: `${ms} ms`, contentType: "text/plain" });
      console.log(`${route} completed in ${ms} ms`);
      expect(response.status()).toBe(200);
      expect(body).toContain(statusText);
      expect(body).toContain(`href="${origin}${route}"`);
      expect(body).toMatch(/hreflang="pt-PT"/i);
      expect(body).not.toContain("CONNECTION_DESTROYED");
      expect(body).not.toContain("postgres://");
    });
  }
});
