import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), sync: vi.fn(), locale: vi.fn() }));
vi.mock("@/server/queries", () => ({ listCompetitions: mocks.list }));
vi.mock("@/server/ingest/sync", () => ({ syncCompetitions: mocks.sync }));
vi.mock("@/lib/get-locale", () => ({ getLocale: mocks.locale }));
vi.mock("@/components/competition-link", () => ({ CompetitionLink: ({ name }: { name: string }) => <span>{name}</span> }));
vi.mock("@/server/db/public-read", async (importOriginal) => {
  const { singlePublicRead } = await importOriginal<typeof import("@/server/db/public-read")>();
  return { boundedPublicRead: (read: () => Promise<unknown>) =>
    singlePublicRead(() => ({ read, close: async () => {}, releaseTransport: async () => {} }), 40) };
});
import CompetitionsPage from "./page";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.locale.mockResolvedValue("pt-PT");
});

it.each(["slow", "unavailable"])("keeps saved leagues when external sync is %s", async mode => {
  mocks.sync.mockImplementation(() => mode === "slow" ? new Promise(() => {}) : Promise.reject(new Error("network")));
  mocks.list.mockResolvedValue([{ code: "TEST", name: "Liga guardada", country: "Portugal" }]);
  expect(renderToStaticMarkup(await CompetitionsPage())).toContain("Liga guardada");
  expect(mocks.sync).not.toHaveBeenCalled();
});

it("renders localized unavailability when the database never responds, then recovers", async () => {
  mocks.locale.mockResolvedValue("en-US");
  mocks.list.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue([]);
  expect(renderToStaticMarkup(await CompetitionsPage())).toContain("Leagues are temporarily unavailable.");
  expect(renderToStaticMarkup(await CompetitionsPage())).toContain("No leagues are saved.");
});

it("does not disclose database errors", async () => {
  mocks.list.mockRejectedValue(new Error("private database details"));
  const html = renderToStaticMarkup(await CompetitionsPage());
  expect(html).toContain("As competições estão temporariamente indisponíveis.");
  expect(html).not.toContain("private database details");
});
