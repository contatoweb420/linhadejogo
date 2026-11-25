import { Suspense } from "react";
import Image from "next/image";
import Link from "@/components/localized-link";
import { EditorialImage } from "@/components/editorial-image";
import { Cover } from "@/components/cover";
import { Icon } from "@/components/sport-icon";
import { getLocale } from "@/lib/get-locale";
import type { Locale } from "@/lib/i18n";
import { multisportIntro, sportForTags, sportPath, sports, sportText } from "@/lib/sports";
import { publicArticles } from "@/server/blog-agent/public";
import { readNews } from "@/server/news/store";
import { formatStatus, matchGroup } from "@/server/format/pt";
import { homeDateTime, homeResultDetails, homeText } from "@/lib/home-presentation";
import { boundedPublicRead } from "@/server/db/public-read";
import { listHomeMatches } from "@/server/queries";

export const dynamic = "force-dynamic";

const sections = [
  { href: "/competicoes", icon: "trophy", label: ["Classificações", "Classificações", "Standings"], description: ["Tabelas por competição", "Tabelas por competição", "Tables by competition"] },
  { href: "/avaliacao", icon: "bars", label: ["Estatísticas Avançadas", "Estatísticas Avançadas", "Advanced Statistics"], description: ["Dados e desempenho dos modelos", "Dados e desempenho dos modelos", "Data and model performance"] },
  { href: "/noticias", icon: "feed", label: ["Notícias em Tempo Real", "Notícias em Tempo Real", "Latest News"], description: ["Atualidade e fontes identificadas", "Últimas notícias e suas fontes", "Latest stories and their sources"] },
  { href: "/analise", icon: "chart", label: ["Análises Especializadas", "Análises Especializadas", "In-depth Analysis"], description: ["Forma, números e contexto", "Desempenho, números e contexto", "Form, numbers and context"] },
] as const;

export async function generateMetadata() {
  const locale = await getLocale();
  return { title: sportText(locale, ["Início", "Início", "Home"]), description: sportText(locale, multisportIntro) };
}

export default async function HomePage() {
  const locale = await getLocale();
  const liveTitle = sportText(locale, ["Em Direto", "Ao Vivo", "Live"]);
  return (
    <div className="sports-page sports-home" data-home-ready>
      <section className="sports-hero">
        <Image className="sports-hero__image" src="/marca/hero-multidesporto.webp" fill preload sizes="100vw" alt="" />
        <div className="sports-hero__copy">
          <p className="sports-slogan">Vive o Desporto. Sempre.</p>
          <h1>{sportText(locale, ["O Mundo Desportivo", "O Mundo Esportivo", "The World of Sports"])} <em>{sportText(locale, ["num só lugar", "em um só lugar", "in one place"])}</em></h1>
          <p>{sportText(locale, multisportIntro)}</p>
          <a className="sports-cta" href="#modalidades">{sportText(locale, ["Explorar Modalidades", "Explorar Modalidades", "Explore Sports"])} <span aria-hidden="true">→</span></a>
        </div>
      </section>
      <section id="modalidades" aria-labelledby="modalidades-title">
        <h2 id="modalidades-title">{sportText(locale, ["Modalidades", "Modalidades", "Sports"])}</h2>
        <ul className="sports-grid">
          {sports.map(sport => <li key={sport.id}><Link className="sports-card" href={sportPath(sport.id)}>
            <span className="sports-symbol" aria-hidden="true">{sport.symbol}</span>
            <span><strong>{sportText(locale, sport.name)}</strong><small>{sportText(locale, sport.description)}</small></span>
            <span className="sports-arrow" aria-hidden="true">↗</span>
          </Link></li>)}
        </ul>
      </section>
      <div className="sports-columns">
        <section className="sports-panel">
          <h2 className="sports-live-title">{liveTitle}</h2>
          <Suspense fallback={<Loading locale={locale} />}><LiveMatches locale={locale} /></Suspense>
          <Link className="sports-action" href="/jogos">{sportText(locale, ["Ver calendário", "Ver calendário", "View fixtures"])} <span aria-hidden="true">↗</span></Link>
        </section>
        <Suspense fallback={<div className="sports-panel"><Loading locale={locale} /></div>}><Editorial locale={locale} /></Suspense>
      </div>
      <ul className="sports-grid sports-grid--features">
        {sections.map(section => <li key={section.href}><Link className="sports-card" href={section.href}>
          <span className="sports-symbol"><Icon name={section.icon} /></span>
          <span><strong>{sportText(locale, section.label)}</strong><small>{sportText(locale, section.description)}</small></span>
          <span className="sports-arrow" aria-hidden="true">↗</span>
        </Link></li>)}
      </ul>
    </div>
  );
}

function Loading({ locale }: { locale: Locale }) {
  return <p className="sports-empty" role="status">{sportText(locale, ["A carregar…", "Carregando…", "Loading…"])}</p>;
}

const matchReads = (["live", "upcoming", "finished"] as const).map(group =>
  boundedPublicRead(db => listHomeMatches(group, new Date(), db)),
);

async function LiveMatches({ locale }: { locale: Locale }) {
  const matches = await Promise.allSettled(matchReads.map(read => read()));
  const rows = matches.flatMap(result => result.status === "fulfilled" ? result.value.slice(0, 2) : []);
  if (!rows.length) return <p className="sports-empty">{matches.some(result => result.status === "rejected")
    ? sportText(locale, ["Os resultados estão temporariamente indisponíveis.", "Os resultados estão temporariamente indisponíveis.", "Scores are temporarily unavailable."])
    : sportText(locale, ["Não há eventos disponíveis de momento.", "Não há eventos disponíveis no momento.", "No events are currently available."])}</p>;
  return <ul className="sports-list">
    {rows.map(match => <li key={match.externalId}>
      <Link href={`/jogos/${match.externalId}`}>
        <small className={matchGroup(match.status) === "live" ? "sports-live-status" : ""}>{match.competitionName} · {homeText(locale, formatStatus(match.status))}</small>
        <span className="sports-score"><strong>{match.homeName} – {match.awayName}</strong>{match.regularHome != null && match.regularAway != null && <b>{match.regularHome}–{match.regularAway}</b>}</span>
        <small>{[homeDateTime(match.utcDate, locale), ...homeResultDetails(match, locale)].join(" · ")}</small>
      </Link>
    </li>)}
  </ul>;
}

async function Editorial({ locale }: { locale: Locale }) {
  const [articles, feed] = await Promise.all([publicArticles(), readNews()]);
  const verified = articles.filter(article => !article.example && article.editorialType === "news" && article.verifiedAt);
  const lead = verified[0];
  return <>
    <section className="sports-panel sports-editorial">
      <h2>{sportText(locale, ["Destaque editorial", "Destaque editorial", "Editor's pick"])}</h2>
      {lead ? <article>
        {lead.coverImage && (lead.coverImage.provider === "local-ai" || lead.coverImage.licenseVerified)
          ? <EditorialImage image={lead.coverImage} />
          : <Cover scene={lead.cover} label={lead.title} />}
        <h3><Link href={`/blog/${lead.slug}`}>{lead.title}</Link></h3>
        <p>{lead.summary}</p>
        <Link className="sports-action" href={`/blog/${lead.slug}`}>{sportText(locale, ["Ler notícia", "Ler notícia", "Read story"])} <span aria-hidden="true">↗</span></Link>
      </article> : <p className="sports-empty">{sportText(locale, ["Sem destaques editoriais publicados.", "Sem destaques editoriais publicados.", "No editorial picks have been published."])}</p>}
    </section>
    <section className="sports-panel">
      <h2>{sportText(locale, ["Destaques", "Destaques", "Top stories"])}</h2>
      <ul className="sports-list">
        {verified.slice(1, 5).map(article => {
          const sport = sportForTags(article.tags);
          return <li key={article.slug}><Link href={`/blog/${article.slug}`}><small>{sport ? sportText(locale, sport.name) : article.author}</small><strong>{article.title}</strong></Link></li>;
        })}
        {feed.slice(0, Math.max(0, 5 - verified.slice(1, 5).length)).map(item => <li key={item.id}>
          <a href={item.url} rel="noreferrer"><small>{item.sourceName} · {sportText(locale, ["Por confirmar", "Não confirmado", "Unconfirmed"])}</small><strong>{item.title}</strong></a>
        </li>)}
      </ul>
      {verified.length < 2 && !feed.length && <p className="sports-empty">{sportText(locale, ["Sem outras notícias disponíveis.", "Sem outras notícias disponíveis.", "No other stories are available."])}</p>}
      <Link className="sports-action" href="/noticias">{sportText(locale, ["Ver mais notícias", "Ver mais notícias", "More news"])} <span aria-hidden="true">↗</span></Link>
    </section>
  </>;
}
