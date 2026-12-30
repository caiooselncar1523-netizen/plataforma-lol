"use client";

import Image from "next/image";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { ChampionRole } from "@/features/tier-list/domain/champion-entry";
import type { SampleReliability } from "../domain/reliability";
import type { CatalogIndex } from "./use-catalog";
import { championIconUrl } from "./game-assets";

export const roleSlugByRole: Record<ChampionRole, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MID: "mid",
  ADC: "adc",
  SUPPORT: "support",
};

export const roleBySlug: Record<string, ChampionRole> = {
  top: "TOP",
  jungle: "JUNGLE",
  mid: "MID",
  adc: "ADC",
  support: "SUPPORT",
};

export const roleOrder: ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

export const eloOptions = [
  ["all", "Todos os elos"],
  ["iron", "Ferro+"],
  ["bronze", "Bronze+"],
  ["silver", "Prata+"],
  ["gold", "Ouro+"],
  ["platinum", "Platina+"],
  ["emerald", "Esmeralda+"],
  ["diamond", "Diamante+"],
  ["master", "Mestre+"],
] as const;

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]/g, "");
}

export function RoleIcon({ role }: { role: ChampionRole }) {
  if (role === "TOP") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m3 18 6-10 3 5 3-7 6 12H3Z" />
        <path d="M7 18v-3m5 3v-4m5 4v-3" />
      </svg>
    );
  }
  if (role === "JUNGLE") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 4C10 4 5 8 5 14c0 3 2 5 5 5 6 0 9-6 9-15Z" />
        <path d="M4 21c3-5 7-8 12-11" />
      </svg>
    );
  }
  if (role === "MID") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m12 3 9 9-9 9-9-9 9-9Z" />
        <path d="m8 12 4-4 4 4-4 4-4-4Z" />
      </svg>
    );
  }
  if (role === "ADC") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20 18 6m-8 0h8v8" />
        <path d="m6 6 2 2M4 11l2 1m5-8 1 2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 20 6v6c0 5-3 8-8 10-5-2-8-5-8-10V6l8-3Z" />
      <path d="M12 8v8m-4-4h8" />
    </svg>
  );
}

export function roleStyle(role: ChampionRole): CSSProperties {
  return { "--role-color": `var(--role-${role.toLowerCase()})` } as CSSProperties;
}

const reliabilityText: Record<SampleReliability, string> = {
  insufficient: "Amostra insuficiente",
  low: "Amostra baixa",
  reliable: "Amostra confiável",
};

export function ReliabilityBadge({ reliability }: { reliability: SampleReliability }) {
  return (
    <span className={`ins-badge ins-badge-${reliability}`}>{reliabilityText[reliability]}</span>
  );
}

type GameIconProps = {
  src: string;
  alt?: string;
  size: number;
  title?: string;
  className?: string;
};

/** Ícone do Data Dragon; se a imagem falhar, o espaço continua ocupado sem quebrar o layout. */
export function GameIcon({ src, alt = "", size, title, className = "" }: GameIconProps) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`ins-icon ${className}`}
      style={{ width: size, height: size }}
      title={title}
    >
      {failed ? null : (
        <Image
          src={src}
          alt={alt}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

export function PageIntro({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="ins-intro">
      <p className="ins-label">{label}</p>
      <h1>{title}</h1>
      {children ? <p className="ins-lede">{children}</p> : null}
    </header>
  );
}

export function StatusMessage({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning" | "error";
  children: ReactNode;
}) {
  return (
    <div
      className={`ins-notice ins-notice-${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}

type ChampionPickerProps = {
  label: string;
  index: CatalogIndex | null;
  value: string | null;
  onChange: (championKey: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
};

/** Seletor com busca por nome em português ou inglês, sem diferenciar acentos. */
export function ChampionPicker({
  label,
  index,
  value,
  onChange,
  placeholder = "Buscar campeão",
  disabled = false,
}: ChampionPickerProps) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(0);

  const selected = value && index ? index.championsByKey.get(value.toLowerCase()) : undefined;

  const results = useMemo(() => {
    if (!index) return [];
    const needle = normalizeText(query);
    const all = index.catalog.champions;
    return needle
      ? all.filter((champion) =>
          normalizeText(`${champion.name} ${champion.englishName} ${champion.key}`).includes(
            needle,
          ),
        )
      : all;
  }, [index, query]);

  useEffect(() => {
    if (!editing) return;
    const activeOption = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    activeOption?.scrollIntoView({ block: "nearest" });
  }, [active, editing, results]);

  const choose = (championKey: string | null) => {
    onChange(championKey);
    setEditing(false);
    setQuery("");
    setActive(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setEditing(true);
      setActive((current) => Math.min(current + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      if (editing && results[active]) {
        event.preventDefault();
        choose(results[active]!.key);
      }
    } else if (event.key === "Escape") {
      setEditing(false);
      setQuery("");
    }
  };

  const inputValue = editing ? query : (selected?.name ?? "");
  const activeId = editing && results[active] ? `${baseId}-option-${results[active]!.key}` : undefined;

  return (
    <div
      className="ins-picker"
      ref={containerRef}
      onBlur={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
          setEditing(false);
          setQuery("");
        }
      }}
    >
      <label className="ins-field-label" htmlFor={`${baseId}-input`}>
        {label}
      </label>
      <div className="ins-picker-box">
        {selected && index && !editing ? (
          <GameIcon
            src={championIconUrl(index.version, selected.key)}
            size={26}
            className="ins-picker-icon"
          />
        ) : null}
        <input
          id={`${baseId}-input`}
          type="text"
          role="combobox"
          aria-expanded={editing}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          value={inputValue}
          placeholder={index ? placeholder : "Carregando campeões…"}
          disabled={disabled || !index}
          onFocus={() => setEditing(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setEditing(true);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        {selected ? (
          <button
            type="button"
            className="ins-picker-clear"
            aria-label={`Limpar ${label.toLowerCase()}`}
            onClick={() => choose(null)}
          >
            ×
          </button>
        ) : null}
      </div>
      {editing ? (
        <ul
          className="ins-picker-list"
          id={listId}
          role="listbox"
          aria-label={label}
          ref={listRef}
        >
          {results.length === 0 ? (
            <li className="ins-picker-empty">Nenhum campeão encontrado.</li>
          ) : (
            results.map((champion, position) => (
              <li
                key={champion.key}
                id={`${baseId}-option-${champion.key}`}
                role="option"
                aria-selected={position === active}
                className={position === active ? "ins-picker-option is-active" : "ins-picker-option"}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(champion.key)}
                onMouseEnter={() => setActive(position)}
              >
                {index ? (
                  <GameIcon src={championIconUrl(index.version, champion.key)} size={24} />
                ) : null}
                <span>{champion.name}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

/** Lê e atualiza a query string sem recarregar a página (filtros compartilháveis). */
export function readSearchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function replaceSearchParams(params: URLSearchParams): void {
  if (typeof window === "undefined") return;
  const query = params.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ""}`;
  window.history.replaceState(null, "", next);
}
