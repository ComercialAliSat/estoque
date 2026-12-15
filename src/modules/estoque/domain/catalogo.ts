// Catálogo de câmeras (Ali Sat / Traxor): dados dos 15 produtos e regra de compatibilidade equipamento ↔ câmera.
import { DomainError, audit, nextId } from "./core";
import { emptyProduct } from "./products";
import type { Db, Id, Product, ProductExtra } from "./types";

export const USE_CASES: Record<string, string> = {
  "re-traseira": "Cobrir a ré / retaguarda",
  "pontos-cegos": "Pontos cegos laterais",
  motorista: "Monitorar o motorista (DMS)",
  "via-adas": "Alertas de via (ADAS)",
  "salao-audio": "Salão / interior com áudio",
  "visao-360": "Visão 360° / manobra",
  "cadeia-fria": "Transporte refrigerado",
};
export const SLOT_TYPES: Record<NonNullable<ProductExtra["slotType"]>, string> = {
  none: "Sem slots externos", ahd: "Aceita câmeras AHD (4 pinos)", "ahd-ip": "Aceita AHD (4 pinos) e IP (6 pinos)",
};
export const CONNECTORS: Record<NonNullable<ProductExtra["connector"]>, string> = {
  ahd: "AHD (4 pinos)", ip: "IP (6 pinos)", "ahd-360": "AHD via módulo (360°)", "ahd-unconfirmed": "A confirmar com o fabricante",
};

/** A câmera funciona neste equipamento? Sem slots: nunca; câmera IP: só equipamento com interface IP; demais: qualquer slot. */
export function isCompatible(host: ProductExtra, cam: ProductExtra): boolean {
  if (host.role !== "equipamento" || cam.role !== "camera") return false;
  if (!host.slotType || host.slotType === "none") return false;
  if (cam.connector === "ip") return host.slotType === "ahd-ip";
  return true;
}

export function compatibleCameras(db: Db, hostId: Id): Product[] {
  const host = db.productExtras.find((x) => x.id === hostId);
  if (!host) return [];
  return db.productExtras.filter((c) => isCompatible(host, c)).map((c) => db.products.find((p) => p.id === c.id)).filter((p): p is Product => !!p);
}

export function compatibleHosts(db: Db, camId: Id): Product[] {
  const cam = db.productExtras.find((x) => x.id === camId);
  if (!cam) return [];
  return db.productExtras.filter((h) => isCompatible(h, cam)).map((h) => db.products.find((p) => p.id === h.id)).filter((p): p is Product => !!p);
}

type Entry = { name: string; kind: string; desc: string; specs: [string, string][] } & Pick<ProductExtra, "role" | "slotType" | "connector" | "ai" | "useCases">;

export const CATALOG: Entry[] = [
  { name: "MC202E", kind: "Dashcam · 2 canais", role: "equipamento", slotType: "none", ai: false,
    desc: "Dashcam de entrada, sem IA. Frontal + cabine 1080P embutidas, sem slots para câmeras externas.",
    specs: [["Canais", "2 (fixos)"], ["IA", "Não"], ["Câmeras", "Frontal + Cabine"], ["Armazenamento", "TF 8–512GB"], ["Temperatura", "-30°C a +70°C"]] },
  { name: "MC202X", kind: "Dashcam · 2 canais", role: "equipamento", slotType: "none", ai: true,
    desc: "Versão com IA (ADAS+DMS) e Alerta de Desconexão de Energia. Sem slots para câmeras externas.",
    specs: [["Canais", "2 (fixos)"], ["IA", "ADAS + DMS"], ["Câmeras", "Frontal + Cabine"], ["Diferencial", "Alerta de energia"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC202P", kind: "Dashcam · 2 canais", role: "equipamento", slotType: "none", ai: true,
    desc: "Série \"P\" mais recente, IA (ADAS+DMS) com modo de baixo consumo e wake-up remoto. Sem slots externos.",
    specs: [["Canais", "2 (fixos)"], ["IA", "ADAS + DMS"], ["Câmeras", "Frontal + Cabine"], ["Diferencial", "Sleep + wake-up remoto"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC401X", kind: "Dashcam · 4 canais", role: "equipamento", slotType: "ahd", ai: true,
    desc: "2 câmeras embutidas (frontal ADAS + cabine DMS) e 2 slots para câmeras externas AHD (4 pinos).",
    specs: [["Canais", "4 (2 fixas + 2 slots)"], ["IA", "ADAS + DMS"], ["Slots externos", "2 × AHD (4 pinos)"], ["HFOV frontal", "125°"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC401P", kind: "Dashcam · 4 canais", role: "equipamento", slotType: "ahd", ai: true,
    desc: "Série \"P\" do 401. Ficha oficial detalha frontal + cabine; 2 slots externos AHD assumidos pela nomenclatura \"4 canais\" — confirmar fisicamente com o fabricante.",
    specs: [["Canais", "4 (nominal)"], ["IA", "ADAS + DMS"], ["Slots externos", "2 × AHD (a confirmar)"], ["Diferencial", "Sleep + wake-up remoto"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC403", kind: "Dashcam · 4 canais", role: "equipamento", slotType: "ahd", ai: true,
    desc: "1 câmera ADAS embutida (sem DMS embutido) + 3 slots para câmeras externas AHD (4 pinos). O DMS deste modelo é feito via câmera externa (MC821E ou MC808K) em um dos slots. Upload simultâneo a até 4 servidores.",
    specs: [["Canais", "4 (1 fixa + 3 slots)"], ["IA", "ADAS embutido · DMS via câmera externa"], ["Slots externos", "3 × AHD (4 pinos)"], ["Diferencial", "4 canais IP de upload"], ["Temperatura", "-25°C a +70°C"]] },
  { name: "MC904", kind: "MDVR · 4 canais", role: "equipamento", slotType: "ahd-ip", ai: true,
    desc: "MDVR compacto sem HD, 4 canais AHD + 1 canal IP adicional (5º canal, com divisão de tela com o 4º). ADAS+DMS+BSD+360°.",
    specs: [["Canais", "4 AHD + 1 IP (5º)"], ["IA", "ADAS+DMS+BSD+360°"], ["Armazenamento", "2×SD 512GB"], ["Peso", "450g"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC908", kind: "MDVR · 8 canais", role: "equipamento", slotType: "ahd-ip", ai: true,
    desc: "MDVR robusto, 8 canais AHD + interface de rede (RJ45) para câmera IP. Indicado para ônibus e frotas grandes.",
    specs: [["Canais", "8 AHD + rede IP"], ["IA", "ADAS+DMS+BSD+360°"], ["Armazenamento", "SSD 4TB + SD 512GB"], ["Peso", "1,6kg"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC820E", kind: "ADAS", role: "camera", connector: "ahd", useCases: ["via-adas"],
    desc: "Câmera ADAS externa — alerta de saída de faixa, colisão e distância segura. Só roda a função ADAS quando ligada a um MDVR (MC904 ou MC908); os dashcams 401/403/202X/202P já têm ADAS embutido e não usam esta câmera para essa função.",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Para-brisa"], ["HFOV", "52°"], ["Compatível (ADAS)", "MC904, MC908"]] },
  { name: "MC821E", kind: "DMS", role: "camera", connector: "ahd", useCases: ["motorista"],
    desc: "Câmera DMS externa com microfone embutido — detecta fadiga, celular, cigarro e distração. Só roda a função DMS no MC403, MC904 ou MC908; o MC401/MC202X/MC202P já têm DMS embutido e não usam esta câmera para essa função.",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Painel"], ["HFOV", "50°"], ["Compatível (DMS)", "MC403, MC904, MC908"]] },
  { name: "MC807", kind: "Interior / Teto", role: "camera", connector: "ahd", useCases: ["salao-audio", "cadeia-fria"],
    desc: "Câmera dome grande angular com microfone embutido — monitoramento do salão/cabine com áudio. Também serve como alternativa em transporte refrigerado, se a temperatura do baú não passar de aproximadamente -20°C.",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Teto"], ["HFOV", "105°"], ["Microfone", "Sim"]] },
  { name: "MC807I", kind: "Interior / Teto (IP)", role: "camera", connector: "ip", useCases: ["salao-audio"],
    desc: "Versão IP do MC807 — candidata natural ao 5º canal IP do MC904 / interface de rede do MC908.",
    specs: [["Conector", "IP (6 pinos)"], ["Instalação", "Teto"], ["HFOV", "105°"], ["Microfone", "Sim"]] },
  { name: "MC808K", kind: "Lateral", role: "camera", connector: "ahd", useCases: ["pontos-cegos", "motorista"],
    desc: "Câmera lateral para pontos cegos — funciona em vídeo simples em qualquer host com slot AHD. Também pode ser configurada como câmera de DMS, mas só nesse papel no MC403, MC904 ou MC908.",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Lateral"], ["HFOV", "105°"], ["Compatível (DMS)", "MC403, MC904, MC908"]] },
  { name: "MC804A", kind: "Traseira", role: "camera", connector: "ahd", useCases: ["re-traseira", "cadeia-fria"],
    desc: "Câmera traseira padrão AHD — a mais usada para cobertura de ré/retaguarda. Também serve como alternativa em transporte refrigerado, se a temperatura do baú não passar de aproximadamente -20°C.",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Traseira"], ["HFOV", "105°"], ["Lente", "2.8mm (3.6/6.0 opcional)"]] },
  { name: "MC804I", kind: "Traseira (IP)", role: "camera", connector: "ip", useCases: ["re-traseira"],
    desc: "Versão IP da câmera traseira. Ficha oficial (PDF fabricante) confirma -20°C a +70°C, IP67, conector M12 6 pinos.",
    specs: [["Conector", "IP (6 pinos)"], ["Instalação", "Traseira"], ["HFOV", "105°"], ["Temperatura", "-20°C a +70°C"]] },
  { name: "MC805D", kind: "Traseira mini", role: "camera", connector: "ahd", useCases: ["re-traseira"],
    desc: "Versão compacta AHD da câmera traseira, lente mais aberta (2.1mm) e visão noturna \"starlight\".",
    specs: [["Conector", "AHD (4 pinos)"], ["Instalação", "Traseira"], ["HFOV", "120°"], ["Lente", "2.1mm (até 6.0mm)"]] },
  { name: "MC813", kind: "360° panorâmica", role: "camera", connector: "ahd-360", useCases: ["visao-360", "pontos-cegos", "re-traseira"],
    desc: "Câmera fisheye para visão 360°. Usar sempre com o módulo A200 ou B100 — nunca A100 (imagem ruim). Também pode ser usada isoladamente como câmera lateral de pontos cegos ou na traseira/retaguarda. Compatível com MC401, MC403, MC904 e MC908.",
    specs: [["Conector", "AHD (via módulo)"], ["Módulo", "A200 ou B100 (não A100)"], ["HFOV", "210°"], ["Lente", "1.6mm"], ["Instalação", "4 unidades (perímetro do veículo), ou isolada"]] },
  { name: "MC095", kind: "Cadeia fria", role: "camera", connector: "ahd-unconfirmed", useCases: ["cadeia-fria"],
    desc: "Câmera para monitoramento de baú/câmara fria. Conector M12 4 polos — protocolo AHD ainda não confirmado oficialmente.",
    specs: [["Conector", "M12 4 polos (a confirmar)"], ["Instalação", "Interior do baú"], ["HFOV", "185°(D)/165°(H)/98°(V)"], ["IP", "IP67"], ["Temperatura", "-20°C a +70°C"]] },
];

const norm = (s: string) => s.toUpperCase();
const findProduct = (db: Db, name: string) => {
  const re = new RegExp(`(?<![A-Z0-9])${name}(?![A-Z0-9])`);
  return db.products.find((p) => re.test(norm(p.code)) || re.test(norm(p.name)));
};

/** O que o carregamento faria, sem alterar nada. */
export function previewCatalog(db: Db) {
  const found = CATALOG.filter((c) => findProduct(db, c.name));
  return { found: found.map((c) => c.name), missing: CATALOG.filter((c) => !found.includes(c)).map((c) => c.name) };
}

/**
 * Carrega o catálogo: produtos que já existem (achados pelo MCxxx no código ou nome) só ganham o que falta,
 * sem tocar em imagem, preço, fiscal nem em texto já escrito. Os que não existem são criados (NCM a preencher).
 */
export function loadCatalog(db: Db, by: string, createMissing: boolean) {
  let updated = 0, created = 0;
  for (const c of CATALOG) {
    let prod = findProduct(db, c.name);
    if (!prod) {
      if (!createMissing) continue;
      prod = { ...emptyProduct(), id: nextId(db, "prod"), code: c.name, name: `${c.name} · ${c.kind}` };
      db.products.push(prod);
      audit(db, by, "produto.criado", prod.id, undefined, "catálogo");
      created++;
    } else updated++;
    const cur = db.productExtras.find((x) => x.id === prod!.id);
    const have = new Set((cur?.specs ?? []).map((s) => s.name.toLowerCase()));
    const merged: ProductExtra = {
      id: prod.id,
      description: cur?.description || c.desc,
      specs: [...(cur?.specs ?? []), ...c.specs.filter(([n]) => !have.has(n.toLowerCase())).map(([name, value]) => ({ name, value }))],
      role: cur?.role ?? c.role,
      slotType: cur?.slotType ?? c.slotType,
      connector: cur?.connector ?? c.connector,
      ai: cur?.ai ?? c.ai,
      useCases: cur?.useCases ?? c.useCases,
    };
    for (const k of ["slotType", "connector", "ai", "useCases"] as const) if (merged[k] === undefined) delete merged[k];
    db.productExtras = [...db.productExtras.filter((x) => x.id !== prod!.id), merged];
  }
  if (!updated && !created) throw new DomainError("catalogo", "Nenhum produto do catálogo foi encontrado. Marque para criar os que faltam.");
  audit(db, by, "catalogo.carregado", "catalogo", undefined, `${updated} atualizados, ${created} criados`);
  return { updated, created };
}
