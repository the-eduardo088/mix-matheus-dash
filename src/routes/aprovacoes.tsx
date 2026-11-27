import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Inbox, Send } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { StatCard } from "@/components/dashboard/StatCard";
import { CampanhaCard } from "@/components/campaigns/CampanhaCard";
import { SelecaoCampanhas, BotoesSelecao } from "@/components/campaigns/BarraSelecao";
import { Checkbox } from "@/components/ui/checkbox";
import { exigirPapel } from "@/lib/guards";
import { formatNumber } from "@/lib/mix-data";
import type { Sessao } from "@/lib/auth";
import {
  enviarWhatsAppGrupoEmLote,
  formatarDataHora,
  listarCampanhas,
  type StatusCampanha,
} from "@/lib/campanhas";

export const Route = createFileRoute("/aprovacoes")({
  head: () => ({
    meta: [{ title: "Aprovações · Mix Mateus" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  // Área do administrador. Quem não é admin é devolvido para a home antes de
  // a página montar — a checagem roda no servidor, não só na tela.
  beforeLoad: ({ context, location }) => ({
    sessao: exigirPapel(context.sessao, location.href, "admin"),
  }),
  // Carrega no SERVIDOR, não só depois da hidratação. Assim a lista já vem no
  // HTML: a página abre preenchida e, se a consulta falhar, o erro aparece em
  // vez de uma tela vazia que parece "nenhuma campanha".
  loader: ({ context }) =>
    context.queryClient.ensureQueryData({
      queryKey: ["campanhas"],
      queryFn: () => listarCampanhas(),
    }),
  component: AprovacoesPage,
});

function AprovacoesPage() {
  const { sessao } = Route.useRouteContext();
  return (
    <AppShell sessao={sessao}>
      <Aprovacoes sessao={sessao} />
    </AppShell>
  );
}

const FILTROS: { id: StatusCampanha | "todas"; rotulo: string }[] = [
  { id: "aguardando_aprovacao", rotulo: "Aguardando" },
  { id: "aprovada", rotulo: "Aprovadas" },
  { id: "recusada", rotulo: "Recusadas" },
  { id: "cancelada", rotulo: "Canceladas" },
  { id: "todas", rotulo: "Todas" },
];

function dataLocalParaInput(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function Aprovacoes({ sessao }: { sessao: Sessao }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<StatusCampanha | "todas">("aguardando_aprovacao");
  const [dataFiltro, setDataFiltro] = useState("");
  // Quando ligada, a data de cima passa a filtrar pela data em que o anexo
  // foi enviado, e não pela data agendada da campanha.
  const [porDataDoAnexo, setPorDataDoAnexo] = useState(false);
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [enviandoLote, setEnviandoLote] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [mensagemEnvio, setMensagemEnvio] = useState<string | null>(null);

  const {
    data: campanhas,
    isPending,
    isError,
    refetch,
  } = useQuery({ queryKey: ["campanhas"], queryFn: () => listarCampanhas() });

  const lista = useMemo(() => campanhas ?? [], [campanhas]);
  const pendentes = lista.filter((c) => c.status === "aguardando_aprovacao");
  const aprovadas = lista.filter((c) => c.status === "aprovada");
  const semRelatorio = aprovadas.filter((c) => !c.relatorio);
  const campanhasMap = useMemo(() => new Map(lista.map((c) => [c.id, c])), [lista]);
  const campanhasSelecionadas = selecionadas
    .map((id) => campanhasMap.get(id))
    .filter((c): c is (typeof lista)[number] => !!c);

  const visiveis = lista.filter((c) => {
    const passouStatus = filtro === "todas" ? true : c.status === filtro;
    if (!dataFiltro) return passouStatus;

    if (porDataDoAnexo) {
      // Anexo trocado depois de outra data simplesmente não cai neste dia:
      // o `criadoEm` é do arquivo atual, não do original.
      const diaDoAnexo = c.midia?.criadoEm;
      return passouStatus && !!diaDoAnexo && dataLocalParaInput(diaDoAnexo) === dataFiltro;
    }

    return passouStatus && dataLocalParaInput(c.agendadaPara) === dataFiltro;
  });

  useEffect(() => {
    setSelecionadas((atual) => atual.filter((id) => campanhasMap.has(id)));
  }, [campanhasMap]);

  function recarregar() {
    void refetch();
    void router.invalidate();
  }

  function contar(id: StatusCampanha | "todas") {
    return id === "todas" ? lista.length : lista.filter((c) => c.status === id).length;
  }

  function alternarSelecao(campanhaId: string, marcada: boolean) {
    setMensagemEnvio(null);
    setErroEnvio(null);
    setSelecionadas((atual) => {
      if (marcada) {
        return atual.includes(campanhaId) ? atual : [...atual, campanhaId];
      }
      return atual.filter((id) => id !== campanhaId);
    });
  }

  async function enviarSelecionadas() {
    if (campanhasSelecionadas.length === 0) {
      setErroEnvio("Selecione ao menos uma campanha.");
      return;
    }

    setEnviandoLote(true);
    setErroEnvio(null);
    setMensagemEnvio(null);
    try {
      const resultado = await enviarWhatsAppGrupoEmLote({
        data: {
          campanhaIds: campanhasSelecionadas.map((c) => c.id),
          tipo: "nova",
        },
      });
      setMensagemEnvio(
        `${resultado.total} campanha(s) enviada(s) para o grupo na ordem selecionada.`,
      );
      setSelecionadas([]);
    } catch (e) {
      setErroEnvio(e instanceof Error ? e.message : "Não foi possível enviar as campanhas.");
    } finally {
      setEnviandoLote(false);
    }
  }

  function selecionarVisiveis() {
    setMensagemEnvio(null);
    setErroEnvio(null);
    setSelecionadas((atual) => {
      const proximas = [...atual];
      for (const campanha of visiveis) {
        if (!proximas.includes(campanha.id)) proximas.push(campanha.id);
      }
      return proximas;
    });
  }

  function limparSelecao() {
    setMensagemEnvio(null);
    setErroEnvio(null);
    setSelecionadas([]);
  }

  const todasVisiveisSelecionadas =
    visiveis.length > 0 && visiveis.every((campanha) => selecionadas.includes(campanha.id));

  return (
    <SelecaoCampanhas ids={visiveis.map((c) => c.id)}>
      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <p className="font-subtitle text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Administração
        </p>
        <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Campanhas enviadas
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Tudo que o Mix Mateus enviou. Aprove ou recuse, e anexe o relatório depois do disparo.
        </p>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-subtitle text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              WhatsApp
            </p>
            <h3 className="mt-2 font-display text-xl font-bold tracking-tight">
              Selecionar campanhas para envio
            </h3>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Você pode marcar campanhas de qualquer status. O envio para o grupo respeita
              exatamente a ordem em que elas foram selecionadas.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={selecionarVisiveis}
              disabled={visiveis.length === 0 || todasVisiveisSelecionadas}
              className="rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Selecionar visíveis
            </button>
            <button
              onClick={limparSelecao}
              disabled={selecionadas.length === 0}
              className="rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Limpar seleção
            </button>
            <button
              onClick={() => void enviarSelecionadas()}
              disabled={enviandoLote || campanhasSelecionadas.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {enviandoLote
                ? `Enviando ${campanhasSelecionadas.length}...`
                : campanhasSelecionadas.length > 0
                  ? `Enviar ${campanhasSelecionadas.length} selecionada(s)`
                  : "Selecione campanhas"}
            </button>
          </div>
        </div>

        {erroEnvio && (
          <p className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
            {erroEnvio}
          </p>
        )}
        {mensagemEnvio && (
          <p className="mt-4 rounded-xl border border-[color:var(--success)]/30 bg-[color:var(--success)]/10 px-4 py-3 text-sm font-medium text-[color:var(--success)]">
            {mensagemEnvio}
          </p>
        )}

        {campanhasSelecionadas.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">
            Nenhuma campanha selecionada ainda.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {campanhasSelecionadas.map((campanha, ordem) => {
              return (
                <div
                  key={campanha.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-primary bg-primary/5 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {campanha.nome}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {FILTROS.find((item) => item.id === campanha.status)?.rotulo ??
                        campanha.status}
                      {" · "}
                      {campanha.cidade ? `${campanha.cidade} · ` : ""}
                      {campanha.scopeRotulo} · {formatarDataHora(campanha.agendadaPara)}
                    </p>
                  </div>

                  <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-2 text-xs font-semibold text-primary-foreground">
                    {ordem + 1}
                  </span>

                  <Link
                    to="/campanha/$id"
                    params={{ id: campanha.id }}
                    className="text-xs font-semibold text-primary transition hover:underline"
                  >
                    Abrir
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Download das campanhas listadas (zip) — seleção independente do
          envio ao WhatsApp logo acima. */}
      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-subtitle text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              Download
            </p>
            <h3 className="mt-2 font-display text-xl font-bold tracking-tight">Baixar campanhas</h3>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Marque uma ou várias na lista abaixo: cada campanha vira uma pasta com o anexo e o
              copy.docx.
            </p>
          </div>
          <BotoesSelecao />
        </div>
      </section>

      {/* O que exige ação sua, em números */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard
          label="Aguardando aprovação"
          value={formatNumber(pendentes.length)}
          hint={
            pendentes.length > 0 ? <span>Precisam da sua revisão</span> : <span>Nada pendente</span>
          }
          icon={<ClipboardList className="h-5 w-5" />}
          accent={pendentes.length > 0 ? "amber" : "muted"}
        />
        <StatCard
          label="Aprovadas"
          value={formatNumber(aprovadas.length)}
          hint={<span>Liberadas para disparo</span>}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="success"
        />
        <StatCard
          label="Sem relatório"
          value={formatNumber(semRelatorio.length)}
          hint={<span>Aprovadas aguardando os números</span>}
          icon={<Inbox className="h-5 w-5" />}
          accent={semRelatorio.length > 0 ? "violet" : "muted"}
        />
      </section>

      <section>
        <ChartCard
          title="Campanhas"
          subtitle={`${visiveis.length} em "${FILTROS.find((f) => f.id === filtro)?.rotulo}"${
            dataFiltro
              ? ` · ${porDataDoAnexo ? "anexo enviado em" : "agendadas para"} ${dataFiltro.split("-").reverse().join("/")}`
              : ""
          }`}
          icon={<ClipboardList className="h-4 w-4" />}
        >
          <div className="no-print mb-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {FILTROS.map((f) => {
                const n = contar(f.id);
                const ativo = filtro === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => setFiltro(f.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      ativo
                        ? "bg-primary text-primary-foreground"
                        : "border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {f.rotulo}
                    <span className={`font-num ${ativo ? "opacity-80" : "opacity-60"}`}>{n}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="font-subtitle mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {porDataDoAnexo ? "Data do anexo" : "Filtrar por data"}
                </span>
                <input
                  type="date"
                  value={dataFiltro}
                  onChange={(e) => setDataFiltro(e.target.value)}
                  className="rounded-lg border bg-background px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                />
              </label>

              <label
                className={`inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  dataFiltro
                    ? "bg-background hover:bg-muted"
                    : "cursor-not-allowed bg-muted/40 text-muted-foreground"
                }`}
                title="Filtra pelo dia em que a imagem/anexo foi enviado, em vez do dia agendado"
              >
                <input
                  type="checkbox"
                  checked={porDataDoAnexo}
                  disabled={!dataFiltro}
                  onChange={(e) => setPorDataDoAnexo(e.target.checked)}
                  className="h-4 w-4 accent-[color:var(--primary)]"
                />
                Pela data da imagem
              </label>

              <button
                onClick={() => setDataFiltro("")}
                disabled={!dataFiltro}
                className="rounded-lg border bg-background px-3 py-2 text-sm font-semibold transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                Limpar data
              </button>
            </div>
          </div>

          {isPending ? (
            <div className="space-y-4">
              {[0, 1].map((i) => (
                <div key={i} className="h-40 animate-pulse rounded-2xl border bg-muted/30" />
              ))}
            </div>
          ) : isError ? (
            <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
              Não foi possível carregar as campanhas. Recarregue a página.
            </p>
          ) : visiveis.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
                <Inbox className="h-7 w-7" />
              </div>
              <h3 className="mt-5 font-display text-lg font-semibold tracking-tight">
                {lista.length === 0
                  ? "Nenhuma campanha ainda"
                  : `Nenhuma campanha em "${FILTROS.find((f) => f.id === filtro)?.rotulo}"`}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                {lista.length === 0 ? (
                  <>
                    Assim que alguém do Mix Mateus enviar uma campanha, ela aparece aqui para
                    aprovação. Você também pode criar uma para testar o fluxo.
                  </>
                ) : (
                  <>Ajuste o status ou a data para encontrar a campanha desejada.</>
                )}
              </p>
              {lista.length === 0 && (
                <Link
                  to="/campanhas"
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
                >
                  <Send className="h-4 w-4" />
                  Criar campanha de teste
                </Link>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visiveis.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-start gap-3 rounded-2xl border p-3 ${
                    selecionadas.includes(c.id)
                      ? "border-primary bg-primary/5"
                      : "border-transparent"
                  }`}
                >
                  <div className="pt-4">
                    <Checkbox
                      checked={selecionadas.includes(c.id)}
                      onCheckedChange={(checked) => alternarSelecao(c.id, checked === true)}
                      aria-label={`Selecionar campanha ${c.nome}`}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <CampanhaCard c={c} sessao={sessao} onMudou={recarregar} mostrarChecklist />
                  </div>

                  {selecionadas.includes(c.id) && (
                    <div className="pt-4">
                      <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-2 text-xs font-semibold text-primary-foreground">
                        {selecionadas.indexOf(c.id) + 1}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </section>
    </SelecaoCampanhas>
  );
}
