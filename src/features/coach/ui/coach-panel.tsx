"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type CoachResponse = {
  data: {
    text: string;
    source: "ia" | "regras";
    facts?: string[];
    alternatives?: Array<{
      itemNames: string[];
      games: number;
      winRate: number;
      reliability: "insufficient" | "low" | "reliable";
    }>;
    model?: string;
  };
};

type PanelState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; response: CoachResponse["data"] }
  | { status: "error"; message: string };

type CoachPanelProps = {
  title: string;
  description: string;
  endpoint: string;
  buttonLabel: string;
  body: Record<string, unknown>;
  /** Quando muda, a resposta anterior sai de cena (os números já não correspondem). */
  resetKey: string;
};

/** Renderiza o texto da IA com negrito simples (**título**) sem usar HTML cru. */
function renderText(text: string): ReactNode {
  return text.split(/\n{2,}|\n/).map((line, lineIndex) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
    return (
      <p key={lineIndex}>
        {parts.map((part, partIndex) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={partIndex}>{part.slice(2, -2)}</strong>
          ) : (
            <span key={partIndex}>{part}</span>
          ),
        )}
      </p>
    );
  });
}

export default function CoachPanel({
  title,
  description,
  endpoint,
  buttonLabel,
  body,
  resetKey,
}: CoachPanelProps) {
  const titleId = useId();
  const [state, setState] = useState<PanelState>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    controller.current?.abort();
    setState({ status: "idle" });
  }, [resetKey]);

  useEffect(() => () => controller.current?.abort(), []);

  const ask = async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ status: "loading" });
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: current.signal,
      });
      if (response.status === 429) {
        setState({
          status: "error",
          message: "Você fez muitos pedidos à IA em pouco tempo. Aguarde alguns minutos e tente de novo.",
        });
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as CoachResponse;
      setState({ status: "ready", response: payload.data });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setState({
        status: "error",
        message: "Não foi possível gerar a explicação agora. Os números acima continuam valendo.",
      });
    }
  };

  return (
    <section className="ins-card ins-coach" aria-labelledby={titleId}>
      <div className="ins-card-head">
        <h3 id={titleId}>{title}</h3>
        <button
          type="button"
          className="ins-button ins-button-primary"
          onClick={() => void ask()}
          disabled={state.status === "loading"}
        >
          {state.status === "loading" ? "Gerando…" : buttonLabel}
        </button>
      </div>
      <p className="ins-hint">{description}</p>

      <div aria-live="polite">
        {state.status === "error" ? (
          <div className="ins-notice ins-notice-error" role="alert">
            {state.message}
          </div>
        ) : null}

        {state.status === "ready" ? (
          <div className="ins-coach-result">
            {state.response.facts && state.response.facts.length > 0 ? (
              <details className="ins-details">
                <summary>Números usados na análise</summary>
                <ul className="ins-facts">
                  {state.response.facts.map((fact, position) => (
                    <li key={position}>{fact.replace(/^-\s*/, "")}</li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="ins-coach-text">{renderText(state.response.text)}</div>
            <p className="ins-footnote">
              {state.response.source === "ia"
                ? "Texto escrito pela IA a partir dos números calculados pelo site. São dicas para você decidir, não ordens."
                : "Resumo automático: a IA não está disponível agora, mas os números calculados continuam valendo."}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
