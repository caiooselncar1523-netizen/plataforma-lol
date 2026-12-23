import { expect, test } from "@playwright/test";

test("expands core build options and opens the builder with the selected item", async ({
  page,
}) => {
  await page.route("**/api/v1/catalog", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          version: "16.23.1",
          champions: [
            {
              id: 1,
              key: "Annie",
              name: "Annie",
              englishName: "Annie",
              difficulty: 4,
            },
          ],
          items: [
            { id: 3031, name: "Gume do Infinito" },
            { id: 3036, name: "Lembranças do Lorde Dominik" },
            { id: 3033, name: "Lembrete Mortal" },
            { id: 3094, name: "Canhão Fumegante" },
            { id: 3006, name: "Grevas do Berserker" },
          ],
          runeStyles: [
            {
              id: 8100,
              key: "Precision",
              name: "Precisão",
              icon: "perk-images/Styles/Precision.png",
              slots: [
                [
                  {
                    id: 8112,
                    key: "Electrocute",
                    name: "Eletrocutar",
                    icon: "perk-images/Styles/Domination/Electrocute/Electrocute.png",
                    shortDescription: "",
                  },
                ],
                [
                  {
                    id: 8126,
                    key: "CheapShot",
                    name: "Gosto de Sangue",
                    icon: "perk-images/Styles/Domination/CheapShot/CheapShot.png",
                    shortDescription: "",
                  },
                ],
                [
                  {
                    id: 8138,
                    key: "EyeballCollection",
                    name: "Coleção de Globos Oculares",
                    icon: "perk-images/Styles/Domination/EyeballCollection/EyeballCollection.png",
                    shortDescription: "",
                  },
                ],
                [
                  {
                    id: 8135,
                    key: "TreasureHunter",
                    name: "Caça ao Tesouro",
                    icon: "perk-images/Styles/Domination/TreasureHunter/TreasureHunter.png",
                    shortDescription: "",
                  },
                ],
              ],
            },
            {
              id: 8300,
              key: "Inspiration",
              name: "Inspiração",
              icon: "perk-images/Styles/Inspiration.png",
              slots: [
                [
                  {
                    id: 8304,
                    key: "MagicalFootwear",
                    name: "Calçados Mágicos",
                    icon: "perk-images/Styles/Inspiration/MagicalFootwear/MagicalFootwear.png",
                    shortDescription: "",
                  },
                ],
                [
                  {
                    id: 8345,
                    key: "BiscuitDelivery",
                    name: "Entrega de Biscoitos",
                    icon: "perk-images/Styles/Inspiration/BiscuitDelivery/BiscuitDelivery.png",
                    shortDescription: "",
                  },
                ],
              ],
            },
          ],
          spells: [],
        },
      }),
    });
  });

  await page.route("**/api/v1/champions/Annie**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          champion: {
            id: 1,
            key: "Annie",
            name: "Annie",
            englishName: "Annie",
            difficulty: 4,
          },
          details: {
            lore: "Annie é uma criança...",
            blurb: "Perigosa, mas adoravelmente inocente.",
            tags: ["Mage", "Support"],
            partype: "Mana",
            attack: 2,
            defense: 3,
            magic: 10,
            difficulty: 4,
            passive: {
              name: "Piromania",
              description: "Depois de lançar habilidades...",
              image: "Annie_Passive.png",
              cooldown: [],
              cost: [],
              range: [],
            },
            spells: [
              {
                name: "Desintegrar",
                description: "Annie lança uma esfera de fogo.",
                image: "AnnieQ.png",
                cooldown: [4, 4, 4, 4, 4],
                cost: [60, 65, 70, 75, 80],
                range: [625, 625, 625, 625, 625],
              },
            ],
            allyTips: ["Use o atordoamento em áreas com inimigos próximos."],
            enemyTips: ["Fique fora do alcance da passiva carregada."],
            stats: {
              hp: 560,
              hpPerLevel: 102,
              mp: 418,
              mpPerLevel: 25,
              armor: 19,
              armorPerLevel: 4.2,
              spellBlock: 30,
              spellBlockPerLevel: 1.3,
              attackDamage: 50,
              attackDamagePerLevel: 2.63,
              attackRange: 625,
              moveSpeed: 335,
            },
          },
          role: "MID",
          availableRoles: [{ role: "MID", games: 50 }],
          stats: {
            tier: "A",
            score: 72.3,
            winRate: 51.2,
            winRateChange: 0.8,
            pickRate: 9.4,
            banRate: 8.2,
            kda: 3.1,
            games: 50,
            roleRate: 92,
          },
          builds: {
            sampleGames: 50,
            reliability: "reliable",
            items: [
              {
                itemId: 3031,
                games: 30,
                wins: 17,
                winRate: 56.67,
                usageRate: 60,
                reliability: "reliable",
              },
              {
                itemId: 3036,
                games: 25,
                wins: 14,
                winRate: 56,
                usageRate: 50,
                reliability: "reliable",
              },
              {
                itemId: 3094,
                games: 20,
                wins: 11,
                winRate: 55,
                usageRate: 40,
                reliability: "low",
              },
            ],
            boots: [
              {
                itemId: 3006,
                games: 35,
                wins: 20,
                winRate: 57.14,
                usageRate: 70,
                reliability: "reliable",
              },
            ],
            coresMostUsed: [
              {
                itemIds: [3031, 3036, 3033],
                games: 15,
                wins: 9,
                winRate: 60,
                usageRate: 30,
                reliability: "low",
              },
            ],
            coresBestPerforming: [],
            runes: [
              {
                keystoneId: 8112,
                primaryStyleId: 8100,
                secondaryStyleId: 8300,
                games: 40,
                wins: 22,
                winRate: 55,
                usageRate: 80,
                reliability: "reliable",
              },
            ],
            runePages: [
              {
                keystoneId: 8112,
                primaryStyleId: 8100,
                secondaryStyleId: 8300,
                primaryPerkIds: [8112, 8126, 8138, 8135],
                secondaryPerkIds: [8304, 8345],
                statPerkIds: [5008, 5008, 5011],
                games: 30,
                wins: 17,
                winRate: 56.67,
                usageRate: 60,
                reliability: "reliable",
              },
            ],
            spells: [],
          },
          matchups: null,
          thresholds: { builds: 20, matchups: 15 },
        },
        meta: {
          patch: "16.23",
          availablePatches: ["16.23"],
          elo: "all",
          generatedAt: null,
        },
      }),
    });
  });

  await page.goto("/campeoes/Annie?funcao=mid");
  await expect(page.locator(".ins-hero-art")).toBeVisible();
  await expect(page.locator(".ins-hero-art")).toHaveCSS(
    "background-image",
    /champion\/splash\/Annie_0\.jpg/,
  );
  await expect(page.getByRole("heading", { name: "Sobre o campeão" })).toBeVisible();
  await expect(page.getByText(/Desintegrar/, { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Jogando com Annie")).toBeVisible();
  await expect(page.getByText("72,3")).toBeVisible();
  await expect(page.getByText("Dificuldade").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Builds, runas e feitiços" })).toBeVisible();
  await page.getByRole("button", { name: "Ver opções para completar" }).click();

  const toggle = page.getByRole("button", { name: "Ocultar opções" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByText("não confirmam que foram usadas junto com este núcleo", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Adicionar Canhão Fumegante ao montador" }),
  ).toHaveAttribute(
    "href",
    "/builds/?campeao=Annie&funcao=mid&itens=3031-3036-3033-3094",
  );
  await expect(
    page.getByRole("link", { name: "Adicionar Grevas do Berserker ao montador" }),
  ).toBeVisible();

  await toggle.click();
  await expect(page.getByRole("button", { name: "Ver opções para completar" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  await page.getByRole("button", { name: "Ver página de runas" }).click();
  await expect(page.getByText("Fragmentos de atributos")).toBeVisible();
  await expect(page.getByText("Força adaptativa").first()).toBeVisible();
  await expect(page.getByText("Vida crescente")).toBeVisible();
});
