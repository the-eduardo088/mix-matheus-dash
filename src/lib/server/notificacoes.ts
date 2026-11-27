/**
 * Notificações — SOMENTE SERVIDOR.
 *
 * Gerencia notificações para o admin quando PDFs são editados.
 */
import { query, queryOne } from "./db";
import type { Sessao } from "./sessao";

export type Notificacao = {
  id: string;
  campanhaId: string | null;
  tipo: string;
  mensagem: string;
  lida: boolean;
  criadoEm: string;
};

type Row = {
  id: string;
  campanha_id: string | null;
  tipo: string;
  mensagem: string;
  lida: boolean;
  criado_em: Date;
};

function paraDTO(r: Row): Notificacao {
  return {
    id: r.id,
    campanhaId: r.campanha_id,
    tipo: r.tipo,
    mensagem: r.mensagem,
    lida: r.lida,
    criadoEm: r.criado_em.toISOString(),
  };
}

/** Lista notificações do usuário, mais recentes primeiro. */
export async function listarNotificacoes(sessao: Sessao): Promise<Notificacao[]> {
  const rows = await query<Row>(
    `select id, campanha_id, tipo, mensagem, lida, criado_em
     from notificacoes
     where usuario_id = $1
     order by criado_em desc
     limit 50`,
    [sessao.id],
  );
  return rows.map(paraDTO);
}

/** Conta notificações não lidas. */
export async function contarNaoLidas(sessao: Sessao): Promise<number> {
  const row = await queryOne<{ total: string }>(
    "select count(*) as total from notificacoes where usuario_id = $1 and lida = false",
    [sessao.id],
  );
  return Number(row?.total ?? 0);
}

/** Marca uma notificação como lida. */
export async function marcarLida(sessao: Sessao, id: string): Promise<void> {
  await query("update notificacoes set lida = true where id = $1 and usuario_id = $2", [
    id,
    sessao.id,
  ]);
}

/** Marca todas como lidas. */
export async function marcarTodasLidas(sessao: Sessao): Promise<void> {
  await query("update notificacoes set lida = true where usuario_id = $1 and lida = false", [
    sessao.id,
  ]);
}

/**
 * Cria uma notificação para cada admin ativo — exceto quem fez a alteração.
 *
 * É a base de todas as notificações do sino: o editor não precisa ser avisado
 * do que ele mesmo mudou.
 */
async function notificarAdmins(
  campanhaId: string,
  editorId: string,
  tipo: "pdf_editado" | "anexo_alterado",
  mensagem: string,
): Promise<void> {
  const admins = await query<{ id: string }>(
    "select id from usuarios where papel = 'admin' and ativo = true and id <> $1",
    [editorId],
  );

  if (admins.length === 0) return;

  const values = admins.map((_, i) => `($1, $${i + 3}, '${tipo}', $2, false)`);
  const params = [campanhaId, mensagem, ...admins.map((a) => a.id)];

  await query(
    `insert into notificacoes (campanha_id, usuario_id, tipo, mensagem, lida)
     values ${values.join(", ")}`,
    params,
  );
}

/** Cria notificação de PDF editado para todos os admins. */
export async function notificarPdfEditado(
  sessao: Sessao,
  campanhaId: string,
  campanhaNome: string,
): Promise<void> {
  await notificarAdmins(
    campanhaId,
    sessao.id,
    "pdf_editado",
    `${sessao.nome} editou o PDF da campanha "${campanhaNome}".`,
  );
}

/**
 * Cria notificação de anexo (imagem, vídeo, áudio, documento) trocado.
 *
 * `detalhe` já vem montado por quem chama — ex.: `o anexo "x.png"` ou
 * `o anexo "x.png" por "y.png"`.
 */
export async function notificarAnexoAlterado(
  sessao: Sessao,
  campanhaId: string,
  campanhaNome: string,
  acao: "adicionou" | "trocou" | "removeu",
  detalhe?: string,
): Promise<void> {
  const rotulo = acao === "removeu" ? "removeu o anexo" : `${acao} ${detalhe ?? "o anexo"}`;
  await notificarAdmins(
    campanhaId,
    sessao.id,
    "anexo_alterado",
    `${sessao.nome} ${rotulo} da campanha "${campanhaNome}".`,
  );
}
