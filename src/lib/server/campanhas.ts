/**
 * Campanhas no banco. SOMENTE SERVIDOR.
 *
 * Toda função recebe a sessão e aplica o isolamento por papel AQUI, na consulta
 * — nunca filtrando depois na tela. Cliente enxerga só as próprias campanhas;
 * admin enxerga todas.
 */
import { query, queryOne } from "./db";
import type { Papel, Sessao } from "./sessao";

export type StatusCampanha =
  | "rascunho"
  | "aguardando_aprovacao"
  | "aprovada"
  | "recusada"
  | "cancelada";

export type MidiaCampanha = {
  id: string;
  nome: string;
  mime: string;
  tamanho: number;
  kind: "imagem" | "video" | "audio" | "documento";
  /** Data do upload. Só vem preenchida para o admin; undefined para o cliente. */
  criadoEm?: string;
};

export type RelatorioDTO = {
  entregues: number | null;
  lidas: number | null;
  respostas: number | null;
  falhas: number | null;
  observacoes: string | null;
  anexo: MidiaCampanha | null;
  criadoPorNome: string;
  criadoEm: string;
};

export type CampanhaDTO = {
  id: string;
  nome: string;
  scopeId: string;
  scopeRotulo: string;
  /** Cidade alvo dentro do recorte. `null` = recorte inteiro. */
  cidade: string | null;
  alcanceContatos: number;
  alcancePessoas: number;
  /** true quando o volume só será conhecido na segmentação (campanha por cidade). */
  alcanceADefinir: boolean;
  copy: string;
  /** Botão de link do WhatsApp. Os dois vêm juntos, ou os dois são null. */
  botaoTexto: string | null;
  botaoUrl: string | null;
  midia: MidiaCampanha | null;
  agendadaPara: string;
  status: StatusCampanha;
  motivoRecusa: string | null;
  criadaPorNome: string;
  criadaPorId: string;
  revisadaPorNome: string | null;
  revisadaEm: string | null;
  criadaEm: string;
  /** Preenchido pelo admin depois do disparo. `null` enquanto não houver. */
  relatorio: RelatorioDTO | null;
};

type Row = {
  id: string;
  nome: string;
  scope_id: string;
  scope_rotulo: string;
  cidade: string | null;
  alcance_contatos: number;
  alcance_pessoas: number;
  alcance_a_definir: boolean;
  copy: string;
  botao_texto: string | null;
  botao_url: string | null;
  agendada_para: Date;
  status: StatusCampanha;
  motivo_recusa: string | null;
  criada_em: Date;
  criada_por: string;
  criada_por_nome: string;
  revisada_por_nome: string | null;
  revisada_em: Date | null;
  midia_id: string | null;
  midia_nome: string | null;
  midia_mime: string | null;
  midia_tamanho: string | null;
  midia_kind: MidiaCampanha["kind"] | null;
  midia_criado_em: Date | null;
  rel_entregues: number | null;
  rel_lidas: number | null;
  rel_respostas: number | null;
  rel_falhas: number | null;
  rel_observacoes: string | null;
  rel_criado_em: Date | null;
  rel_autor_nome: string | null;
  rel_anexo_id: string | null;
  rel_anexo_nome: string | null;
  rel_anexo_mime: string | null;
  rel_anexo_tamanho: string | null;
  rel_anexo_kind: MidiaCampanha["kind"] | null;
};

function paraDTO(r: Row, ehAdmin = false): CampanhaDTO {
  return {
    id: r.id,
    nome: r.nome,
    scopeId: r.scope_id,
    scopeRotulo: r.scope_rotulo,
    cidade: r.cidade,
    alcanceContatos: r.alcance_contatos,
    alcancePessoas: r.alcance_pessoas,
    alcanceADefinir: r.alcance_a_definir,
    copy: r.copy,
    botaoTexto: r.botao_texto,
    botaoUrl: r.botao_url,
    // `bigint` volta como string do driver — converter aqui evita "1024" + 1
    // virar "10241" na tela.
    midia: r.midia_id
      ? {
          id: r.midia_id,
          nome: r.midia_nome!,
          mime: r.midia_mime!,
          tamanho: Number(r.midia_tamanho),
          kind: r.midia_kind!,
          // A data do anexo é informação de operação: só o admin vê.
          ...(ehAdmin && r.midia_criado_em ? { criadoEm: r.midia_criado_em.toISOString() } : {}),
        }
      : null,
    agendadaPara: r.agendada_para.toISOString(),
    status: r.status,
    motivoRecusa: r.motivo_recusa,
    criadaPorNome: r.criada_por_nome,
    criadaPorId: r.criada_por,
    revisadaPorNome: r.revisada_por_nome,
    revisadaEm: r.revisada_em?.toISOString() ?? null,
    criadaEm: r.criada_em.toISOString(),
    relatorio: r.rel_criado_em
      ? {
          entregues: r.rel_entregues,
          lidas: r.rel_lidas,
          respostas: r.rel_respostas,
          falhas: r.rel_falhas,
          observacoes: r.rel_observacoes,
          anexo: r.rel_anexo_id
            ? {
                id: r.rel_anexo_id,
                nome: r.rel_anexo_nome!,
                mime: r.rel_anexo_mime!,
                tamanho: Number(r.rel_anexo_tamanho),
                kind: r.rel_anexo_kind!,
              }
            : null,
          criadoPorNome: r.rel_autor_nome!,
          criadoEm: r.rel_criado_em.toISOString(),
        }
      : null,
  };
}

const SELECT = `
  select c.id, c.nome, c.scope_id, c.scope_rotulo, c.cidade,
         c.alcance_contatos, c.alcance_pessoas, c.alcance_a_definir,
         c.copy, c.botao_texto, c.botao_url, c.agendada_para, c.status, c.motivo_recusa,
         c.criada_em, c.criada_por,
         autor.nome as criada_por_nome,
         revisor.nome as revisada_por_nome,
         c.revisada_em,
         a.id as midia_id, a.nome_original as midia_nome, a.mime as midia_mime,
         a.tamanho as midia_tamanho, a.kind as midia_kind, a.criado_em as midia_criado_em,
         rel.entregues as rel_entregues, rel.lidas as rel_lidas,
         rel.respostas as rel_respostas, rel.falhas as rel_falhas,
         rel.observacoes as rel_observacoes, rel.criado_em as rel_criado_em,
         relautor.nome as rel_autor_nome,
         ra.id as rel_anexo_id, ra.nome_original as rel_anexo_nome, ra.mime as rel_anexo_mime,
         ra.tamanho as rel_anexo_tamanho, ra.kind as rel_anexo_kind
    from campanhas c
    join usuarios autor on autor.id = c.criada_por
    left join usuarios revisor on revisor.id = c.revisada_por
    left join arquivos a on a.id = c.midia_id
    left join relatorios rel on rel.campanha_id = c.id
    left join usuarios relautor on relautor.id = rel.criado_por
    left join arquivos ra on ra.id = rel.anexo_id
`;

/** Lista conforme o papel: admin vê tudo, cliente vê o que criou. */
export async function listarCampanhas(sessao: Sessao): Promise<CampanhaDTO[]> {
  const rows =
    sessao.papel === "admin"
      ? await query<Row>(`${SELECT} order by c.criada_em desc`)
      : await query<Row>(`${SELECT} where c.criada_por = $1 order by c.criada_em desc`, [
          sessao.id,
        ]);
  return rows.map((r) => paraDTO(r, sessao.papel === "admin"));
}

/** Busca uma campanha respeitando o papel. `null` se não existe OU não é sua. */
export async function buscarCampanha(sessao: Sessao, id: string): Promise<CampanhaDTO | null> {
  const row =
    sessao.papel === "admin"
      ? await queryOne<Row>(`${SELECT} where c.id = $1`, [id])
      : await queryOne<Row>(`${SELECT} where c.id = $1 and c.criada_por = $2`, [id, sessao.id]);
  return row ? paraDTO(row, sessao.papel === "admin") : null;
}

export type NovaCampanha = {
  nome: string;
  scopeId: string;
  cidade: string | null;
  copy: string;
  botaoTexto: string | null;
  botaoUrl: string | null;
  midiaId: string | null;
  agendadaPara: string;
};

export async function criarCampanha(sessao: Sessao, entrada: NovaCampanha): Promise<CampanhaDTO> {
  // O anexo precisa ser um arquivo que a própria pessoa subiu. Sem isso,
  // alguém poderia colar o UUID de mídia de outro usuário na própria campanha
  // e passar a enxergá-la.
  if (entrada.midiaId) {
    const dono = await queryOne<{ criado_por: string }>(
      "select criado_por from arquivos where id = $1",
      [entrada.midiaId],
    );
    if (!dono || dono.criado_por !== sessao.id) {
      throw new Error("Anexo inválido. Envie o arquivo novamente.");
    }
  }

  const { getAlcance } = await import("./base");

  const doRecorte = getAlcance(entrada.scopeId);
  if (!doRecorte) throw new Error("Recorte de base inválido.");

  // O alcance NUNCA vem do cliente: é lido da base aqui. Confiar no número
  // enviado permitiria registrar uma campanha dizendo alcançar 10 milhões.
  let rotulo = doRecorte.rotulo;
  let contatos = doRecorte.contatos;
  let pessoas = doRecorte.pessoas;
  let aDefinir = false;

  if (entrada.cidade) {
    // Campanha por cidade não recebe volume aqui. O número por cidade na base
    // é projetado (ver 002_cidade.sql), então em vez de gravar um valor que
    // não se sustenta, o alcance fica "a definir" — a ATONNS segmenta no
    // disparo e o volume real chega pelo relatório.
    rotulo = `${entrada.cidade} · ${doRecorte.rotulo}`;
    contatos = 0;
    pessoas = 0;
    aDefinir = true;
  }

  const rows = await query<{ id: string }>(
    `insert into campanhas
       (nome, scope_id, scope_rotulo, cidade, alcance_contatos, alcance_pessoas,
        alcance_a_definir, copy, botao_texto, botao_url, midia_id, agendada_para, criada_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     returning id`,
    [
      entrada.nome,
      entrada.scopeId,
      rotulo,
      entrada.cidade,
      contatos,
      pessoas,
      aDefinir,
      entrada.copy,
      entrada.botaoTexto,
      entrada.botaoUrl,
      entrada.midiaId,
      entrada.agendadaPara,
      sessao.id,
    ],
  );

  const criada = await buscarCampanha(sessao, rows[0].id);
  if (!criada) throw new Error("Campanha criada mas não encontrada.");

  // Notificação WhatsApp em background (não bloqueia a resposta)
  const { notificarCampanhaNova } = await import("./whatsapp");
  const host = process.env.APP_URL ?? "https://mix-campanha.atonnscore.com.br";
  notificarCampanhaNova(
    {
      id: criada.id,
      nome: criada.nome,
      agendadaPara: criada.agendadaPara,
      status: criada.status,
      copy: criada.copy,
      criadaPorNome: criada.criadaPorNome,
      cidade: criada.cidade,
      botaoTexto: criada.botaoTexto,
      botaoUrl: criada.botaoUrl,
      midia: criada.midia,
    },
    host,
  ).catch((err) => console.error("[WhatsApp] Erro ao notificar campanha nova:", err));

  return criada;
}

/** Cancela. Autor pode cancelar a própria; admin pode cancelar qualquer uma. */
export async function cancelarCampanha(sessao: Sessao, id: string): Promise<void> {
  // `and status not in (...)` evita cancelar uma campanha já recusada ou
  // cancelada, o que apagaria o registro da revisão. A UI já esconde o botão;
  // isto fecha a porta para a chamada direta.
  const guarda = "status not in ('cancelada','recusada')";
  const rows =
    sessao.papel === "admin"
      ? await query(
          `update campanhas set status='cancelada' where id=$1 and ${guarda} returning id`,
          [id],
        )
      : await query(
          `update campanhas set status='cancelada' where id=$1 and criada_por=$2 and ${guarda} returning id`,
          [id, sessao.id],
        );
  if (rows.length === 0) throw new Error("Campanha não encontrada ou já encerrada.");
}

/** Exclui e devolve o caminho da mídia órfã, para o chamador apagar do disco. */
export async function excluirCampanha(sessao: Sessao, id: string): Promise<string | null> {
  const alvo = await queryOne<{ caminho: string | null; midia_id: string | null }>(
    sessao.papel === "admin"
      ? `select a.caminho, c.midia_id from campanhas c left join arquivos a on a.id=c.midia_id where c.id=$1`
      : `select a.caminho, c.midia_id from campanhas c left join arquivos a on a.id=c.midia_id where c.id=$1 and c.criada_por=$2`,
    sessao.papel === "admin" ? [id] : [id, sessao.id],
  );
  if (!alvo) throw new Error("Campanha não encontrada.");

  await query("delete from campanhas where id=$1", [id]);
  if (alvo.midia_id) await query("delete from arquivos where id=$1", [alvo.midia_id]);
  return alvo.caminho;
}

/* ─────────────────────── EDIÇÃO DO CONTEÚDO (autor) ─────────────────────── */

/** Nova versão do conteúdo de uma campanha ainda não encerrada. */
export type EdicaoCampanha = {
  nome: string;
  copy: string;
  botaoTexto: string | null;
  botaoUrl: string | null;
  midiaId: string | null;
  agendadaPara: string;
};

/**
 * Edita o conteúdo de uma campanha que ainda aceita mudança.
 *
 * O autor edita a própria; o admin edita qualquer uma. Campanha encerrada
 * (cancelada/recusada) ou já disparada com relatório não aceita mais edição —
 * o registro da execução não se reescreve. Devolve o caminho da mídia que
 * ficou órfã, para o chamador apagar do disco.
 */
/**
 * Resultado de uma edição: o caminho da mídia que ficou órfã (para o chamador
 * apagar do disco) e se o anexo mudou — o sino do admin só é acionado nesse
 * caso, não em ajuste de texto.
 */
export type ResultadoEdicao = {
  caminhoOrfao: string | null;
  anexoAnterior: { nome: string; mime: string } | null;
  anexoAtual: { nome: string; mime: string } | null;
};

export async function editarCampanha(
  sessao: Sessao,
  id: string,
  entrada: EdicaoCampanha,
): Promise<ResultadoEdicao> {
  const alvo = await queryOne<{
    status: StatusCampanha;
    criada_por: string;
    midia_id: string | null;
    caminho: string | null;
    midia_nome: string | null;
    midia_mime: string | null;
    agendada_para: Date;
    tem_relatorio: boolean;
  }>(
    `select c.status, c.criada_por, c.midia_id, a.caminho, c.agendada_para,
            a.nome_original as midia_nome, a.mime as midia_mime,
            (rel.id is not null) as tem_relatorio
       from campanhas c
       left join arquivos a on a.id = c.midia_id
       left join relatorios rel on rel.campanha_id = c.id
      where c.id = $1`,
    [id],
  );
  if (!alvo) throw new Error("Campanha não encontrada.");
  if (sessao.papel !== "admin" && alvo.criada_por !== sessao.id) {
    throw new Error("Campanha não encontrada.");
  }
  if (alvo.status === "cancelada" || alvo.status === "recusada") {
    throw new Error("Esta campanha está encerrada e não pode mais ser editada.");
  }
  if (alvo.status === "aprovada" && alvo.tem_relatorio) {
    throw new Error("Campanha já disparada com relatório — não pode mais ser editada.");
  }

  // Anexo novo precisa ser da própria pessoa — sem isso, colar o UUID de mídia
  // de outro usuário daria acesso a um arquivo que não é seu.
  if (entrada.midiaId && entrada.midiaId !== alvo.midia_id) {
    const dono = await queryOne<{ criado_por: string }>(
      "select criado_por from arquivos where id = $1",
      [entrada.midiaId],
    );
    if (!dono || dono.criado_por !== sessao.id) {
      throw new Error("Anexo inválido. Envie o arquivo novamente.");
    }
  }

  // O horário só muda pelas mãos do admin — o cliente edita o conteúdo, mas o
  // disparo é responsabilidade da ATONNS. Aqui a regra vale mesmo se a chamada
  // vier direto, sem passar pela tela.
  const agendadaPara =
    sessao.papel === "admin" ? entrada.agendadaPara : alvo.agendada_para.toISOString();

  await query(
    `update campanhas
        set nome = $2, copy = $3, botao_texto = $4, botao_url = $5,
            midia_id = $6, agendada_para = $7
      where id = $1`,
    [
      id,
      entrada.nome,
      entrada.copy,
      entrada.botaoTexto,
      entrada.botaoUrl,
      entrada.midiaId,
      agendadaPara,
    ],
  );

  // Anexo antigo substituído (ou removido): apaga o registro e devolve o
  // caminho para o disco ser limpo depois.
  let caminhoOrfao: string | null = null;
  if (alvo.midia_id && alvo.midia_id !== entrada.midiaId) {
    await query("delete from arquivos where id = $1", [alvo.midia_id]);
    caminhoOrfao = alvo.caminho;
  }

  // Novo anexo (quando houve troca) — usado pela notificação do sino.
  const anexoAtual =
    entrada.midiaId && entrada.midiaId !== alvo.midia_id
      ? await queryOne<{ nome_original: string; mime: string }>(
          "select nome_original, mime from arquivos where id = $1",
          [entrada.midiaId],
        )
      : null;

  return {
    caminhoOrfao,
    anexoAnterior: alvo.midia_id
      ? { nome: alvo.midia_nome ?? "arquivo", mime: alvo.midia_mime ?? "" }
      : null,
    anexoAtual: anexoAtual
      ? { nome: anexoAtual.nome_original, mime: anexoAtual.mime }
      : entrada.midiaId === alvo.midia_id && alvo.midia_id
        ? { nome: alvo.midia_nome ?? "arquivo", mime: alvo.midia_mime ?? "" }
        : null,
  };
}

/** Papéis autorizados a revisar (aprovar/recusar). */
export const PAPEL_REVISOR: Papel[] = ["admin"];

/* ─────────────────────────── APROVAÇÃO (só admin) ───────────────────────── */

function exigirAdmin(sessao: Sessao): void {
  if (sessao.papel !== "admin") {
    throw new Error("Apenas o administrador pode revisar campanhas.");
  }
}

/**
 * Aprova. O `and status='aguardando_aprovacao'` evita corrida: se duas abas
 * clicarem juntas, ou se a campanha já tiver sido cancelada pelo autor, a
 * segunda atualização não encontra linha e falha em vez de sobrescrever.
 */
export async function aprovarCampanha(sessao: Sessao, id: string): Promise<void> {
  exigirAdmin(sessao);
  const rows = await query(
    `update campanhas
        set status = 'aprovada', motivo_recusa = null,
            revisada_por = $2, revisada_em = now()
      where id = $1 and status = 'aguardando_aprovacao'
      returning id`,
    [id, sessao.id],
  );
  if (rows.length === 0) throw new Error("Campanha não está aguardando aprovação.");
}

export async function recusarCampanha(sessao: Sessao, id: string, motivo: string): Promise<void> {
  exigirAdmin(sessao);
  if (!motivo.trim()) throw new Error("Explique o motivo da recusa.");

  const rows = await query(
    `update campanhas
        set status = 'recusada', motivo_recusa = $3,
            revisada_por = $2, revisada_em = now()
      where id = $1 and status = 'aguardando_aprovacao'
      returning id`,
    [id, sessao.id, motivo.trim()],
  );
  if (rows.length === 0) throw new Error("Campanha não está aguardando aprovação.");
}

/* ─────────────────────────── RELATÓRIO (só admin) ───────────────────────── */

export type EntradaRelatorio = {
  campanhaId: string;
  entregues: number | null;
  lidas: number | null;
  respostas: number | null;
  falhas: number | null;
  observacoes: string | null;
  anexoId: string | null;
};

/**
 * Grava (ou atualiza) o relatório do disparo.
 *
 * `on conflict` porque a tabela tem um relatório por campanha: reenviar
 * corrige os números em vez de estourar erro de duplicidade.
 */
export async function salvarRelatorio(sessao: Sessao, r: EntradaRelatorio): Promise<void> {
  exigirAdmin(sessao);

  const campanha = await queryOne<{ status: StatusCampanha }>(
    "select status from campanhas where id = $1",
    [r.campanhaId],
  );
  if (!campanha) throw new Error("Campanha não encontrada.");
  if (campanha.status !== "aprovada") {
    throw new Error("Só campanha aprovada recebe relatório de disparo.");
  }

  await query(
    `insert into relatorios
       (campanha_id, entregues, lidas, respostas, falhas, observacoes, anexo_id, criado_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (campanha_id) do update
       set entregues   = excluded.entregues,
           lidas       = excluded.lidas,
           respostas   = excluded.respostas,
           falhas      = excluded.falhas,
           observacoes = excluded.observacoes,
           anexo_id    = excluded.anexo_id,
           criado_por  = excluded.criado_por`,
    [
      r.campanhaId,
      r.entregues,
      r.lidas,
      r.respostas,
      r.falhas,
      r.observacoes?.trim() || null,
      r.anexoId,
      sessao.id,
    ],
  );
}
