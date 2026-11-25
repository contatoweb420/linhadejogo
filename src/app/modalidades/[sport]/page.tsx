import { notFound } from "next/navigation";
import FootballOverview, { footballMetadata } from "@/components/football-overview";
import Link from "@/components/localized-link";
import { getLocale } from "@/lib/get-locale";
import { sports, sportForTags, sportText } from "@/lib/sports";
import { publicArticles } from "@/server/blog-agent/public";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ sport: string }> };

async function getSport(params: Props["params"]) {
  const { sport } = await params;
  return sports.find(item => item.id === sport) ?? notFound();
}

export async function generateMetadata({ params }: Props) {
  const [sport, locale] = await Promise.all([getSport(params), getLocale()]);
  if (sport.id === "futebol") return { ...await footballMetadata(), title: sportText(locale, sport.name) };
  return { title: sportText(locale, sport.name), description: sportText(locale, sport.description) };
}

export default async function SportPage({ params }: Props) {
  const sport = await getSport(params);
  if (sport.id === "futebol") return <FootballOverview />;
  const [locale, articles] = await Promise.all([getLocale(), publicArticles()]);
  const editorial = articles.filter(article => !article.example && sportForTags(article.tags)?.id === sport.id);
  return (
    <div className="sports-page">
      <section className="sports-panel">
        <span className="sports-symbol" aria-hidden="true">{sport.symbol}</span>
        <h1>{sportText(locale, sport.name)}</h1>
        <p>{sportText(locale, sport.description)}</p>
      </section>
      <section className="sports-panel">
        <h2>{sportText(locale, ["Resultados e eventos", "Resultados e eventos", "Results and events"])}</h2>
        <p className="sports-empty">{sportText(locale, ["Ainda não há resultados ou eventos disponíveis para esta modalidade.", "Ainda não há resultados ou eventos disponíveis para este esporte.", "Results and events are currently unavailable for this sport."])}</p>
      </section>
      <section className="sports-panel">
        <h2>{sportText(locale, ["Notícias e análises", "Notícias e análises", "News and analysis"])}</h2>
        {editorial.length ? <ul className="sports-list">{editorial.map(article => <li key={article.slug}>
          <Link href={`/blog/${article.slug}`}>{article.title}</Link><p>{article.summary}</p>
        </li>)}</ul> : <p className="sports-empty">{sportText(locale, ["Ainda não há artigos publicados para esta modalidade.", "Ainda não há artigos publicados para este esporte.", "No articles have been published for this sport yet."])}</p>}
        <Link className="sports-action" href="/noticias">{sportText(locale, ["Ver todas as notícias", "Ver todas as notícias", "Browse all news"])} <span aria-hidden="true">↗</span></Link>
      </section>
    </div>
  );
}
