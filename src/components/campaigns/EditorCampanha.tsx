/**
 * Editor de conteúdo da campanha — modal para o autor (cliente) e o admin
 * ajustarem o que ainda não foi disparado.
 *
 * Diferente do `EditorPdf` (que troca só o anexo), aqui dá para mexer em tudo
 * que compõe a mensagem: nome, texto, imagem/anexo, botão de link e horário.
 * A base e o alcance ficam de fora de propósito — o volume é congelado na
 * criação e o servidor nunca o aceita do cliente.
 */
import { useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ExternalLink,
  MessageSquare,
  Paperclip,
  Pencil,
  Trash2,
  X,
} from "lucide-react";

import { BalaoWhatsApp } from "@/components/campaigns/BalaoWhatsApp";
import { MediaIcon } from "@/components/campaigns/MediaPreview";
import { mensagemDeUpload } from "@/lib/erro-upload";
import {
  BOTAO_TEXTO_MAX,
  COPY_MAX_CHARS,
  MEDIA_ACCEPT,
  MEDIA_SPECS,
  abaixoDaAntecedencia,
  classificarMedia,
  editarCampanha,
  enviarMidia,
  formatarBytes,
  horasDeAntecedencia,
  paraInputLocal,
  temErros,
  validarCampanha,
  type CampanhaDTO,
  type ErrosCampanha,
  type MidiaCampanha,
} from "@/lib/campanhas";

type EditorCampanhaProps = {
  campanha: CampanhaDTO;
  /** Só o admin pode mexer no horário do disparo. */
  ehAdmin: boolean;
  onFechar: () => void;
  onSalvo: () => void;
};

function Campo({
  label,
  hint,
  erro,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  erro?: string;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="font-subtitle mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {erro ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-destructive">
          {erro}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function EditorCampanha({ campanha, ehAdmin, onFechar, onSalvo }: EditorCampanhaProps) {
  const [nome, setNome] = useState(campanha.nome);
  const [copy, setCopy] = useState(campanha.copy);
  const [botaoTexto, setBotaoTexto] = useState(campanha.botaoTexto ?? "");
  const [botaoUrl, setBotaoUrl] = useState(campanha.botaoUrl ?? "");
  const [midia, setMidia] = useState<MidiaCampanha | null>(campanha.midia);
  const [agendadaPara, setAgendadaPara] = useState(paraInputLocal(new Date(campanha.agendadaPara)));
  const [erros, setErros] = useState<ErrosCampanha>({});
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [enviandoArquivo, setEnviandoArquivo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    setErroArquivo(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const kind = classificarMedia(file.type);
    if (!kind) {
      setErroArquivo("Formato não aceito pelo WhatsApp. Veja os tipos suportados abaixo.");
      e.target.value = "";
      return;
    }

    const spec = MEDIA_SPECS[kind];
    if (file.size > spec.maxBytes) {
      setErroArquivo(
        `${spec.label} de ${formatarBytes(file.size)} — o limite do WhatsApp para ${spec.label.toLowerCase()} é ${formatarBytes(spec.maxBytes)}.`,
      );
      e.target.value = "";
      return;
    }

    setEnviandoArquivo(true);
    try {
      const form = new FormData();
      form.append("arquivo", file);
      setMidia(await enviarMidia({ data: form }));
    } catch (err) {
      setErroArquivo(mensagemDeUpload(err));
    } finally {
      setEnviandoArquivo(false);
    }
  }

  function removerMidia() {
    // O arquivo novo já subiu; soltar a referência basta. O anexo antigo é
    // apagado pelo servidor quando a edição for salva.
    setMidia(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErroEnvio(null);

    // Quem não é admin não mexe no horário: o valor original volta intacto.
    const agendadaParaIso =
      ehAdmin && agendadaPara ? new Date(agendadaPara).toISOString() : campanha.agendadaPara;

    const entrada = {
      id: campanha.id,
      nome: nome.trim(),
      copy: copy.trim(),
      botaoTexto: botaoTexto.trim() || null,
      botaoUrl: botaoUrl.trim() || null,
      midiaId: midia?.id ?? null,
      agendadaPara: agendadaParaIso,
    };

    const v = validarCampanha({
      nome: entrada.nome,
      scopeId: campanha.scopeId,
      copy: entrada.copy,
      agendadaPara: entrada.agendadaPara,
      botaoTexto: botaoTexto.trim(),
      botaoUrl: botaoUrl.trim(),
    });
    setErros(v);
    if (temErros(v)) return;

    setSalvando(true);
    try {
      await editarCampanha({ data: entrada });
      onSalvo();
      onFechar();
    } catch (err) {
      setErroEnvio(err instanceof Error ? err.message : "Não foi possível salvar as alterações.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4">
      <div className="mx-auto my-8 w-full max-w-4xl overflow-hidden rounded-2xl bg-card shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <Pencil className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-lg font-semibold">Editar campanha</h3>
              <p className="text-sm text-muted-foreground">
                {ehAdmin
                  ? "Ajuste a mensagem, o anexo, o botão e o horário."
                  : "Ajuste a mensagem, o anexo e o botão."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={salvar} noValidate>
          <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
            {/* ── Campos ─────────────────────────────────────────────── */}
            <div className="space-y-5">
              <Campo label="Nome da campanha" erro={erros.nome} htmlFor="edit-nome">
                <input
                  id="edit-nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Encarte de Julho · Agreste"
                  className="w-full rounded-xl border bg-background px-4 py-2.5 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
                />
              </Campo>

              <Campo label="Mensagem" erro={erros.copy} htmlFor="edit-copy">
                <textarea
                  id="edit-copy"
                  value={copy}
                  onChange={(e) => setCopy(e.target.value)}
                  rows={7}
                  maxLength={COPY_MAX_CHARS}
                  placeholder={"Olá! 👋\n\nAs ofertas da semana no Mix Mateus já começaram…"}
                  className="w-full resize-y rounded-xl border bg-background px-4 py-3 text-sm leading-relaxed shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
                />
                <div className="mt-1.5 flex justify-end">
                  <span
                    className={`font-num text-[11px] ${
                      copy.length > COPY_MAX_CHARS * 0.9
                        ? "font-semibold text-[color:var(--warning)]"
                        : "text-muted-foreground"
                    }`}
                  >
                    {copy.length} / {COPY_MAX_CHARS}
                  </span>
                </div>
              </Campo>

              <Campo label="Anexo" erro={erroArquivo ?? undefined}>
                {midia ? (
                  <div className="flex items-center gap-3 rounded-xl border bg-background p-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <MediaIcon kind={midia.kind} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{midia.nome}</p>
                      <p className="font-num text-xs text-muted-foreground">
                        {MEDIA_SPECS[midia.kind].label} · {formatarBytes(midia.tamanho)}
                      </p>
                    </div>
                    <label className="shrink-0 cursor-pointer rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold transition hover:bg-muted">
                      Substituir
                      <input
                        ref={fileRef}
                        type="file"
                        accept={MEDIA_ACCEPT}
                        onChange={onArquivo}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={removerMidia}
                      className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-destructive"
                      aria-label="Remover anexo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label
                    className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-background px-4 py-6 text-center transition hover:bg-muted/50 ${
                      enviandoArquivo ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    <Paperclip className="h-6 w-6 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      {enviandoArquivo ? "Carregando…" : "Escolher arquivo"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Imagem, vídeo, áudio ou documento (opcional)
                    </span>
                    <input
                      ref={fileRef}
                      type="file"
                      accept={MEDIA_ACCEPT}
                      onChange={onArquivo}
                      className="sr-only"
                    />
                  </label>
                )}
              </Campo>

              <div className="grid gap-4 sm:grid-cols-2">
                <Campo
                  label="Texto do botão"
                  hint={`Ex.: Ver ofertas · até ${BOTAO_TEXTO_MAX} caracteres`}
                  erro={erros.botaoTexto}
                  htmlFor="edit-botao-texto"
                >
                  <input
                    id="edit-botao-texto"
                    value={botaoTexto}
                    onChange={(e) => setBotaoTexto(e.target.value)}
                    maxLength={BOTAO_TEXTO_MAX}
                    placeholder="Ver ofertas"
                    className="w-full rounded-xl border bg-background px-4 py-2.5 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
                  />
                </Campo>
                <Campo
                  label="Link do botão"
                  hint="Comece com https://"
                  erro={erros.botaoUrl}
                  htmlFor="edit-botao-url"
                >
                  <input
                    id="edit-botao-url"
                    type="url"
                    inputMode="url"
                    value={botaoUrl}
                    onChange={(e) => setBotaoUrl(e.target.value)}
                    placeholder="https://mixmateus.com/ofertas"
                    className="w-full rounded-xl border bg-background px-4 py-2.5 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
                  />
                </Campo>
              </div>

              {ehAdmin && (
                <>
                  <Campo
                    label="Data e hora do disparo"
                    erro={erros.agendadaPara}
                    hint="Só o administrador altera o horário do disparo."
                    htmlFor="edit-quando"
                  >
                    <input
                      id="edit-quando"
                      type="datetime-local"
                      value={agendadaPara}
                      onChange={(e) => setAgendadaPara(e.target.value)}
                      className="w-full rounded-xl border bg-background px-4 py-2.5 font-num text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
                    />
                  </Campo>

                  {agendadaPara && abaixoDaAntecedencia(new Date(agendadaPara).toISOString()) && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[color:var(--warning)]/40 bg-[color:var(--warning)]/10 p-3">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--warning)]" />
                      <p className="text-xs leading-relaxed text-foreground">
                        <strong>
                          Faltam ~{horasDeAntecedencia(new Date(agendadaPara).toISOString())} h para
                          este disparo.
                        </strong>{" "}
                        Abaixo das 24 h recomendadas, pode não haver tempo para a Meta aprovar o
                        template. A decisão fica com a ATONNS na aprovação.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* ── Prévia ─────────────────────────────────────────────── */}
            <div className="space-y-4 lg:sticky lg:top-4">
              <div>
                <p className="font-subtitle mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Prévia
                </p>
                <BalaoWhatsApp
                  copy={copy}
                  midia={midia}
                  botaoTexto={botaoTexto}
                  botaoUrl={botaoUrl}
                />
              </div>

              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" />
                Agendada para {agendadaPara ? agendadaPara.split("T").reverse().join(" às ") : "—"}
              </p>

              {erroEnvio && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3"
                >
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <p className="text-xs font-medium text-destructive">{erroEnvio}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={salvando || enviandoArquivo}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  {salvando ? "Salvando…" : "Salvar alterações"}
                </button>
                <button
                  type="button"
                  onClick={onFechar}
                  disabled={salvando}
                  className="rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold transition hover:bg-muted disabled:opacity-60"
                >
                  Cancelar
                </button>
              </div>

              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                {ehAdmin
                  ? "A base e o alcance não mudam: o volume é congelado na criação."
                  : "A base, o alcance e o horário não mudam aqui — o volume é congelado na criação e o horário é ajustado só pelo administrador."}
              </p>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
