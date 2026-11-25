import type { Locale } from "@/lib/i18n";

export type SportCopy = readonly [portugal: string, brazil: string, english: string];

export const multisportIntro = ["Resultados, notícias, estatísticas e análises de todas as modalidades.", "Resultados, notícias, estatísticas e análises de todos os esportes.", "Scores, news, statistics and analysis across sports."] as const;

export function sportText(locale: Locale, copy: SportCopy) {
  return copy[locale === "en-US" ? 2 : locale === "pt-BR" ? 1 : 0];
}

export const sports = [
  { id: "futebol", symbol: "⚽", name: ["Futebol", "Futebol", "Football"], description: ["Jogos, resultados e competições", "Partidas, resultados e competições", "Fixtures, results and competitions"], tags: ["futebol", "football", "soccer"] },
  { id: "mma-ufc", symbol: "🥊", name: ["MMA/UFC", "MMA/UFC", "MMA/UFC"], description: ["Combates e atualidade", "Lutas e notícias", "Fights and news"], tags: ["mma", "ufc", "mma/ufc"] },
  { id: "basquetebol", symbol: "🏀", name: ["Basquetebol", "Basquete", "Basketball"], description: ["Jogos e notícias dos pavilhões", "Jogos e notícias das quadras", "Games and news from the court"], tags: ["basquete", "basquetebol", "basketball", "nba", "wnba"] },
  { id: "tenis", symbol: "🎾", name: ["Ténis", "Tênis", "Tennis"], description: ["Torneios e atualidade dos circuitos", "Torneios e notícias dos circuitos", "Tournaments and tour news"], tags: ["ténis", "tênis", "tennis", "atp", "wta"] },
  { id: "outros", symbol: "🏅", name: ["Outras Modalidades", "Outras Modalidades", "Other Sports"], description: ["Descobre mais desportos", "Descubra mais esportes", "Discover more sports"], tags: ["ciclismo", "cycling", "rugby", "atletismo", "athletics", "natação", "swimming", "voleibol", "volleyball", "andebol", "handball", "motorsport", "fórmula 1", "formula 1", "f1"] },
] satisfies { id: string; symbol: string; name: SportCopy; description: SportCopy; tags: string[] }[];

export function sportPath(id: string) {
  return `/modalidades/${id}`;
}

export function sportForTags(tags: string[] = []) {
  return sports.find(sport => tags.some(tag => sport.tags.includes(tag.trim().toLowerCase())));
}
