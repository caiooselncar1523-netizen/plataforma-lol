import type { BuildInsightsDto } from "../../champions/application/champion-profile";
import { formatGames, formatPercent } from "../../champions/domain/format";
import type { SampleReliability } from "../../champions/domain/reliability";

export type BuildSelection = {
  itemIds: number[];
  keystoneId: number | null;
  primaryStyleId: number | null;
  secondaryStyleId: number | null;
  spellIds: number[];
};

export type NameLookup = {
  item(id: number): string;
  rune(id: number): string;
  style(id: number): string;
  spell(id: number): string;
};

export type ReviewFact = {
  topic: "sample" | "items" | "boots" | "core" | "runes" | "spells";
  tone: "match" | "different" | "info";
  text: string;
};

export type CoreAlternative = {
  itemNames: string[];
  games: number;
  winRate: number;
  reliability: SampleReliability;
};

export type BuildReview = {
  status: "no-data" | "insufficient" | "ready";
  sampleGames: number;
  reliability: SampleReliability;
  facts: ReviewFact[];
  alternatives: CoreAlternative[];
  /** Números (já formatados) que um texto gerado pode citar. */
  allowedNumbers: string[];
};

const joinNames = (names: string[]): string => {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
};

/**
 * Compara a build do jogador com os padrões observados. Tudo é calculado aqui,
 * sem LLM: o texto da IA só explica estes fatos (RN, seção 21.6). O tom evita
 * "certo/errado": uma escolha diferente do comum pode ser válida.
 */
export function reviewBuild(input: {
  build: BuildSelection;
  insights: BuildInsightsDto | null;
  names: NameLookup;
  minimumGames: number;
}): BuildReview {
  const { build, insights, names, minimumGames } = input;

  if (!insights || insights.sampleGames === 0) {
    return {
      status: "no-data",
      sampleGames: 0,
      reliability: "insufficient",
      facts: [
        {
          topic: "sample",
          tone: "info",
          text: "Ainda não há partidas coletadas com dados de build para este campeão e função, então não dá para comparar a sua build com os padrões.",
        },
      ],
      alternatives: [],
      allowedNumbers: [],
    };
  }

  const allowed = new Set<string>();
  const note = (text: string): string => {
    allowed.add(text);
    return text;
  };
  const games = (value: number) => note(formatGames(value));
  const percent = (value: number) => note(formatPercent(value));

  const sampleGames = games(insights.sampleGames);
  if (insights.reliability === "insufficient") {
    return {
      status: "insufficient",
      sampleGames: insights.sampleGames,
      reliability: insights.reliability,
      facts: [
        {
          topic: "sample",
          tone: "info",
          text: `Só ${sampleGames} partidas com dados de build (o mínimo é ${minimumGames}). Ainda não dá para tirar conclusões sobre a sua build.`,
        },
      ],
      alternatives: [],
      allowedNumbers: [...allowed],
    };
  }

  const facts: ReviewFact[] = [
    {
      topic: "sample",
      tone: "info",
      text:
        insights.reliability === "low"
          ? `A comparação usa ${sampleGames} partidas, uma amostra ainda baixa: trate como pista, não como regra.`
          : `A comparação usa ${sampleGames} partidas deste campeão e função.`,
    },
  ];

  // Itens: quais dos escolhidos aparecem entre os mais comprados.
  const bootIds = new Set(insights.boots.map((entry) => entry.itemId));
  const itemUsage = new Map(insights.items.map((entry) => [entry.itemId, entry]));
  const buildBoots = build.itemIds.filter((id) => bootIds.has(id));
  const buildItems = build.itemIds.filter((id) => !bootIds.has(id));

  const common = buildItems.filter((id) => itemUsage.has(id));
  const uncommon = buildItems.filter((id) => !itemUsage.has(id));
  if (buildItems.length > 0) {
    if (common.length > 0) {
      const detail = common
        .map((id) => {
          const usage = itemUsage.get(id)!;
          return `${names.item(id)} (${percent(usage.usageRate)} de uso, ${percent(usage.winRate)} de vitórias em ${games(usage.games)} partidas)`;
        })
        .join("; ");
      facts.push({
        topic: "items",
        tone: "match",
        text: `Estão entre os itens mais comprados: ${detail}.`,
      });
    }
    if (uncommon.length > 0) {
      facts.push({
        topic: "items",
        tone: "different",
        text: `Fora da lista dos mais comprados na amostra: ${joinNames(uncommon.map((id) => names.item(id)))}. Pode ser uma escolha pensada para o seu jogo; os dados não bastam para avaliar.`,
      });
    }
  }

  // Botas.
  if (insights.boots.length > 0) {
    if (buildBoots.length > 0) {
      const usage = insights.boots.find((entry) => entry.itemId === buildBoots[0])!;
      facts.push({
        topic: "boots",
        tone: "match",
        text: `${names.item(usage.itemId)} é uma das botas mais usadas (${percent(usage.usageRate)} de uso, ${percent(usage.winRate)} de vitórias em ${games(usage.games)} partidas).`,
      });
    } else {
      const top = insights.boots.slice(0, 2);
      facts.push({
        topic: "boots",
        tone: "info",
        text: `Botas mais usadas na amostra: ${joinNames(top.map((entry) => `${names.item(entry.itemId)} (${percent(entry.usageRate)} de uso)`))}.`,
      });
    }
  }

  // Núcleo: maior sobreposição com os núcleos mais usados ou de maior win rate.
  const cores = [...insights.coresMostUsed, ...insights.coresBestPerforming];
  const buildSet = new Set(build.itemIds);
  let bestCore: { itemIds: number[]; games: number; winRate: number; overlap: number } | null = null;
  for (const core of cores) {
    const overlap = core.itemIds.filter((id) => buildSet.has(id)).length;
    if (
      !bestCore ||
      overlap > bestCore.overlap ||
      (overlap === bestCore.overlap && core.games > bestCore.games)
    ) {
      bestCore = { itemIds: core.itemIds, games: core.games, winRate: core.winRate, overlap };
    }
  }
  if (bestCore && buildItems.length > 0) {
    if (bestCore.overlap >= 2) {
      facts.push({
        topic: "core",
        tone: "match",
        text: `Sua build compartilha ${bestCore.overlap} itens com o núcleo ${joinNames(bestCore.itemIds.map((id) => names.item(id)))}, usado em ${games(bestCore.games)} partidas (${percent(bestCore.winRate)} de vitórias).`,
      });
    } else {
      facts.push({
        topic: "core",
        tone: "different",
        text: "Sua build segue um caminho diferente dos núcleos mais usados. Isso não é um erro: compare com as alternativas abaixo e veja se faz sentido para o seu estilo.",
      });
    }
  }

  // Runas.
  if (build.keystoneId !== null && insights.runes.length > 0) {
    const sameKeystone = insights.runes.filter((page) => page.keystoneId === build.keystoneId);
    const exact = sameKeystone.find(
      (page) =>
        page.primaryStyleId === build.primaryStyleId &&
        page.secondaryStyleId === build.secondaryStyleId,
    );
    if (exact) {
      facts.push({
        topic: "runes",
        tone: "match",
        text: `${names.rune(exact.keystoneId)} com ${names.style(exact.primaryStyleId)} e ${names.style(exact.secondaryStyleId)} é uma combinação comum (${percent(exact.usageRate)} de uso, ${percent(exact.winRate)} de vitórias em ${games(exact.games)} partidas).`,
      });
    } else if (sameKeystone.length > 0) {
      const usage = sameKeystone[0]!;
      facts.push({
        topic: "runes",
        tone: "match",
        text: `${names.rune(build.keystoneId)} aparece entre as pedras-chave mais usadas (${percent(usage.usageRate)} de uso em ${games(usage.games)} partidas), com outra combinação de árvores.`,
      });
    } else {
      const top = insights.runes[0]!;
      facts.push({
        topic: "runes",
        tone: "different",
        text: `${names.rune(build.keystoneId)} não aparece entre as páginas de runas mais usadas. A mais comum é ${names.rune(top.keystoneId)} (${percent(top.usageRate)} de uso). Vale testar, mas sua escolha pode ter motivo.`,
      });
    }
  }

  // Feitiços (a ordem não importa).
  if (build.spellIds.length === 2 && insights.spells.length > 0) {
    const wanted = [...build.spellIds].sort((a, b) => a - b).join("-");
    const found = insights.spells.find(
      (pair) => [...pair.spellIds].sort((a, b) => a - b).join("-") === wanted,
    );
    if (found) {
      facts.push({
        topic: "spells",
        tone: "match",
        text: `${joinNames(found.spellIds.map((id) => names.spell(id)))} é uma dupla comum (${percent(found.usageRate)} de uso, ${percent(found.winRate)} de vitórias em ${games(found.games)} partidas).`,
      });
    } else {
      const top = insights.spells[0]!;
      facts.push({
        topic: "spells",
        tone: "different",
        text: `A dupla de feitiços escolhida não está entre as mais usadas. A mais comum é ${joinNames(top.spellIds.map((id) => names.spell(id)))} (${percent(top.usageRate)} de uso).`,
      });
    }
  }

  const alternatives: CoreAlternative[] = insights.coresMostUsed
    .filter((core) => core.reliability !== "insufficient")
    .slice(0, 3)
    .map((core) => {
      // Registra os números que o texto da IA pode citar sobre cada alternativa.
      games(core.games);
      percent(core.winRate);
      return {
        itemNames: core.itemIds.map((id) => names.item(id)),
        games: core.games,
        winRate: core.winRate,
        reliability: core.reliability,
      };
    });

  return {
    status: "ready",
    sampleGames: insights.sampleGames,
    reliability: insights.reliability,
    facts,
    alternatives,
    allowedNumbers: [...allowed],
  };
}
