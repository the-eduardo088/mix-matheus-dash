/**
 * ZIP mínimo, escrito à mão — SOMENTE SERVIDOR.
 *
 * O download em lote precisa entregar um zip com um DOCX dentro. DOCX, por sua
 * vez, é um zip. Em vez de puxar `archiver`/`jszip` (mais uma dependência numa
 * VPS que já roda em produção), este módulo monta o formato direto.
 *
 * Escopo deliberadamente pequeno: sem compressão (método "store"), sem
 * criptografia, sem zip64. Serve para imagens, PDFs e DOCX pequenos, que é
 * exatamente o que a campanha carrega.
 *
 * Referência: PKWARE APPNOTE.TXT, seções 4.3.6 (local header), 4.3.12
 * (central directory) e 4.3.16 (end of central directory).
 */

/** CRC-32 (polinômio 0xEDB88320) — exigido pelo zip em cada entrada. */
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type EntradaZip = {
  /** Caminho dentro do zip, com `/` como separador. */
  nome: string;
  dados: Uint8Array;
};

/**
 * Remove caracteres que o Windows recusa em nome de arquivo e troca os
 * espaços por nada — pastas "Encarte de Julho" viram "Encarte-de-Julho".
 */
export function nomeSeguro(texto: string): string {
  let limpo = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Caracteres de controle não são nome de arquivo válido em SO nenhum.
  limpo = Array.from(limpo)
    .filter((ch) => ch.codePointAt(0)! > 31)
    .join("");
  return (
    limpo
      .replace(/[<>:"/\\|?*]/g, "")
      .replace(/[·•—–]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 80) || "campanha"
  );
}

function bytes(n: number, tamanho: number, out: number[]): void {
  for (let i = 0; i < tamanho; i++) out.push((n >>> (8 * i)) & 0xff);
}

/** Monta o zip inteiro em memória. */
export function criarZip(entradas: EntradaZip[]): Uint8Array {
  const locais: number[] = [];
  const central: number[] = [];
  let deslocamento = 0;

  // Data/hora fixas (1980-01-01): a mesma campanha gera o byte-a-byte o mesmo
  // zip, o que deixa o ETag do download estável e o cache útil.
  const hora = 0;
  const data = (1 << 5) | 1;

  for (const { nome, dados } of entradas) {
    const nomeBytes = new TextEncoder().encode(nome);
    const crc = crc32(dados);

    const inicio = locais.length;
    // Assinatura do local file header
    bytes(0x04034b50, 4, locais);
    bytes(20, 2, locais); // versão necessária
    bytes(0x0800, 2, locais); // flag: nomes em UTF-8
    bytes(0, 2, locais); // método 0 = store
    bytes(hora, 2, locais);
    bytes(data, 2, locais);
    bytes(crc, 4, locais);
    bytes(dados.length, 4, locais); // tamanho comprimido (= original)
    bytes(dados.length, 4, locais);
    bytes(nomeBytes.length, 2, locais);
    bytes(0, 2, locais); // campo extra
    for (const b of nomeBytes) locais.push(b);
    for (const b of dados) locais.push(b);

    // Central directory header
    bytes(0x02014b50, 4, central);
    bytes(20, 2, central); // versão que criou
    bytes(20, 2, central); // versão necessária
    bytes(0x0800, 2, central);
    bytes(0, 2, central);
    bytes(hora, 2, central);
    bytes(data, 2, central);
    bytes(crc, 4, central);
    bytes(dados.length, 4, central);
    bytes(dados.length, 4, central);
    bytes(nomeBytes.length, 2, central);
    bytes(0, 2, central); // extra
    bytes(0, 2, central); // comentário
    bytes(0, 2, central); // disco
    bytes(0, 2, central); // atributos internos
    bytes(0, 4, central); // atributos externos
    bytes(deslocamento, 4, central);
    for (const b of nomeBytes) central.push(b);

    deslocamento = locais.length;
  }

  const fim = central.length;
  // End of central directory
  bytes(0x06054b50, 4, central);
  bytes(0, 2, central); // número do disco
  bytes(0, 2, central); // disco do central directory
  bytes(entradas.length, 2, central);
  bytes(entradas.length, 2, central);
  bytes(fim, 4, central);
  bytes(deslocamento, 4, central);
  bytes(0, 2, central); // comentário

  const saida = new Uint8Array(locais.length + central.length);
  saida.set(locais, 0);
  saida.set(central, locais.length);
  return saida;
}

function xmlEscape(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function paragrafo(texto: string, negrito = false): string {
  const rPr = negrito ? "<w:rPr><w:b/></w:rPr>" : "";
  return `<w:p><w:r>${rPr}<w:t xml:space="preserve">${xmlEscape(texto)}</w:t></w:r></w:p>`;
}

/**
 * Gera um .docx simples com o texto informado.
 *
 * Uma linha em branco no texto vira um parágrafo vazio — preserva a
 * formatação da copy como o operador digitou.
 */
export function criarDocx(titulo: string, texto: string): Uint8Array {
  const linhas = texto.split(/\r?\n/);
  const corpo = linhas.map((l) => paragrafo(l)).join("");

  const documento =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
    `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;

  const enc = new TextEncoder();

  return criarZip([
    {
      nome: "[Content_Types].xml",
      dados: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
          `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
          `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
          `</Types>`,
      ),
    },
    {
      nome: "_rels/.rels",
      dados: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
          `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
          `</Relationships>`,
      ),
    },
    { nome: "word/document.xml", dados: enc.encode(documento) },
    {
      nome: "word/_rels/document.xml.rels",
      dados: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`,
      ),
    },
    {
      nome: "docProps/core.xml",
      dados: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
          `xmlns:dc="http://purl.org/dc/elements/1.1/">` +
          `<dc:title>${xmlEscape(titulo)}</dc:title>` +
          `<dc:creator>Mix Mateus</dc:creator>` +
          `</cp:coreProperties>`,
      ),
    },
    {
      nome: "docProps/app.xml",
      dados: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
          `<Application>Mix Mateus</Application></Properties>`,
      ),
    },
  ]);
}
