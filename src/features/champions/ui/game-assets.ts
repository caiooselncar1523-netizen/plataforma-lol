const base = "https://ddragon.leagueoflegends.com/cdn";

export const championIconUrl = (version: string, championKey: string) =>
  `${base}/${version}/img/champion/${encodeURIComponent(championKey)}.png`;

export const championLoadingArtUrl = (championKey: string) =>
  `${base}/img/champion/loading/${encodeURIComponent(championKey)}_0.jpg`;

export const championSplashUrl = (championKey: string) =>
  `${base}/img/champion/splash/${encodeURIComponent(championKey)}_0.jpg`;

export const itemIconUrl = (version: string, itemId: number) =>
  `${base}/${version}/img/item/${itemId}.png`;

export const spellIconUrl = (version: string, image: string) =>
  `${base}/${version}/img/spell/${encodeURIComponent(image)}`;

/** `icon` vem do Data Dragon, por exemplo "perk-images/Styles/Precision/Conqueror/Conqueror.png". */
export const runeIconUrl = (icon: string) =>
  `${base}/img/${icon.split("/").map(encodeURIComponent).join("/")}`;
