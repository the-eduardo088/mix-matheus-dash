/**
 * Pacote de download de campanhas. SOMENTE SERVIDOR.
 *
 * Uma campanha vira uma pasta com o nome dela, contendo:
 *   - o anexo (imagem, PDF, vídeo…), com o nome original;
 *   - `copy.docx` com a legenda e, se houver, o link abaixo dela.
 *
 * Várias campanhas viram um zip com uma pasta para cada uma.
 */
import { readFile } from "node:fs/promises";

import type { Sessao } from "./sessao";
import { query } from "./db";
import { localizarArquivo } from "./arquivos";
import { criarDocx, criarZip, nomeSeguro, type EntradaZip } from "./zip";

type Linha = {
  id: string;
  nome: string;
  copy: string;
  botao_texto: string | null;
  botao_url: string | null;
  midia_id: string | null;
  midia_nome: string | null;
  midia_kind: "imagem" | "video" | "audio" | "documento" | null;
};

/** Texto que vai no copy.docx: a legenda e, abaixo dela, o link se existir. */
function textoDaCopy(l: Linha): string {
  let texto = l.copy;
  if (l.botao_url) {
    texto += l.botao_texto ? `\n\n${l.botao_texto}: ${l.botao_url}` : `\n\n${l.botao_url}`;
  }
  return texto;
}

/** Nome de arquivo do anexo dentro da pasta, preservando a extensão original. */
function nomeDoAnexo(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  if (ponto <= 0) return nomeSeguro(nome);
  const base = nome.slice(0, ponto);
  const ext = nome.slice(ponto).replace(/[^a-zA-Z0-9.]/g, "");
  return `${nomeSeguro(base)}${ext}`;
}

/**
 * Monta o zip de uma ou mais campanhas.
 *
 * Recusa em vez de gerar pacote pela metade: campanha inexistente ou anexo que
 * sumiu do disco viram erro, para o admin nunca receber um zip incompleto sem
 * saber.
 */
export async function montarPacote(sessao: Sessao, ids: string[]): Promise<Uint8Array> {
  const linhas = await query<Linha>(
    `select c.id, c.nome, c.copy, c.botao_texto, c.botao_url,
            a.id as midia_id, a.nome_original as midia_nome, a.kind as midia_kind
       from campanhas c
       left join arquivos a on a.id = c.midia_id
      where c.id = any($1::uuid[])`,
    [ids],
  );

  if (linhas.length !== ids.length) throw new Error("Campanha não encontrada.");

  // Mantém a ordem em que o admin selecionou.
  linhas.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  const entradas: EntradaZip[] = [];
  const usadas = new Set<string>();

  for (const l of linhas) {
    // Pasta única por campanha: nomes repetidos recebem sufixo numérico.
    let pasta = nomeSeguro(l.nome);
    if (usadas.has(pasta)) {
      let n = 2;
      while (usadas.has(`${pasta}-${n}`)) n++;
      pasta = `${pasta}-${n}`;
    }
    usadas.add(pasta);

    if (l.midia_id && l.midia_nome) {
      const arquivo = await localizarArquivo(l.midia_id);
      if (!arquivo) {
        throw new Error(`O anexo da campanha "${l.nome}" não foi encontrado no servidor.`);
      }
      entradas.push({
        nome: `${pasta}/${nomeDoAnexo(l.midia_nome)}`,
        dados: new Uint8Array(await readFile(arquivo.caminhoAbsoluto)),
      });
    }

    // copy.docx só quando há texto: campanha sem legenda nem link não gera arquivo vazio.
    const texto = textoDaCopy(l);
    if (texto.trim()) {
      entradas.push({
        nome: `${pasta}/copy.docx`,
        dados: criarDocx(l.nome, texto),
      });
    }
  }

  if (entradas.length === 0) throw new Error("As campanhas selecionadas não têm anexo nem copy.");

  return criarZip(entradas);
}

/** Nome do pacote: `campanha-<nome>.zip` ou `campanhas-<n>.zip`. */
export function nomeDoPacote(nomeUnico: string | undefined, quantidade: number): string {
  if (quantidade === 1 && nomeUnico) return `${nomeSeguro(nomeUnico)}.zip`;
  return `campanhas-${quantidade}.zip`;
}
