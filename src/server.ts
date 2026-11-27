import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const capturado = consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(capturado);
  return new Response(renderErrorPage(capturado), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

/**
 * Serve os anexos das campanhas com sessão obrigatória e streaming.
 *
 * Fica aqui, antes do handler do TanStack, porque esta versão não tem rotas de
 * API — e porque um `<img src>` / `<video src>` precisa de URL normal, coisa
 * que o endpoint RPC de uma server function não oferece.
 *
 * Streaming importa: um PDF de 100 MB servido por leitura completa em memória
 * derrubaria a VPS com poucos downloads simultâneos.
 */
async function servirArquivo(request: Request, id: string): Promise<Response> {
  const { lerSessaoDoRequest } = await import("./lib/server/sessao-request");
  const sessao = await lerSessaoDoRequest(request);
  if (!sessao) return new Response("Não autorizado", { status: 401 });

  // Sessão válida não basta: o arquivo tem de estar ligado a uma campanha que
  // ESTA pessoa pode ver. Sem isso, qualquer usuário logado baixaria o anexo
  // de qualquer campanha adivinhando o UUID. (Admin vê tudo.)
  const { podeVerArquivo } = await import("./lib/server/arquivos");
  if (!(await podeVerArquivo(sessao, id))) {
    return new Response("Arquivo não encontrado", { status: 404 });
  }

  const { localizarArquivo, abrirStream, etagDe } = await import("./lib/server/arquivos");
  const arquivo = await localizarArquivo(id);
  if (!arquivo) return new Response("Arquivo não encontrado", { status: 404 });

  // Se o navegador já tem a versão em cache, devolve 304 e não lê o disco.
  const etag = etagDe(id, arquivo.tamanho);
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { etag } });
  }

  return new Response(abrirStream(arquivo.caminhoAbsoluto), {
    headers: {
      "content-type": arquivo.mime,
      "content-length": String(arquivo.tamanho),
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`,
      etag,
      // `private` para nenhum proxy compartilhado guardar anexo de campanha.
      "cache-control": "private, max-age=3600",
    },
  });
}

/**
 * Endpoint público para download de arquivos (sem autenticação).
 * Usado pelo WhatsApp/Uazapi para acessar anexos como mídia.
 * Apenas arquivos de campanhas são servidos.
 */
async function servirArquivoPublico(request: Request, id: string): Promise<Response> {
  const { localizarArquivo, abrirStream, etagDe } = await import("./lib/server/arquivos");
  const arquivo = await localizarArquivo(id);
  if (!arquivo) return new Response("Arquivo não encontrado", { status: 404 });

  const etag = etagDe(id, arquivo.tamanho);
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { etag } });
  }

  return new Response(abrirStream(arquivo.caminhoAbsoluto), {
    headers: {
      "content-type": arquivo.mime,
      "content-length": String(arquivo.tamanho),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`,
      etag,
      "cache-control": "public, max-age=3600",
    },
  });
}

// UUID canônico (8-4-4-4-12). O padrão frouxo "[0-9a-f-]{36}" aceitava 36
// hífens e ia parar num cast inválido no Postgres, virando página de erro 500
// onde o certo é 404.
const ROTA_ARQUIVO =
  /^\/arquivos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

// Rota pública: /pub/{uuid} - sem autenticação, para WhatsApp/Uazapi
const ROTA_ARQUIVO_PUBLICO =
  /^\/pub\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/**
 * Download em lote das campanhas — só admin.
 *
 * Devolve um zip com uma pasta por campanha, contendo o anexo e o copy.docx.
 * É um endpoint (e não server function) porque precisa entregar um arquivo
 * binário com nome de download; o RPC devolveria JSON.
 */
async function baixarCampanhas(request: Request): Promise<Response> {
  const { lerSessaoDoRequest } = await import("./lib/server/sessao-request");
  const sessao = await lerSessaoDoRequest(request);
  if (!sessao) return new Response("Não autorizado", { status: 401 });
  if (sessao.papel !== "admin")
    return new Response("Apenas o administrador pode baixar.", { status: 403 });

  const ids = new URL(request.url).searchParams
    .getAll("campanha")
    .filter((id) => new RegExp(`^${UUID}$`, "i").test(id));

  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return new Response("Nenhuma campanha informada.", { status: 400 });

  try {
    const { montarPacote, nomeDoPacote } = await import("./lib/server/download-campanhas");
    const zip = await montarPacote(sessao, unicos);

    let nomeUnico: string | undefined;
    if (unicos.length === 1) {
      const { queryOne } = await import("./lib/server/db");
      nomeUnico = (
        await queryOne<{ nome: string }>("select nome from campanhas where id = $1", [unicos[0]])
      )?.nome;
    }
    const nome = nomeDoPacote(nomeUnico, unicos.length);

    const corpo = new Blob([new Uint8Array(zip)], { type: "application/zip" });
    return new Response(corpo, {
      headers: {
        "content-type": "application/zip",
        "content-length": String(zip.length),
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
        "cache-control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[download-campanhas] falha:", err);
    return new Response(err instanceof Error ? err.message : "Não foi possível gerar o zip.", {
      status: 400,
    });
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);

      // Rota pública primeiro (sem auth)
      const arquivoPub = ROTA_ARQUIVO_PUBLICO.exec(url.pathname);
      if (arquivoPub) {
        try {
          return await servirArquivoPublico(request, arquivoPub[1]);
        } catch (err) {
          console.error("[arquivos-publico] falha ao servir:", err);
          return new Response("Arquivo não encontrado", { status: 404 });
        }
      }

      // Rota autenticada
      const arquivo = ROTA_ARQUIVO.exec(url.pathname);
      if (arquivo) {
        try {
          return await servirArquivo(request, arquivo[1]);
        } catch (err) {
          console.error("[arquivos] falha ao servir:", err);
          return new Response("Arquivo não encontrado", { status: 404 });
        }
      }

      // Download em lote (zip) — só admin
      if (url.pathname === "/campanhas/download") {
        return await baixarCampanhas(request);
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(error), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
