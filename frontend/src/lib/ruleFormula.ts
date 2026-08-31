import type { Condition, ConditionGroup, Logic } from "./types";

/**
 * Koşul ağacının tüm mantığı: metin formülü ↔ ağaç dönüşümü, sıralama,
 * bağlaç (VE/VEYA) yönetimi ve sürükle-bırak için yol tabanlı taşıma.
 *
 *   (sehir = Istanbul VE (yas > 30 VEYA maas < 10000)) VEYA departman = IT
 *
 * Bağlaç her iki öğe ARASINDA ayrı seçilir. Karışık kullanımda VE, VEYA'dan
 * önce bağlar (çarpma/toplama önceliği gibi):  a VEYA b VE c  =  a VEYA (b VE c)
 */

// ---------------------------------------------------------------- Operatörler

/** Metinde yazılabilen operatörlerin backend karşılıkları. */
const OPERATOR_ALIASES: Record<string, string> = {
  "=": "eq",
  "==": "eq",
  eq: "eq",
  "!=": "neq",
  "<>": "neq",
  neq: "neq",
  ">": "gt",
  gt: "gt",
  ">=": "gte",
  gte: "gte",
  "<": "lt",
  lt: "lt",
  "<=": "lte",
  lte: "lte",
  "~": "regex",
  "~=": "regex",
  regex: "regex",
  "*=": "contains",
  contains: "contains",
  içerir: "contains",
  "!*=": "notContains",
  notcontains: "notContains",
  içermez: "notContains",
  "^=": "startsWith",
  startswith: "startsWith",
  "$=": "endsWith",
  endswith: "endsWith",
  in: "in",
  notin: "notIn",
  between: "between",
  arasında: "between",
  isnull: "isNull",
  boş: "isNull",
  isnotnull: "isNotNull",
  dolu: "isNotNull",
  isempty: "isEmpty",
  isnotempty: "isNotEmpty",
  isnumeric: "isNumeric",
  sayısal: "isNumeric",
  isnotnumeric: "isNotNumeric",
};

/** Değer almayan operatörler — "yas isNull" gibi tek başına yazılır. */
export const NULLARY_OPERATORS = new Set([
  "isNull",
  "isNotNull",
  "isEmpty",
  "isNotEmpty",
  "isNumeric",
  "isNotNumeric",
]);

/** Formül üretirken kullanılan kanonik yazım. */
const OPERATOR_SYMBOLS: Record<string, string> = {
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  regex: "~",
  contains: "contains",
  notContains: "notContains",
  startsWith: "startsWith",
  endsWith: "endsWith",
  in: "in",
  notIn: "notIn",
  between: "between",
  isNull: "isNull",
  isNotNull: "isNotNull",
  isEmpty: "isEmpty",
  isNotEmpty: "isNotEmpty",
  isNumeric: "isNumeric",
  isNotNumeric: "isNotNumeric",
};

// ---------------------------------------------------------------- Sözcük ayırma

type Token =
  | { t: "lparen" }
  | { t: "rparen" }
  | { t: "and" }
  | { t: "or" }
  | { t: "comma" }
  | { t: "sym"; v: string }
  | { t: "word"; v: string }
  | { t: "str"; v: string };

const SYMBOLS = ["!*=", ">=", "<=", "!=", "<>", "==", "~=", "*=", "^=", "$=", "=", ">", "<", "~"];

/**
 * Kolon adlarında ve değerlerde tırnaksız kullanılabilen karakterler.
 * Regex desenleri de tırnaksız yazılabilsin diye `^ $ * ? { } \` dahil edilir;
 * parantez ve boru işareti gruplama ile çakıştığından onlar tırnak ister.
 */
const WORD_RE = /[\p{L}\p{N}_./:%+^$*?{}\\-]/u;

class FormulaError extends Error {}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === "(" || ch === "[") {
      tokens.push({ t: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")" || ch === "]") {
      tokens.push({ t: "rparen" });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ t: "comma" });
      i += 1;
      continue;
    }

    if (input.startsWith("&&", i) || ch === "&") {
      tokens.push({ t: "and" });
      i += input.startsWith("&&", i) ? 2 : 1;
      continue;
    }

    if (input.startsWith("||", i) || ch === "|") {
      tokens.push({ t: "or" });
      i += input.startsWith("||", i) ? 2 : 1;
      continue;
    }

    // Tırnaklı metin: boşluk içeren kolon adları ve değerler için.
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = input.indexOf(ch, i + 1);
      if (end === -1) throw new FormulaError(`Kapanmayan tırnak: ${ch}`);
      tokens.push({ t: "str", v: input.slice(i + 1, end) });
      i = end + 1;
      continue;
    }

    const symbol = SYMBOLS.find((s) => input.startsWith(s, i));
    if (symbol) {
      tokens.push({ t: "sym", v: symbol });
      i += symbol.length;
      continue;
    }

    if (WORD_RE.test(ch)) {
      let j = i;
      while (j < input.length && WORD_RE.test(input[j])) j += 1;
      const word = input.slice(i, j);
      const lower = word.toLocaleLowerCase("tr");

      if (lower === "ve" || lower === "and") tokens.push({ t: "and" });
      else if (lower === "veya" || lower === "or") tokens.push({ t: "or" });
      else tokens.push({ t: "word", v: word });

      i = j;
      continue;
    }

    throw new FormulaError(`Beklenmeyen karakter: "${ch}"`);
  }

  return tokens;
}

// ---------------------------------------------------------------- Ayrıştırma

type Node = { cond: Condition } | { group: ConditionGroup };

/**
 * Özyinelemeli inişli ayrıştırıcı.
 *   dizi   := çarpan ((VE|VEYA) çarpan)*
 *   çarpan := "(" dizi ")" | koşul
 *   koşul  := kolon operatör [değer [, değer2]]
 *
 * Bağlaçlar öncelik ağacına çevrilmez, çocuklara olduğu gibi yazılır: kullanıcı
 * parantez koymadıysa arayüzde de düz bir liste görür, koyduysa gerçek bir grup.
 */
class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): ConditionGroup {
    const group = this.sequence();
    if (this.pos < this.tokens.length) {
      throw new FormulaError("Fazladan ifade var — parantezleri kontrol edin.");
    }
    return group;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private sequence(): ConditionGroup {
    const nodes: Node[] = [this.factor()];
    const connectors: Logic[] = [];

    for (;;) {
      const kind = this.peek()?.t;
      if (kind !== "and" && kind !== "or") break;
      this.pos += 1;
      connectors.push(kind === "or" ? "OR" : "AND");
      nodes.push(this.factor());
    }

    return combine(nodes, connectors);
  }

  private factor(): Node {
    const token = this.peek();
    if (!token) throw new FormulaError("İfade eksik kaldı.");

    if (token.t === "lparen") {
      this.pos += 1;
      const group = this.sequence();
      if (this.peek()?.t !== "rparen") throw new FormulaError("Kapanmayan parantez.");
      this.pos += 1;
      return { group };
    }

    return { cond: this.condition() };
  }

  private condition(): Condition {
    const columnToken = this.peek();
    if (!columnToken || (columnToken.t !== "word" && columnToken.t !== "str")) {
      throw new FormulaError("Kolon adı bekleniyordu.");
    }
    this.pos += 1;
    const column = columnToken.v;

    const opToken = this.peek();
    if (!opToken || (opToken.t !== "sym" && opToken.t !== "word")) {
      throw new FormulaError(`"${column}" için operatör bekleniyordu.`);
    }
    const operator = OPERATOR_ALIASES[opToken.v.toLocaleLowerCase("tr")];
    if (!operator) throw new FormulaError(`Bilinmeyen operatör: "${opToken.v}"`);
    this.pos += 1;

    if (NULLARY_OPERATORS.has(operator)) {
      return { column, operator, value: "", caseSensitive: false };
    }

    // in / notIn virgülle ayrılmış liste alır: "departman in IT, HR, Finans"
    if (operator === "in" || operator === "notIn") {
      return { column, operator, value: this.valueList(column), caseSensitive: false };
    }

    const value = this.value(column);

    if (operator === "between") {
      if (this.peek()?.t === "comma") this.pos += 1;
      const value2 = this.value(column);
      return { column, operator, value, value2, caseSensitive: false };
    }

    return { column, operator, value, caseSensitive: false };
  }

  /** Virgülle ayrılmış değerler; istenirse parantez içinde de yazılabilir. */
  private valueList(column: string): string {
    const wrapped = this.peek()?.t === "lparen";
    if (wrapped) this.pos += 1;

    const parts = [this.value(column)];
    while (this.peek()?.t === "comma") {
      this.pos += 1;
      parts.push(this.value(column));
    }

    if (wrapped) {
      if (this.peek()?.t !== "rparen") throw new FormulaError("Liste parantezi kapanmadı.");
      this.pos += 1;
    }

    return parts.join(",");
  }

  private value(column: string): string {
    const token = this.peek();
    if (!token || (token.t !== "word" && token.t !== "str")) {
      throw new FormulaError(`"${column}" için değer bekleniyordu.`);
    }
    this.pos += 1;
    return token.v;
  }
}

function combine(nodes: Node[], connectors: Logic[]): ConditionGroup {
  // Tek bir grup çocuk varsa onu doğrudan döndür; anlamsız bir katman eklemeyiz.
  if (nodes.length === 1 && "group" in nodes[0]) return nodes[0].group;

  const group: ConditionGroup = {
    logic: dominant(connectors),
    conditions: [],
    groups: [],
    order: 0,
  };

  // Yazım sırası korunur: formülde önce gelen, arayüzde de önce görünür.
  nodes.forEach((node, order) => {
    const connector = order === 0 ? null : connectors[order - 1];
    if ("cond" in node) group.conditions.push({ ...node.cond, order, connector });
    else group.groups.push({ ...node.group, order, connector });
  });

  return group;
}

export type ParseResult =
  | { ok: true; group: ConditionGroup }
  | { ok: false; error: string };

export function parseFormula(input: string): ParseResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, group: emptyConditionGroup() };

  try {
    return { ok: true, group: new Parser(tokenize(trimmed)).parse() };
  } catch (error) {
    const message =
      error instanceof FormulaError ? error.message : "Formül çözümlenemedi.";
    return { ok: false, error: message };
  }
}

// ---------------------------------------------------------------- Metne çevirme

/** Boşluk veya ayraç içeren değerler tırnaklanır; sayılar ve tek sözcükler sade kalır. */
function quote(raw: string | null | undefined): string {
  const value = raw ?? "";
  if (value === "") return '""';
  return /[\s,()[\]"'`|&]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

function conditionText(condition: Condition): string {
  const column = quote(condition.column || "?");
  const symbol = OPERATOR_SYMBOLS[condition.operator] ?? condition.operator;

  if (NULLARY_OPERATORS.has(condition.operator)) return `${column} ${symbol}`;

  if (condition.operator === "between") {
    return `${column} between ${quote(condition.value)}, ${quote(condition.value2)}`;
  }

  if (condition.operator === "in" || condition.operator === "notIn") {
    const items = (condition.value ?? "")
      .split(",")
      .map((part) => quote(part.trim()))
      .join(", ");
    return `${column} ${symbol} ${items}`;
  }

  return `${column} ${symbol} ${quote(condition.value)}`;
}

/**
 * Koşul ağacını okunabilir formüle çevirir. Alt gruplar parantezle sarmalanır;
 * düz listedeki bağlaçlar olduğu gibi yazılır (öncelik kuralı metni de kapsar).
 */
export function formatFormula(group: ConditionGroup | null | undefined): string {
  if (!group) return "";

  const parts: string[] = [];

  for (const child of orderedChildren(group)) {
    let text: string;

    if (child.kind === "condition") {
      text = conditionText(child.condition);
    } else {
      const inner = formatFormula(child.group);
      // Tek koşulluk alt grupta parantez gürültüden başka bir şey değildir.
      const size =
        (child.group.conditions?.length ?? 0) + (child.group.groups?.length ?? 0);
      text = inner && size > 1 ? `(${inner})` : inner;
    }

    if (!text) continue;
    if (parts.length > 0) {
      parts.push((childConnector(child) ?? group.logic) === "OR" ? "VEYA" : "VE");
    }
    parts.push(text);
  }

  return parts.join(" ");
}

/**
 * Formülün ANLAMINI parantezleyerek yazar. `formatFormula` gidiş-dönüş kararlı
 * kalsın diye öncelik parantezlerini eklemez; kullanıcı ise "a VEYA b VE c"nin
 * nasıl gruplandığını görmek ister. Bu metin yalnızca gösterim içindir.
 */
export function explainFormula(group: ConditionGroup | null | undefined): string {
  if (!group) return "";

  const children = orderedChildren(group);
  if (children.length === 0) return "";

  const texts = children.map((child) => {
    if (child.kind === "condition") return conditionText(child.condition);
    const inner = explainFormula(child.group);
    return childCount(child.group) > 1 ? `(${inner})` : inner;
  });

  // Aynı VE-zincirindeki öğeler görünmez bir parantez içindedir; onu görünür yap.
  const chains: string[][] = [];
  andRuns(group).forEach((run, index) => {
    if (!chains[run]) chains[run] = [];
    chains[run].push(texts[index]);
  });

  const parts = chains.filter(Boolean);
  if (parts.length === 1) return parts[0].join(" VE ");

  return parts
    .map((items) => (items.length > 1 ? `(${items.join(" VE ")})` : items[0]))
    .join(" VEYA ");
}

// ---------------------------------------------------------------- Ağaç düzeni

/**
 * Bir grubun çocukları. Koşullar ve alt gruplar backend'de ayrı listelerde durur;
 * arayüzde ise tek bir sıralı liste gibi davranmaları gerekir — yoksa yeni eklenen
 * koşul her zaman grupların üstüne düşer ve kullanıcı dizilişi kuramaz.
 */
export type GroupChild =
  | { kind: "condition"; condition: Condition }
  | { kind: "group"; group: ConditionGroup };

const orderOf = (child: GroupChild): number =>
  (child.kind === "condition" ? child.condition.order : child.group.order) ?? 0;

/** Çocuğu bir öncekine bağlayan operatör; ilk çocukta anlamsızdır. */
export const childConnector = (child: GroupChild): Logic | null =>
  (child.kind === "condition" ? child.condition.connector : child.group.connector) ?? null;

export function emptyConditionGroup(logic: Logic = "AND"): ConditionGroup {
  return { logic, conditions: [], groups: [], order: 0, connector: null };
}

/** İki listeyi `order` alanına göre tek bir görsel diziye indirger. */
export function orderedChildren(group: ConditionGroup): GroupChild[] {
  const children: GroupChild[] = [
    ...(group.conditions ?? []).map((condition) => ({
      kind: "condition" as const,
      condition,
    })),
    ...(group.groups ?? []).map((nested) => ({ kind: "group" as const, group: nested })),
  ];

  // Sıralama kararlıdır: `order` taşımayan eski kayıtlarda koşullar
  // gruplardan önce kalmaya devam eder, diziliş bozulmaz.
  return children.sort((a, b) => orderOf(a) - orderOf(b));
}

/** Çocuk sayısı — ağacı düzleştirmeden. */
export const childCount = (group: ConditionGroup): number =>
  (group.conditions?.length ?? 0) + (group.groups?.length ?? 0);

/**
 * Görsel diziyi tekrar iki listeye ayırır; sıra numaralarını ve verilen boşluk
 * operatörlerini yazar. İlk çocuğun bağlacı her zaman temizlenir.
 */
function rebuild(
  group: ConditionGroup,
  children: GroupChild[],
  connectors: Logic[],
): ConditionGroup {
  const conditions: Condition[] = [];
  const groups: ConditionGroup[] = [];

  children.forEach((child, order) => {
    const connector = order === 0 ? null : (connectors[order - 1] ?? group.logic);
    if (child.kind === "condition") {
      conditions.push({ ...child.condition, order, connector });
    } else {
      groups.push({ ...child.group, order, connector });
    }
  });

  return syncLogic({ ...group, conditions, groups });
}

/**
 * Çocuk listesini yazar; her öğe kendi bağlacını yanında taşır. Ekleme, silme
 * ve düzenlemede kullanılır.
 */
export function withChildren(
  group: ConditionGroup,
  children: GroupChild[],
): ConditionGroup {
  const carried = children
    .slice(1)
    .map((child) => childConnector(child) ?? group.logic);

  return rebuild(group, children, carried);
}

/**
 * Sırayı değiştirir ama boşluk operatörlerini YERİNDE bırakır. Kullanıcı
 * "a VE b VEYA c" kurduysa, c'yi başa aldığında kalıp "? VE ? VEYA ?" olarak
 * kalmalıdır — aksi halde elle kurduğu VEYA sessizce kaybolurdu.
 */
export function reorderChildren(
  group: ConditionGroup,
  children: GroupChild[],
): ConditionGroup {
  return rebuild(group, children, connectorsOf(group));
}

/** Grubun `logic` alanını baskın bağlaca eşitler — başlıktaki gösterim buna bakar. */
function syncLogic(group: ConditionGroup): ConditionGroup {
  const connectors = orderedChildren(group)
    .slice(1)
    .map((child) => childConnector(child) ?? group.logic);

  return connectors.length === 0 ? group : { ...group, logic: dominant(connectors) };
}

function dominant(connectors: Logic[]): Logic {
  if (connectors.length === 0) return "AND";
  const or = connectors.filter((c) => c === "OR").length;
  return or > connectors.length - or ? "OR" : "AND";
}

/** Çocuklar arasındaki bağlaçlar; uzunluğu (çocuk sayısı - 1)'dir. */
export function connectorsOf(group: ConditionGroup): Logic[] {
  return orderedChildren(group)
    .slice(1)
    .map((child) => childConnector(child) ?? group.logic);
}

/** Başlıkta gösterilecek durum: hepsi VE, hepsi VEYA, ya da karışık. */
export function connectorState(group: ConditionGroup): Logic | "MIXED" {
  const connectors = connectorsOf(group);
  if (connectors.length === 0) return group.logic;
  return connectors.every((c) => c === connectors[0]) ? connectors[0] : "MIXED";
}

/** `index` numaralı çocuğu bir öncekine bağlayan operatörü değiştirir. */
export function setConnectorAt(
  group: ConditionGroup,
  index: number,
  connector: Logic,
): ConditionGroup {
  const children = orderedChildren(group);
  if (index <= 0 || index >= children.length) return group;

  return withChildren(
    group,
    children.map((child, i) =>
      i !== index
        ? child
        : child.kind === "condition"
          ? { kind: "condition", condition: { ...child.condition, connector } }
          : { kind: "group", group: { ...child.group, connector } },
    ),
  );
}

/** Gruptaki tüm araları aynı operatöre çeker — başlıktaki toplu düğme. */
export function setAllConnectors(
  group: ConditionGroup,
  connector: Logic,
): ConditionGroup {
  const children = orderedChildren(group);

  return withChildren({ ...group, logic: connector }, children.map((child, i) =>
    i === 0
      ? child
      : child.kind === "condition"
        ? { kind: "condition", condition: { ...child.condition, connector } }
        : { kind: "group", group: { ...child.group, connector } },
  ));
}

/**
 * Her çocuğun hangi VE-zincirine ait olduğunu döndürür. VE, VEYA'dan önce
 * bağladığı için aynı numarayı taşıyan ardışık öğeler görünmez bir parantez
 * içindedir; arayüz bunu sol kenarda bir çizgiyle gösterir.
 */
export function andRuns(group: ConditionGroup): number[] {
  const connectors = connectorsOf(group);
  const runs = [0];
  let current = 0;

  for (const connector of connectors) {
    if (connector === "OR") current += 1;
    runs.push(current);
  }

  return runs;
}

/** Bir çocuğu listede kaydırır. Sınır dışına taşan istekler yok sayılır. */
export function moveChild(
  group: ConditionGroup,
  from: number,
  to: number,
): ConditionGroup {
  const children = orderedChildren(group);
  if (from === to || to < 0 || to >= children.length) return group;

  const next = [...children];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return reorderChildren(group, next);
}

// ---------------------------------------------------------------- Yol ile taşıma

/** Kökten itibaren çocuk indeksleri — sürükle-bırak hedeflerini adresler. */
export type NodePath = number[];

const samePath = (a: NodePath, b: NodePath) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Bağlacı düşürür; öğe yeni yerinde hedef grubun mantığını devralır. */
const clearConnector = (child: GroupChild): GroupChild =>
  child.kind === "condition"
    ? { kind: "condition", condition: { ...child.condition, connector: null } }
    : { kind: "group", group: { ...child.group, connector: null } };

const isPrefix = (prefix: NodePath, path: NodePath) =>
  path.length >= prefix.length && prefix.every((v, i) => path[i] === v);

/** Yolun gösterdiği grubu bulur; yol bir koşula işaret ediyorsa null döner. */
export function groupAt(root: ConditionGroup, path: NodePath): ConditionGroup | null {
  let node = root;

  for (const index of path) {
    const child = orderedChildren(node)[index];
    if (!child || child.kind !== "group") return null;
    node = child.group;
  }

  return node;
}

function updateGroupAt(
  root: ConditionGroup,
  path: NodePath,
  updater: (group: ConditionGroup) => ConditionGroup,
): ConditionGroup {
  if (path.length === 0) return updater(root);

  const [head, ...rest] = path;
  const children = orderedChildren(root);
  const child = children[head];
  if (!child || child.kind !== "group") return root;

  const updated: GroupChild = {
    kind: "group",
    group: { ...updateGroupAt(child.group, rest, updater), connector: child.group.connector },
  };

  return withChildren(root, children.map((c, i) => (i === head ? updated : c)));
}

/** Kaynak silindikten sonra hedef yolun indeksleri kaymışsa düzeltir. */
function adjustPath(
  target: NodePath,
  removedParent: NodePath,
  removedIndex: number,
): NodePath {
  if (target.length <= removedParent.length) return target;
  if (!isPrefix(removedParent, target)) return target;

  const next = [...target];
  if (next[removedParent.length] > removedIndex) next[removedParent.length] -= 1;
  return next;
}

/**
 * Bir koşulu ya da grubu ağacın herhangi bir yerine taşır — sürükle-bırakın
 * temeli. `from` taşınacak öğenin tam yolu, `toParent` hedef grubun yolu,
 * `toIndex` ise hedef grup içindeki ekleme noktasıdır.
 */
export function moveNode(
  root: ConditionGroup,
  from: NodePath,
  toParent: NodePath,
  toIndex: number,
): ConditionGroup {
  if (from.length === 0) return root;

  const fromParent = from.slice(0, -1);
  const fromIndex = from[from.length - 1];

  const source = groupAt(root, fromParent);
  if (!source) return root;

  const moving = orderedChildren(source)[fromIndex];
  if (!moving) return root;

  // Bir grup kendi içine (ya da alt gruplarından birine) taşınamaz.
  if (moving.kind === "group" && isPrefix(from, toParent)) return root;

  if (samePath(fromParent, toParent)) {
    // Aynı grup içinde: çıkarma indeksi kaydırdığı için hedef bir azalır.
    const target = toIndex > fromIndex ? toIndex - 1 : toIndex;
    if (target === fromIndex) return root;

    const children = orderedChildren(source);
    const next = [...children];
    const [item] = next.splice(fromIndex, 1);
    next.splice(target, 0, item);

    return updateGroupAt(root, fromParent, (g) => reorderChildren(g, next));
  }

  const removed = updateGroupAt(root, fromParent, (g) =>
    withChildren(
      g,
      orderedChildren(g).filter((_, i) => i !== fromIndex),
    ),
  );

  const destination = adjustPath(toParent, fromParent, fromIndex);
  if (!groupAt(removed, destination)) return root;

  return updateGroupAt(removed, destination, (g) => {
    const children = orderedChildren(g);
    const at = Math.max(0, Math.min(toIndex, children.length));
    const next = [...children];

    // Başka bir gruba taşınan öğe eski bağlacını yanında getirmez; hedef grubun
    // mantığını alır. Aksi halde tamamı VEYA olan bir gruba düşen bir koşul
    // grubu sessizce "karışık" hale getirirdi.
    next.splice(at, 0, clearConnector(moving));
    return withChildren(g, next);
  });
}

// ---------------------------------------------------------------- Yardımcılar

export function isEmptyGroup(group: ConditionGroup | null | undefined): boolean {
  if (!group) return true;
  const hasConditions = (group.conditions?.length ?? 0) > 0;
  const hasGroups = (group.groups ?? []).some((g) => !isEmptyGroup(g));
  return !hasConditions && !hasGroups;
}

/** Ağaçtaki toplam koşul sayısı — rozetlerde gösterilir. */
export function countConditions(group: ConditionGroup | null | undefined): number {
  if (!group) return 0;
  return (
    (group.conditions?.length ?? 0) +
    (group.groups ?? []).reduce((sum, g) => sum + countConditions(g), 0)
  );
}

/**
 * Eski kayıtlarda `groups`, `order` ve `connector` alanları bulunmayabilir; ağacı
 * güvenli hale getirir. Sıra bilgisi yoksa bugünkü diziliş korunur (önce koşullar,
 * sonra gruplar), bağlaç yoksa grubun kendi mantığı yazılır.
 */
export function normalizeGroup(
  group: ConditionGroup | null | undefined,
): ConditionGroup {
  const logic: Logic = group?.logic === "OR" ? "OR" : "AND";
  const conditions = group?.conditions ?? [];
  const groups = group?.groups ?? [];

  const normalized: ConditionGroup = {
    logic,
    order: group?.order ?? 0,
    connector: group?.connector ?? null,
    conditions: conditions.map((condition, index) => ({
      ...condition,
      order: condition.order ?? index,
      connector: condition.connector ?? logic,
    })),
    groups: groups.map((nested, index) => ({
      ...normalizeGroup(nested),
      order: nested.order ?? conditions.length + index,
      connector: nested.connector ?? logic,
    })),
  };

  // İlk çocuğun bağlacı anlamsızdır; tutarlılık için temizlenir.
  const children = orderedChildren(normalized);
  return children.length === 0 ? normalized : withChildren(normalized, children);
}
