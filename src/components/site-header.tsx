"use client";

import Link from "@/components/localized-link";
import { useSyncExternalStore } from "react";
import { sportPath, sports, sportText } from "@/lib/sports";
import { BrandMark } from "@/components/brand-mark";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Icon, type IconName } from "@/components/sport-icon";
import { localePrefix, translate, type Locale } from "@/lib/i18n";

const links: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/jogos", label: "Jogos", icon: "calendar" },
  { href: "/competicoes", label: "Competições", icon: "trophy" },
  { href: "/analise", label: "Análises", icon: "chart" },
  { href: "/noticias", label: "Notícias", icon: "feed" },
  { href: "/blog", label: "Blog", icon: "news" },
];

const themeEvent = "linha-theme-change";

function subscribeTheme(update: () => void) {
  window.addEventListener(themeEvent, update);
  return () => window.removeEventListener(themeEvent, update);
}

function ThemeButton({ locale }: { locale: Locale }) {
  const light = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme === "light", () => false);
  const label = light ? sportText(locale, ["Ativar tema escuro", "Ativar tema escuro", "Enable dark theme"])
    : sportText(locale, ["Ativar tema claro", "Ativar tema claro", "Enable light theme"]);
  return <button type="button" className="sports-tool" aria-label={label} title={label} onClick={() => {
    const theme = light ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("quadrante.tema", theme); } catch {}
    window.dispatchEvent(new Event(themeEvent));
  }}><span aria-hidden="true">{light ? "☾" : "☀"}</span></button>;
}

export function SiteHeader({ locale, pathname }: { locale: Locale; pathname: string }) {
  const prefix = localePrefix(locale);
  const t = (text: string) => translate(locale, text);
  const sportsMode = pathname === "/" || pathname.startsWith("/modalidades/");
  if (sportsMode) return (
    <header className="sports-header chrome">
      <div className="sports-header__inner">
        <Link href={prefix} className="sports-brand" aria-label="Linha de Jogo"><BrandMark primary /></Link>
        <nav className="sports-nav" aria-label={sportText(locale, ["Modalidades", "Modalidades", "Sports"])}>
          <Link href={prefix} aria-current={pathname === "/" ? "page" : undefined}>{t("Início")}</Link>
          {sports.map(sport => <Link key={sport.id} href={sportPath(sport.id)} aria-current={pathname === sportPath(sport.id) ? "page" : undefined}>
            {sport.id === "outros" ? sportText(locale, ["Outros", "Outros", "Other"]) : sportText(locale, sport.name)}
          </Link>)}
        </nav>
        <div className="sports-tools">
          <Link href="/pesquisa" className="sports-tool" aria-label={t("Pesquisar")} title={t("Pesquisar")}><Icon name="search" /></Link>
          <ThemeButton locale={locale} />
          <Link href="/redacao" className="sports-tool" aria-label={sportText(locale, ["Acesso à redação", "Acesso à redação", "Newsroom access"])} title={sportText(locale, ["Acesso à redação", "Acesso à redação", "Newsroom access"])}><Icon name="teams" /></Link>
          <LocaleSwitcher locale={locale} />
        </div>
      </div>
    </header>
  );
  return (
    <header className="site-header chrome">
      <div className="site-header__inner">
        <Link href={prefix} className="brand-lockup site-header__brand" aria-label="Linha de Jogo">
          <BrandMark primary />
        </Link>
        <nav className="desktop-nav" aria-label={locale === "en-US" ? "Main navigation" : "Navegação principal"}>
          {links.map(link => {
            const active = link.href === "/" ? pathname === "/" : pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link key={link.href} href={`${prefix}${link.href === "/" ? "" : link.href}`} aria-current={active ? "page" : undefined}>
                <Icon name={link.icon} /><span>{t(link.label)}</span>
              </Link>
            );
          })}
        </nav>
        <div className="site-header__tools">
          <Link href={`${prefix}/pesquisa`} className="header-search" aria-label={t("Pesquisar")}><Icon name="teams" /></Link>
          <LocaleSwitcher locale={locale} />
        </div>
      </div>
    </header>
  );
}
