/**
 * Download em lote das campanhas — visível só para o admin.
 *
 * `<SelecaoCampanhas>` envolve o botão e a lista, para o contexto chegar aos
 * cards. O card continua sendo um `<Link>` (clicar abre a campanha) e o
 * clique no checkbox não navega junto.
 */
import { createContext, useContext, useState } from "react";
import { CheckSquare, Download, Square } from "lucide-react";

type Selecao = {
  ativo: boolean;
  marcadas: Set<string>;
  alternar: (id: string) => void;
};

const SelecaoContext = createContext<Selecao | null>(null);

/** Checkbox do card. Fora de uma seleção ativa, não renderiza nada. */
export function CheckSelecao({ id }: { id: string }) {
  const sel = useContext(SelecaoContext);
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
  /** IDs de todas as campanhas listadas, na ordem exibida. */
  ids: string[];
  /** `{ acoes, lista }` — a barra de botões e os cards. */
  children: (barra: React.ReactNode) => React.ReactNode;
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

  const escolhidas = ids.filter((id) => marcadas.has(id));

  function baixar() {
    if (escolhidas.length === 0) return;
    // Navegação direta: o endpoint responde com o zip e o navegador baixa
    // sem carregar o arquivo na memória da página.
    const qs = escolhidas.map((id) => `campanha=${encodeURIComponent(id)}`).join("&");
    const a = document.createElement("a");
    a.href = `/campanhas/download?${qs}`;
    a.click();
  }

  const barra = (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          setAtivo((v) => !v);
          setMarcadas(new Set());
        }}
        className="inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:bg-muted"
      >
        {ativo ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        {ativo ? "Concluir seleção" : "Selecionar campanhas"}
      </button>

      {ativo && (
        <>
          <button
            type="button"
            onClick={() =>
              setMarcadas((atual) => (atual.size === ids.length ? new Set() : new Set(ids)))
            }
            className="rounded-xl border bg-background px-3 py-2.5 text-xs font-semibold shadow-sm transition hover:bg-muted"
          >
            {marcadas.size === ids.length ? "Desmarcar todas" : "Marcar todas"}
          </button>
          <button
            type="button"
            onClick={baixar}
            disabled={escolhidas.length === 0}
            title={
              escolhidas.length === 0
                ? "Selecione ao menos uma campanha"
                : `Baixar ${escolhidas.length} campanha(s) em zip`
            }
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {escolhidas.length > 0 ? `Baixar zip (${escolhidas.length})` : "Baixar zip"}
          </button>
        </>
      )}
    </div>
  );

  return (
    <SelecaoContext.Provider value={{ ativo, marcadas, alternar }}>
      {children(barra)}
    </SelecaoContext.Provider>
  );
}
