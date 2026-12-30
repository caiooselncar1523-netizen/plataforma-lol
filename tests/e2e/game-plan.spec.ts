import { expect, test } from "@playwright/test";

test("seleciona os dois times e gera um plano determinístico", async ({ page }) => {
  await page.route("**/api/v1/catalog", async (route) => {
    const champions = [
      ["Ornn", "Ornn"],
      ["Rammus", "Rammus"],
      ["Zed", "Zed"],
      ["Caitlyn", "Caitlyn"],
      ["Lulu", "Lulu"],
      ["Aatrox", "Aatrox"],
      ["LeeSin", "Lee Sin"],
      ["Ahri", "Ahri"],
      ["Jinx", "Jinx"],
      ["Thresh", "Thresh"],
    ].map(([key, name], index) => ({
      id: index + 1,
      key,
      name,
      englishName: name,
      difficulty: 5,
    }));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          version: "16.24.1",
          champions,
          items: [],
          runeStyles: [],
          spells: [],
        },
      }),
    });
  });

  await page.route("**/api/v1/ai/game-plan", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          text: "**Leitura da composição**\nOs dois times estão organizados.\n**Rotas e confrontos**\nOs dados são pistas.\n**Focos possíveis**\nVale considerar apoiar a rota Meio.",
          source: "regras",
          facts: ["Patch 16.24.", "Zed venceu 58,0% em 100 partidas (+8,0 p.p.)."],
          composition: {
            ally: {
              size: 5,
              damageLean: "physical",
              hasFrontline: true,
              tagCounts: { Fighter: 2 },
              averageDifficulty: 5.2,
            },
            enemy: {
              size: 5,
              damageLean: "mixed",
              hasFrontline: true,
              tagCounts: { Tank: 1 },
              averageDifficulty: 5,
            },
          },
          lanes: [
            {
              role: "MID",
              allyName: "Zed",
              enemyName: "Ahri",
              status: "reliable",
              games: 100,
              winRate: 58,
              advantage: 8,
              message: "Zed costuma ir bem contra Ahri.",
            },
          ],
          options: [
            {
              title: "Vale considerar apoiar a rota Meio",
              reasons: ["Zed venceu 58,0% em 100 partidas (+8,0 p.p.)."],
            },
          ],
        },
        meta: { patch: "16.24" },
      }),
    });
  });

  await page.goto("/matchup/?aba=plano");
  await expect(page.getByRole("button", { name: "Plano de jogo", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Monte a leitura antes da partida" })).toBeVisible();

  const ally = [
    ["Seu Topo", "Ornn"],
    ["Seu Selva", "Rammus"],
    ["Seu Meio", "Zed"],
    ["Seu ADC", "Caitlyn"],
    ["Seu Suporte", "Lulu"],
  ];
  const enemy = [
    ["Inimigo Topo", "Aatrox"],
    ["Inimigo Selva", "Lee Sin"],
    ["Inimigo Meio", "Ahri"],
    ["Inimigo ADC", "Jinx"],
    ["Inimigo Suporte", "Thresh"],
  ];
  for (const [label, name] of [...ally, ...enemy]) {
    const picker = page.getByRole("combobox", { name: label });
    await picker.fill(name);
    await picker.press("Enter");
  }

  await expect(page.getByRole("button", { name: "Gerar plano de jogo" })).toBeEnabled();
  await page.getByRole("button", { name: "Gerar plano de jogo" }).click();

  await expect(page.getByRole("heading", { name: "Leitura da composição" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rotas e confrontos" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Focos possíveis" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Vale considerar apoiar a rota Meio", exact: true }),
  ).toBeVisible();
});
