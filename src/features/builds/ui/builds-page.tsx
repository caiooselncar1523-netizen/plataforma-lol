"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  roleLabels,
  type ChampionRole,
} from "@/features/tier-list/domain/champion-entry";
import { SiteFooter, SiteHeader } from "@/features/shared/ui/site-chrome";
import { championIconUrl, itemIconUrl, runeIconUrl, spellIconUrl } from "@/features/champions/ui/game-assets";
import {
  ChampionPicker,
  GameIcon,
  PageIntro,
  StatusMessage,
  readSearchParams,
  normalizeText,
  roleOrder,
} from "@/features/champions/ui/insight-parts";
import { useCatalog, type CatalogIndex } from "@/features/champions/ui/use-catalog";
import { formatGold } from "@/features/champions/domain/format";
import CoachPanel from "@/features/coach/ui/coach-panel";
import {
  addItem,
  buildCompleteness,
  decodeSharedBuild,
  emptyBuild,
  encodeBuildForShare,
  maxItems,
  maxNameLength,
  maxNotesLength,
  maxSavedBuilds,
  moveItem,
  removeItemAt,
  selectPrimaryPerk,
  selectSecondaryPerk,
  setPrimaryStyle,
  setSecondaryStyle,
  setSpell,
  totalGold,
  validateForSave,
  type SavedBuild,
} from "../domain/build-model";
import {
  deleteBuild,
  duplicateBuild,
  exportBuildsJson,
  importBuildsJson,
  loadBuilds,
  saveBuilds,
  upsertBuild,
} from "../domain/build-storage";
import { applyPrefill, parseBuilderPrefill } from "../domain/builder-link";

type Message = { tone: "info" | "warning" | "error"; text: string };
type ItemFilter = "COMPLETE" | "BOOTS" | "OTHER" | "ALL";

const itemFilters: { value: ItemFilter; label: string }[] = [
  { value: "COMPLETE", label: "Itens completos" },
  { value: "BOOTS", label: "Botas" },
  { value: "OTHER", label: "Componentes e outros" },
  { value: "ALL", label: "Todos" },
];

const itemDisplayLimit = 60;

function comparable(build: SavedBuild): string {
  return JSON.stringify({ ...build, updatedAt: "" });
}

function ItemSlots({
  build,
  index,
  onChange,
}: {
  build: SavedBuild;
  index: CatalogIndex | null;
  onChange: (next: SavedBuild) => void;
}) {
  const slots = Array.from({ length: maxItems }, (_, position) => build.itemIds[position] ?? null);
  return (
    <ol className="ins-slots" aria-label="Itens da build, em ordem de prioridade de compra">
      {slots.map((itemId, position) => {
        const item = itemId !== null ? index?.itemsById.get(itemId) : undefined;
        return (
          <li key={position} className={itemId === null ? "ins-slot is-empty" : "ins-slot"}>
            <span className="ins-slot-order">{position + 1}</span>
            {itemId !== null && index ? (
              <GameIcon src={itemIconUrl(index.version, itemId)} size={48} title={item?.name} alt={item?.name ?? `Item ${itemId}`} />
            ) : (
              <span className="ins-icon ins-icon-empty" style={{ width: 48, height: 48 }} aria-hidden="true" />
            )}
            <span className="ins-slot-name">{itemId === null ? "Vazio" : (item?.name ?? `Item ${itemId}`)}</span>
            {itemId !== null ? (
              <span className="ins-slot-actions">
                <button
                  type="button"
                  aria-label={`Mover ${item?.name ?? "item"} para antes`}
                  disabled={position === 0}
                  onClick={() => onChange(moveItem(build, position, position - 1))}
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label={`Mover ${item?.name ?? "item"} para depois`}
                  disabled={position === build.itemIds.length - 1}
                  onClick={() => onChange(moveItem(build, position, position + 1))}
                >
                  →
                </button>
                <button
                  type="button"
                  aria-label={`Remover ${item?.name ?? "item"}`}
                  onClick={() => onChange(removeItemAt(build, position))}
                >
                  ×
                </button>
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function ItemCatalog({
  build,
  index,
  onChange,
}: {
  build: SavedBuild;
  index: CatalogIndex;
  onChange: (next: SavedBuild) => void;
}) {
  const [filter, setFilter] = useState<ItemFilter>("COMPLETE");
  const [search, setSearch] = useState("");

  const items = useMemo(() => {
    const needle = normalizeText(search);
    return index.catalog.items.filter((item) => {
      if (filter !== "ALL" && item.kind !== filter) return false;
      return needle ? normalizeText(item.name).includes(needle) : true;
    });
  }, [index, filter, search]);

  const full = build.itemIds.length >= maxItems;
  return (
    <div className="ins-block">
      <h3>Adicionar itens</h3>
      <div className="ins-toolbar ins-toolbar-tight">
        <div className="ins-tabs" role="group" aria-label="Tipo de item">
          {itemFilters.map((option) => (
            <button
              key={option.value}
              type="button"
              className={filter === option.value ? "ins-tab is-active" : "ins-tab"}
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="ins-search">
          <span className="ins-field-label">Buscar item</span>
          <input
            type="search"
            value={search}
            placeholder="Nome do item"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      {full ? <p className="ins-hint">A build já tem {maxItems} itens. Remova um para adicionar outro.</p> : null}
      {items.length === 0 ? (
        <p className="ins-muted-text">Nenhum item encontrado.</p>
      ) : (
        <ul className="ins-item-picker">
          {items.slice(0, itemDisplayLimit).map((item) => {
            const chosen = build.itemIds.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={chosen || full}
                  title={item.plainText || item.name}
                  aria-label={`${item.name}, ${formatGold(item.goldTotal)} de ouro${chosen ? ", já na build" : ""}`}
                  onClick={() => onChange(addItem(build, item.id))}
                >
                  <GameIcon src={itemIconUrl(index.version, item.id)} size={40} />
                  <span className="ins-item-name">{item.name}</span>
                  <span className="ins-item-meta">{formatGold(item.goldTotal)} ouro</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > itemDisplayLimit ? (
        <p className="ins-hint">Mostrando {itemDisplayLimit} de {items.length}. Use a busca para refinar.</p>
      ) : null}
    </div>
  );
}

function RunesEditor({
  build,
  index,
  onChange,
}: {
  build: SavedBuild;
  index: CatalogIndex;
  onChange: (next: SavedBuild) => void;
}) {
  const styles = index.catalog.runeStyles;
  const primary = build.runes.primaryStyleId !== null ? index.stylesById.get(build.runes.primaryStyleId) : undefined;
  const secondary = build.runes.secondaryStyleId !== null ? index.stylesById.get(build.runes.secondaryStyleId) : undefined;

  const perkButton = (
    rune: { id: number; name: string; icon: string; shortDescription: string },
    selected: boolean,
    onClick: () => void,
    size = 40,
  ) => (
    <button
      key={rune.id}
      type="button"
      className={selected ? "ins-perk is-selected" : "ins-perk"}
      aria-pressed={selected}
      aria-label={rune.name}
      title={`${rune.name}: ${rune.shortDescription}`}
      onClick={onClick}
    >
      <GameIcon src={runeIconUrl(rune.icon)} size={size} />
    </button>
  );

  return (
    <div className="ins-block">
      <h3>Runas</h3>
      <p className="ins-field-label">Árvore primária</p>
      <div className="ins-perk-row" role="group" aria-label="Árvore primária">
        {styles.map((style) => (
          <button
            key={style.id}
            type="button"
            className={build.runes.primaryStyleId === style.id ? "ins-perk is-selected" : "ins-perk"}
            aria-pressed={build.runes.primaryStyleId === style.id}
            aria-label={style.name}
            title={style.name}
            onClick={() => onChange(setPrimaryStyle(build, build.runes.primaryStyleId === style.id ? null : style.id))}
          >
            <GameIcon src={runeIconUrl(style.icon)} size={36} />
          </button>
        ))}
      </div>

      {primary ? (
        <div className="ins-rune-tree">
          {primary.slots.slice(0, 4).map((slot, row) => (
            <div key={row} className="ins-perk-row" role="group" aria-label={row === 0 ? "Pedra-chave" : `Runa primária ${row}`}>
              {slot.map((rune) =>
                perkButton(
                  rune,
                  row === 0 ? build.runes.keystoneId === rune.id : build.runes.primaryPerkIds[row - 1] === rune.id,
                  () => onChange(selectPrimaryPerk(build, primary, rune.id)),
                  row === 0 ? 48 : 38,
                ),
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="ins-muted-text">Escolha uma árvore para ver as runas.</p>
      )}

      <p className="ins-field-label">Árvore secundária</p>
      <div className="ins-perk-row" role="group" aria-label="Árvore secundária">
        {styles
          .filter((style) => style.id !== build.runes.primaryStyleId)
          .map((style) => (
            <button
              key={style.id}
              type="button"
              className={build.runes.secondaryStyleId === style.id ? "ins-perk is-selected" : "ins-perk"}
              aria-pressed={build.runes.secondaryStyleId === style.id}
              aria-label={style.name}
              title={style.name}
              onClick={() => onChange(setSecondaryStyle(build, build.runes.secondaryStyleId === style.id ? null : style.id))}
            >
              <GameIcon src={runeIconUrl(style.icon)} size={32} />
            </button>
          ))}
      </div>
      {secondary ? (
        <div className="ins-rune-tree">
          <p className="ins-hint">Escolha duas runas de linhas diferentes.</p>
          {secondary.slots.slice(1, 4).map((slot, offset) => (
            <div key={offset} className="ins-perk-row" role="group" aria-label={`Runa secundária, linha ${offset + 1}`}>
              {slot.map((rune) =>
                perkButton(rune, build.runes.secondaryPerkIds.includes(rune.id), () =>
                  onChange(selectSecondaryPerk(build, secondary, rune.id)),
                ),
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SpellsEditor({
  build,
  index,
  onChange,
}: {
  build: SavedBuild;
  index: CatalogIndex;
  onChange: (next: SavedBuild) => void;
}) {
  return (
    <div className="ins-block">
      <h3>Feitiços de invocador</h3>
      <div className="ins-control-grid">
        {([0, 1] as const).map((slot) => {
          const spellId = build.spellIds[slot] ?? null;
          const spell = spellId !== null ? index.spellsById.get(spellId) : undefined;
          return (
            <label key={slot} className="ins-select">
              <span className="ins-field-label">Feitiço {slot + 1}</span>
              <span className="ins-select-with-icon">
                {spell ? <GameIcon src={spellIconUrl(index.version, spell.image)} size={28} /> : null}
                <select
                  value={spellId ?? ""}
                  onChange={(event) =>
                    onChange(setSpell(build, slot, event.target.value ? Number(event.target.value) : null))
                  }
                >
                  <option value="">Nenhum</option>
                  {index.catalog.spells.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function SavedBuildCard({
  build,
  index,
  active,
  onOpen,
}: {
  build: SavedBuild;
  index: CatalogIndex | null;
  active: boolean;
  onOpen: () => void;
}) {
  const champion = index?.championsByKey.get(build.championKey.toLowerCase());
  return (
    <li>
      <button type="button" className={active ? "ins-saved-card is-active" : "ins-saved-card"} aria-pressed={active} onClick={onOpen}>
        {index ? <GameIcon src={championIconUrl(index.version, champion?.key ?? build.championKey)} size={44} /> : null}
        <span className="ins-saved-body">
          <strong>{build.name || "Sem nome"}</strong>
          <span className="ins-muted-text">
            {champion?.name ?? build.championKey}
            {build.role ? ` · ${roleLabels[build.role]}` : ""}
          </span>
          {index ? (
            <span className="ins-saved-items">
              {build.itemIds.map((itemId) => (
                <GameIcon key={itemId} src={itemIconUrl(index.version, itemId)} size={22} />
              ))}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export default function BuildsPage() {
  const catalog = useCatalog();
  const index = catalog.index;

  const [saved, setSaved] = useState<SavedBuild[]>([]);
  const [draft, setDraft] = useState<SavedBuild>(() => emptyBuild());
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const pendingPrefill = useRef<ReturnType<typeof parseBuilderPrefill>>(null);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSaved(loadBuilds());
    const params = readSearchParams();
    const shared = params.get("compartilhar");
    if (shared) {
      const build = decodeSharedBuild(shared);
      if (build) {
        setDraft(build);
        setMessage({
          tone: "info",
          text: "Você abriu uma build compartilhada. Ela só entra na sua lista quando você salvar.",
        });
      } else {
        setMessage({ tone: "warning", text: "O link da build compartilhada é inválido ou está incompleto." });
      }
    } else {
      pendingPrefill.current = parseBuilderPrefill(params);
    }
    setReady(true);
  }, []);

  // O pré-preenchimento (vindo da página do campeão) precisa do catálogo para validar as runas.
  useEffect(() => {
    const prefill = pendingPrefill.current;
    if (!ready || !index || !prefill) return;
    pendingPrefill.current = null;
    const champion = prefill.championKey ? index.championsByKey.get(prefill.championKey.toLowerCase()) : undefined;
    if (!champion) return;
    const itemIds = (prefill.itemIds ?? []).filter((id) => index.itemsById.has(id));
    const spellIds = (prefill.spellIds ?? []).filter((id) => index.spellsById.has(id));
    setDraft((current) =>
      applyPrefill(
        { ...current, name: current.name || `Build de ${champion.name}` },
        { ...prefill, championKey: champion.key, itemIds, spellIds },
        (keystoneId, styleId) =>
          index.stylesById.get(styleId)?.slots[0]?.some((rune) => rune.id === keystoneId) ?? false,
      ),
    );
    setMessage({ tone: "info", text: "Build preenchida a partir da página do campeão. Ajuste como quiser e salve." });
  }, [ready, index]);

  const savedVersion = saved.find((entry) => entry.id === draft.id);
  const dirty = !savedVersion || comparable(savedVersion) !== comparable(draft);
  const completeness = buildCompleteness(draft);
  const gold = totalGold(draft, (itemId) => index?.itemsById.get(itemId)?.goldTotal);
  const champion = draft.championKey ? index?.championsByKey.get(draft.championKey.toLowerCase()) : undefined;

  const update = (next: SavedBuild) => setDraft(next);

  const persist = (builds: SavedBuild[], success: string) => {
    const ok = saveBuilds(builds);
    setSaved(builds);
    setMessage(
      ok
        ? { tone: "info", text: success }
        : {
            tone: "warning",
            text: "Seu navegador não permitiu salvar (modo anônimo ou armazenamento cheio). Use “Exportar” para guardar suas builds em um arquivo.",
          },
    );
    return ok;
  };

  const onSave = () => {
    const problems = validateForSave(draft);
    if (problems.length > 0) {
      setMessage({ tone: "warning", text: problems.join(" ") });
      return;
    }
    const { builds, limitReached } = upsertBuild(saved, draft);
    if (limitReached) {
      setMessage({
        tone: "warning",
        text: `Você já tem ${maxSavedBuilds} builds salvas. Exclua alguma para salvar outra.`,
      });
      return;
    }
    persist(builds, "Build salva neste navegador.");
    setDraft(builds[0]!);
  };

  const onNew = () => {
    setDraft(emptyBuild());
    setShareUrl("");
    setMessage(null);
  };

  const onDuplicate = () => {
    const copy = duplicateBuild(draft);
    setDraft(copy);
    setShareUrl("");
    setMessage({ tone: "info", text: "Cópia criada. Salve para adicioná-la à sua lista." });
  };

  const onDelete = () => {
    if (!savedVersion) return;
    if (!window.confirm(`Excluir a build “${savedVersion.name}”? Isso não pode ser desfeito.`)) return;
    persist(deleteBuild(saved, draft.id), "Build excluída.");
    setDraft(emptyBuild());
  };

  const onShare = async () => {
    const url = `${window.location.origin}/builds/?compartilhar=${encodeBuildForShare(draft)}`;
    setShareUrl(url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage({ tone: "info", text: "Link copiado. Quem abrir verá uma cópia da build, sem alterar a sua." });
    } catch {
      setMessage({ tone: "info", text: "Copie o link abaixo para compartilhar a build." });
    }
  };

  const onExport = () => {
    const blob = new Blob([exportBuildsJson(saved)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ahriademia-builds.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) {
      setMessage({ tone: "warning", text: "O arquivo é grande demais para ser um arquivo de builds." });
      return;
    }
    const result = importBuildsJson(await file.text(), saved);
    if (result.imported === 0) {
      setMessage({ tone: "warning", text: "Não encontramos builds válidas nesse arquivo." });
      return;
    }
    persist(
      result.builds,
      `${result.imported} ${result.imported === 1 ? "build importada" : "builds importadas"}${result.skipped ? `, ${result.skipped} ignoradas` : ""}.`,
    );
  };

  const canReview = Boolean(draft.championKey) && (draft.itemIds.length > 0 || draft.runes.keystoneId !== null || draft.spellIds.length > 0);

  return (
    <main className="ins-page">
      <SiteHeader active="builds" />
      <div className="ins-shell">
        <PageIntro label="BUILDS · SALVAS NO NAVEGADOR" title="Monte e guarde suas builds">
          Monte itens, runas e feitiços para cada campeão e mantenha tudo salvo. Suas builds ficam neste
          navegador; para levar para outro aparelho, exporte um arquivo ou compartilhe o link.
        </PageIntro>

        {catalog.status === "error" ? (
          <StatusMessage tone="error">
            Não foi possível carregar itens e runas agora. Suas builds salvas continuam guardadas; atualize
            a página em instantes para editar.
          </StatusMessage>
        ) : null}
        {message ? <StatusMessage tone={message.tone}>{message.text}</StatusMessage> : null}

        <div className="ins-builder">
          <aside className="ins-card ins-saved" aria-labelledby="saved-title">
            <div className="ins-card-head">
              <h2 id="saved-title">
                Minhas builds <small>{saved.length}/{maxSavedBuilds}</small>
              </h2>
              <button type="button" className="ins-button ins-button-primary" onClick={onNew}>
                Nova build
              </button>
            </div>
            {saved.length === 0 ? (
              <p className="ins-muted-text">Nenhuma build salva ainda. Monte uma ao lado e clique em Salvar.</p>
            ) : (
              <ul className="ins-saved-list">
                {saved.map((build) => (
                  <SavedBuildCard
                    key={build.id}
                    build={build}
                    index={index}
                    active={build.id === draft.id}
                    onOpen={() => {
                      setDraft(build);
                      setShareUrl("");
                      setMessage(null);
                    }}
                  />
                ))}
              </ul>
            )}
            <div className="ins-saved-tools">
              <button type="button" className="ins-button" onClick={onExport} disabled={saved.length === 0}>
                Exportar
              </button>
              <button type="button" className="ins-button" onClick={() => importInput.current?.click()}>
                Importar
              </button>
              <input
                ref={importInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => void onImport(event)}
              />
            </div>
          </aside>

          <section className="ins-card ins-editor" aria-labelledby="editor-title">
            <div className="ins-card-head">
              <h2 id="editor-title">{savedVersion ? "Editar build" : "Nova build"}</h2>
              <span className={dirty ? "ins-badge ins-badge-low" : "ins-badge ins-badge-reliable"}>
                {dirty ? "Alterações não salvas" : "Salva"}
              </span>
            </div>

            <div className="ins-control-grid">
              <label className="ins-search">
                <span className="ins-field-label">Nome da build</span>
                <input
                  type="text"
                  value={draft.name}
                  maxLength={maxNameLength}
                  placeholder="Ex.: Ahri contra assassinos"
                  onChange={(event) => update({ ...draft, name: event.target.value })}
                />
              </label>
              <ChampionPicker
                label="Campeão"
                index={index}
                value={draft.championKey || null}
                onChange={(key) => update({ ...draft, championKey: key ?? "" })}
              />
              <label className="ins-select">
                <span className="ins-field-label">Função</span>
                <select
                  value={draft.role ?? ""}
                  onChange={(event) =>
                    update({ ...draft, role: event.target.value ? (event.target.value as ChampionRole) : null })
                  }
                >
                  <option value="">Qualquer</option>
                  {roleOrder.map((value) => (
                    <option key={value} value={value}>
                      {roleLabels[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="ins-block">
              <div className="ins-card-head">
                <h3>Itens</h3>
                <p className="ins-sample">
                  {draft.itemIds.length}/{maxItems} · {formatGold(gold)} de ouro
                </p>
              </div>
              <p className="ins-hint">Os itens ficam na ordem de prioridade de compra. Use as setas para reordenar.</p>
              <ItemSlots build={draft} index={index} onChange={update} />
            </div>

            {index ? (
              <>
                <ItemCatalog build={draft} index={index} onChange={update} />
                <RunesEditor build={draft} index={index} onChange={update} />
                <SpellsEditor build={draft} index={index} onChange={update} />
              </>
            ) : (
              <StatusMessage>Carregando itens, runas e feitiços…</StatusMessage>
            )}

            <label className="ins-block ins-notes">
              <span className="ins-field-label">
                Anotações ({draft.notes.length}/{maxNotesLength})
              </span>
              <textarea
                value={draft.notes}
                maxLength={maxNotesLength}
                rows={4}
                placeholder="Quando usar, ordem de habilidades, o que evitar…"
                onChange={(event) => update({ ...draft, notes: event.target.value })}
              />
            </label>

            <p className="ins-hint" aria-live="polite">
              {completeness.complete
                ? "Build completa: 6 itens, runas e dois feitiços."
                : `Faltam para completar: ${[
                    completeness.items < maxItems ? `${maxItems - completeness.items} item(ns)` : null,
                    !completeness.keystone ? "pedra-chave" : null,
                    completeness.primaryPerks < 3 ? "runas primárias" : null,
                    completeness.secondaryPerks < 2 ? "runas secundárias" : null,
                    completeness.spells < 2 ? "feitiços" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}. Você pode salvar mesmo assim.`}
            </p>

            <div className="ins-actions">
              <button type="button" className="ins-button ins-button-primary" onClick={onSave} disabled={!dirty && Boolean(savedVersion)}>
                Salvar build
              </button>
              <button type="button" className="ins-button" onClick={onDuplicate} disabled={!draft.championKey}>
                Duplicar
              </button>
              <button type="button" className="ins-button" onClick={() => void onShare()} disabled={!draft.championKey}>
                Copiar link
              </button>
              {draft.championKey ? (
                <a className="ins-button" href={`/campeoes/${draft.championKey}/${draft.role ? `?funcao=${draft.role.toLowerCase()}` : ""}`}>
                  Ver builds populares
                </a>
              ) : null}
              <button type="button" className="ins-button ins-button-danger" onClick={onDelete} disabled={!savedVersion}>
                Excluir
              </button>
            </div>
            {shareUrl ? (
              <label className="ins-block">
                <span className="ins-field-label">Link da build</span>
                <input className="ins-share-input" type="text" readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} />
              </label>
            ) : null}

            {canReview ? (
              <CoachPanel
                title="Avaliação da IA"
                description={`A IA compara a sua build${champion ? ` de ${champion.name}` : ""} com os padrões observados nas partidas e aponta o que combina com o seu plano e o que vale testar.`}
                endpoint="/api/v1/ai/build-review"
                buttonLabel="Avaliar esta build"
                body={{
                  champion: draft.championKey,
                  role: draft.role ? draft.role.toLowerCase() : null,
                  itemIds: draft.itemIds,
                  keystoneId: draft.runes.keystoneId,
                  primaryStyleId: draft.runes.primaryStyleId,
                  secondaryStyleId: draft.runes.secondaryStyleId,
                  spellIds: draft.spellIds,
                }}
                resetKey={comparable(draft)}
              />
            ) : null}
          </section>
        </div>
        <SiteFooter />
      </div>
    </main>
  );
}
