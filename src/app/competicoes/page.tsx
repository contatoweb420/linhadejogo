import { CompetitionLink } from "@/components/competition-link";
import { boundedPublicRead } from "@/server/db/public-read";
import { formatCountry } from "@/server/format/pt";
import { listCompetitions } from "@/server/queries";
import { translate } from "@/lib/i18n";
import { sportText } from "@/lib/sports";
import { getLocale } from "@/lib/get-locale";

export const dynamic = "force-dynamic";

export const metadata = { title: "Competições", description: "Explore competições de futebol, classificações e calendários disponíveis na Linha de Jogo." };

// Public visits consume saved data. Refresh is handled by the existing collection route.
const readCompetitions = boundedPublicRead(listCompetitions);

export default async function CompetitionsPage() {
  const locale = await getLocale();
  const t = (text: string) => translate(locale, text);
  const competitions = await readCompetitions().catch(() => null);

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl">{t("Competições")}</h1>
      <p className="text-sm text-muted">{t("Competições incluídas no plano gratuito e guardadas na base.")}</p>
      {competitions === null ? (
        <p className="border border-line bg-card p-5 text-sm" role="status">{sportText(locale, ["As competições estão temporariamente indisponíveis.", "As competições estão temporariamente indisponíveis.", "Leagues are temporarily unavailable."])}</p>
      ) : competitions.length === 0 ? (
        <p className="border border-line bg-card p-5 text-sm">{t("Não há competições guardadas.")}</p>
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {competitions.map((competition) => (
            <li key={competition.code} className="h-full">
              <CompetitionLink
                href={`/competicoes/${competition.code}`}
                name={competition.name}
                emblemUrl={competition.emblemUrl}
                detail={`${formatCountry(competition.country)} · ${competition.code}`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
