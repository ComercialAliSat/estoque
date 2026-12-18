// Leitura de NF-e: chave de acesso (número e emitente vêm dentro dela) e XML (itens).
export interface NfeItem { code: string; name: string; qty: number; unitPrice: string }
export interface NfeXml { key: string; number: string; destCnpj: string; freight: number; items: NfeItem[] }

/** Número da nota: posições 26 a 34 da chave de 44 dígitos. */
export function nfeNumber(key: string): string {
  const d = key.replace(/\D/g, "");
  return d.length === 44 ? String(Number(d.slice(25, 34))) : "";
}

export function parseNfeXml(xml: string): NfeXml | null {
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) return null;
    const inf = doc.getElementsByTagName("infNFe")[0];
    const key = (inf?.getAttribute("Id") ?? doc.getElementsByTagName("chNFe")[0]?.textContent ?? "").replace(/\D/g, "");
    const destCnpj = (doc.getElementsByTagName("dest")[0]?.getElementsByTagName("CNPJ")[0]?.textContent ?? "").replace(/\D/g, "");
    const items = Array.from(doc.getElementsByTagName("det")).map((d) => ({
      code: d.getElementsByTagName("cProd")[0]?.textContent ?? "",
      name: d.getElementsByTagName("xProd")[0]?.textContent ?? "",
      qty: Number(d.getElementsByTagName("qCom")[0]?.textContent ?? 0),
      unitPrice: d.getElementsByTagName("vUnCom")[0]?.textContent ?? "",
    }));
    if (!key || items.length === 0) return null;
    const freight = Number(doc.getElementsByTagName("ICMSTot")[0]?.getElementsByTagName("vFrete")[0]?.textContent ?? 0) || 0;
    return { key, number: nfeNumber(key), destCnpj, freight, items };
  } catch {
    return null;
  }
}
