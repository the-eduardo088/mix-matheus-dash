/**
 * Download em lote das campanhas — só admin.
 *
 * `<SelecaoCampanhas>` guarda o estado (quem está marcado) e entrega os
 * botões para qualquer ponto da árvore; `<BotoesSelecao>` renderiza esses
 * botões no lugar desejado (barra única, fixa no rodapé). Os cards pegam o
 * estado por contexto, então a barra pode ficar longe da lista.
 */
import { createContext, useContext, useState } from "react";
import { CheckSquare, Download, Square } from "lucide-react";

type Estado = {
  ativo: boolean;
  marcadas: Set<string>;
  ids: string[];
  alternar: (id: string) => void;
  ligar: () => void;
  desligar: () => void;
  marcarTodas: () => void;
  baixar: () => void;
};

const Contexto = createContext<Estado | null>(null);

/**
 * Checkbox do card. Fora de uma seleção ativa, não renderiza nada — quem não
 * é admin nem chega a ver, porque a barra só existe para ele.
 */
export function CheckSelecao({ id }: { id: string }) {
  const sel = useContext(Contexto);
  if (!sel?.ativo) return null;

  const marcada = sel.marcadas.has(id);
  return (
    <button
      type="button"
      onClick={(e) => {
        // O card é um link: sem isto, marcar a caixa abriria a campanha.
        e.preventDefault();
        e.stopPropagation();
        sel.alternar(id);
      }}
      aria-pressed={marcada}
      aria-label={marcada ? "Desmarcar campanha" : "Marcar campanha"}
      className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-primary"
    >
      {marcada ? <CheckSquare className="h-5 w-5 text-primary" /> : <Square className="h-5 w-5" />}
    </button>
  );
}

export function SelecaoCampanhas({
  ids,
  children,
}: {
  /** IDs de todas as campanhas listadas. */
  ids: string[];
  children: React.ReactNode;
}) {
  const [ativo, setAtivo] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());

  function alternar(id: string) {
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function baixar() {
    const escolhidas = ids.filter((id) => marcadas.has(id));
    if (escolhidas.length === 0) return;
    // Navegação direta: o endpoint responde com o zip e o navegador baixa
    // sem carregar o arquivo na memória da página.
    const qs = escolhidas.map((id) => `campanha=${encodeURIComponent(id)}`).join("&");
    const a = document.createElement("a");
    a.href = `/campanhas/download?${qs}`;
    a.click();
  }

  const valor: Estado = {
    ativo,
    marcadas,
    ids,
    alternar,
    ligar: () => {
      setMarcadas(new Set());
      setAtivo(true);
    },
    desligar: () => {
      setMarcadas(new Set());
      setAtivo(false);
    },
    marcarTodas: () =>
      setMarcadas((atual) => (atual.size === ids.length ? new Set() : new Set(ids))),
    baixar,
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Botões de seleção/download. Deve ficar dentro de `<SelecaoCampanhas>`. */
export function BotoesSelecao() {
  const sel = useContext(Contexto);
  if (!sel) return null;

  const escolhidas = sel.ids.filter((id) => sel.marcadas.has(id)).length;

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={sel.ativo ? sel.desligar : sel.ligar}
        className="inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:bg-muted"
      >
        {sel.ativo ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        {sel.ativo ? "Concluir seleção" : "Selecionar campanhas"}
      </button>

      {sel.ativo && (
        <>
          <button
            type="button"
            onClick={sel.marcarTodas}
            className="rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold shadow-sm transition hover:bg-muted"
          >
            {sel.marcadas.size === sel.ids.length ? "Desmarcar todas" : "Marcar todas"}
          </button>
          <button
            type="button"
            onClick={sel.baixar}
            disabled={escolhidas === 0}
            title={escolhidas === 0 ? "Marque ao menos uma campanha" : "Baixar as campanhas em zip"}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {escolhidas > 0 ? `Baixar zip (${escolhidas})` : "Baixar zip"}
          </button>
        </>
      )}
    </div>
  );
}
