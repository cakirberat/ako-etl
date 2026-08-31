"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  CatalogAction,
  CatalogOperator,
  Condition,
  ConditionGroup,
  Logic,
  Rule,
  RuleCatalog,
} from "@/lib/types";
import {
  andRuns,
  connectorState,
  countConditions,
  emptyConditionGroup,
  explainFormula,
  formatFormula,
  isEmptyGroup,
  moveChild,
  moveNode,
  normalizeGroup,
  orderedChildren,
  parseFormula,
  setAllConnectors,
  setConnectorAt,
  withChildren,
  type GroupChild,
  type NodePath,
} from "@/lib/ruleFormula";
import { Badge, Button, Input, Select, cx } from "./ui";

/**
 * Kural sihirbazı. Kullanıcı kod yazmadan "koşul → aksiyon" kuralları kurar.
 *
 * Koşul tarafı bir AĞAÇTIR: her grup içinde koşullar ve alt gruplar tek sıralı
 * liste gibi durur, aralarındaki VE/VEYA ayrı ayrı seçilir. Karışık kullanımda
 * VE, VEYA'dan önce bağlar; arayüz bu görünmez parantezi hem sol kenar çizgisiyle
 * hem de formülün altındaki "anlamı" satırıyla gösterir.
 *
 * Öğeler tutamağından sürüklenerek gruplar arasında taşınabilir.
 */

/** Arayüzün başa çıkabileceği iç içe grup derinliği. */
const MAX_DEPTH = 4;

/** Derinlik arttıkça renk değişir; hangi koşulun hangi parantezde olduğu göz ile ayrılır. */
const DEPTH_STYLES = [
  { rail: "bg-ink-400", box: "border-ink-200 bg-white", accent: "bg-ink-800" },
  { rail: "bg-brand-500", box: "border-brand-200 bg-brand-50/40", accent: "bg-brand-600" },
  { rail: "bg-amber-400", box: "border-amber-200 bg-amber-50/40", accent: "bg-amber-600" },
  { rail: "bg-emerald-400", box: "border-emerald-200 bg-emerald-50/40", accent: "bg-emerald-600" },
];

const depthStyle = (depth: number) => DEPTH_STYLES[depth % DEPTH_STYLES.length];

export function emptyRule(order: number): Rule {
  return {
    order,
    name: "",
    enabled: true,
    condition: emptyConditionGroup("AND"),
    action: { type: "setValue", targetColumn: "", value: "" },
  };
}

export function emptyCondition(column: string): Condition {
  return { column, operator: "eq", value: "", caseSensitive: false, connector: null };
}

export function RuleBuilder({
  rules,
  columns,
  catalog,
  onChange,
}: {
  rules: Rule[];
  columns: string[];
  catalog: RuleCatalog;
  onChange: (rules: Rule[]) => void;
}) {
  function update(index: number, patch: Partial<Rule>) {
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function remove(index: number) {
    // Silme sonrası sıra numaraları yeniden hesaplanır.
    onChange(
      rules.filter((_, i) => i !== index).map((r, i) => ({ ...r, order: i + 1 })),
    );
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rules.length) return;

    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next.map((r, i) => ({ ...r, order: i + 1 })));
  }

  if (rules.length === 0) {
    return (
      <div className="px-5 py-12 text-center">
        <p className="text-sm font-medium text-ink-700">Henüz kural yok</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-ink-500">
          Aşağıdan kural ekleyerek başlayın. Kurallar yukarıdan aşağıya sırayla
          çalışır; her kural bir öncekinin sonucu üzerinde işlem yapar.
        </p>
      </div>
    );
  }

  return (
    <ol className="divide-y divide-ink-200">
      {rules.map((rule, index) => (
        <RuleRow
          key={index}
          rule={rule}
          index={index}
          isFirst={index === 0}
          isLast={index === rules.length - 1}
          columns={columns}
          catalog={catalog}
          onUpdate={(patch) => update(index, patch)}
          onRemove={() => remove(index)}
          onMove={(d) => move(index, d)}
        />
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- Tek kural

function RuleRow({
  rule,
  index,
  isFirst,
  isLast,
  columns,
  catalog,
  onUpdate,
  onRemove,
  onMove,
}: {
  rule: Rule;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  columns: string[];
  catalog: RuleCatalog;
  onUpdate: (patch: Partial<Rule>) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const action =
    catalog.actions.find((a) => a.value === rule.action.type) ??
    catalog.actions[0];

  const condition = useMemo(() => normalizeGroup(rule.condition), [rule.condition]);
  const isDatasetAction = action?.scope === "dataset";

  return (
    <li className={cx("p-5", !rule.enabled && "bg-ink-50/70 opacity-60")}>
      {/* Başlık satırı */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-ink-800 text-xs font-semibold text-white">
          {index + 1}
        </span>

        <Input
          value={rule.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          placeholder={`Kural ${index + 1} — açıklayıcı bir ad yazın`}
          className="max-w-sm flex-1"
        />

        <div className="ml-auto flex items-center gap-1">
          <label className="mr-2 flex cursor-pointer items-center gap-1.5 text-xs text-ink-600">
            <input
              type="checkbox"
              checked={rule.enabled}
              onChange={(e) => onUpdate({ enabled: e.target.checked })}
              className="size-3.5 accent-indigo-600"
            />
            Aktif
          </label>
          <Button variant="ghost" size="sm" disabled={isFirst} onClick={() => onMove(-1)}>
            ↑
          </Button>
          <Button variant="ghost" size="sm" disabled={isLast} onClick={() => onMove(1)}>
            ↓
          </Button>
          <Button variant="danger" size="sm" onClick={onRemove}>
            Sil
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        {/* --- KOŞUL --- */}
        <div className="rounded-lg border border-ink-200 bg-ink-50/60 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-ink-600 uppercase">
              Koşul
            </span>
            {isDatasetAction ? (
              <Badge>Bu aksiyon tüm veri setine uygulanır</Badge>
            ) : isEmptyGroup(condition) ? (
              <Badge tone="warning">Koşulsuz — tüm satırlar</Badge>
            ) : (
              <Badge tone="brand">{countConditions(condition)} koşul</Badge>
            )}
          </div>

          {isDatasetAction ? (
            <p className="py-3 text-xs text-ink-500">
              Kolon silme, yeniden adlandırma ve tekilleştirme işlemleri satır
              koşulu almaz.
            </p>
          ) : (
            <ConditionTree
              group={condition}
              columns={columns}
              operators={catalog.operators}
              onChange={(next) => onUpdate({ condition: next })}
            />
          )}
        </div>

        {/* --- AKSİYON --- */}
        <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3.5">
          <span className="mb-2.5 block text-xs font-semibold tracking-wide text-brand-700 uppercase">
            Aksiyon
          </span>

          <div className="grid gap-2 sm:grid-cols-2">
            <Select
              value={rule.action.type}
              onChange={(e) =>
                onUpdate({ action: { ...rule.action, type: e.target.value } })
              }
            >
              {catalog.actions.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>

            {action?.needsColumn && (
              <ColumnPicker
                value={rule.action.targetColumn ?? ""}
                columns={columns}
                allowNew
                onChange={(v) =>
                  onUpdate({ action: { ...rule.action, targetColumn: v } })
                }
              />
            )}

            {action?.needsValue && (
              <Input
                value={rule.action.value ?? ""}
                onChange={(e) =>
                  onUpdate({ action: { ...rule.action, value: e.target.value } })
                }
                placeholder={valuePlaceholder(action)}
              />
            )}

            {action?.needsSecondValue && (
              <Input
                value={rule.action.value2 ?? ""}
                onChange={(e) =>
                  onUpdate({ action: { ...rule.action, value2: e.target.value } })
                }
                placeholder={secondValuePlaceholder(action)}
              />
            )}
          </div>

          <p className="mt-2.5 text-xs text-ink-500">
            {describe(rule, action, condition)}
          </p>
        </div>
      </div>
    </li>
  );
}

// ------------------------------------------------------- Sürükle-bırak bağlamı

type DropTarget = { parent: NodePath; index: number };

type DragApi = {
  from: NodePath | null;
  over: DropTarget | null;
  /** Sürükleme sürüyor mu — state değil ref okur, aynı turdaki olaylar da görür. */
  active: () => boolean;
  begin: (path: NodePath) => void;
  hover: (target: DropTarget) => void;
  cancel: () => void;
  commit: () => void;
};

const DragContext = createContext<DragApi | null>(null);

function useDrag(): DragApi {
  const api = useContext(DragContext);
  if (!api) throw new Error("DragContext bulunamadı");
  return api;
}

const samePath = (a: NodePath, b: NodePath) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

// ---------------------------------------------------------------- Koşul ağacı

/** Formül çubuğu + kök grup. Kullanıcı ister yazarak, ister tıklayarak, ister sürükleyerek kurar. */
function ConditionTree({
  group,
  columns,
  operators,
  onChange,
}: {
  group: ConditionGroup;
  columns: string[];
  operators: CatalogOperator[];
  onChange: (group: ConditionGroup) => void;
}) {
  const [from, setFrom] = useState<NodePath | null>(null);
  const [over, setOver] = useState<DropTarget | null>(null);

  // Bırakma anında en güncel değerlere ihtiyaç var; state güncellemesi
  // asenkron olduğu için sürükleme bilgisi ayrıca ref'te tutulur.
  const dragRef = useRef<{ from: NodePath | null; over: DropTarget | null }>({
    from: null,
    over: null,
  });

  const active = useCallback(() => dragRef.current.from !== null, []);

  const begin = useCallback((path: NodePath) => {
    dragRef.current = { from: path, over: null };
    setFrom(path);
    setOver(null);
  }, []);

  const hover = useCallback((target: DropTarget) => {
    dragRef.current.over = target;
    setOver((current) =>
      current && current.index === target.index && samePath(current.parent, target.parent)
        ? current
        : target,
    );
  }, []);

  const cancel = useCallback(() => {
    dragRef.current = { from: null, over: null };
    setFrom(null);
    setOver(null);
  }, []);

  const commit = useCallback(() => {
    const { from: source, over: target } = dragRef.current;
    if (source && target) onChange(moveNode(group, source, target.parent, target.index));
    cancel();
  }, [group, onChange, cancel]);

  const api = useMemo<DragApi>(
    () => ({ from, over, active, begin, hover, cancel, commit }),
    [from, over, active, begin, hover, cancel, commit],
  );

  return (
    <DragContext.Provider value={api}>
      <div className="space-y-3">
        <FormulaBar group={group} onChange={onChange} />
        <GroupEditor
          group={group}
          path={[]}
          depth={0}
          columns={columns}
          operators={operators}
          onChange={onChange}
        />
      </div>
    </DragContext.Provider>
  );
}

/**
 * Ağacın metin karşılığı. Salt okunur değildir: kullanıcı formülü elle yazıp
 * uygulayabilir, ağaç yeniden kurulur.
 */
function FormulaBar({
  group,
  onChange,
}: {
  group: ConditionGroup;
  onChange: (group: ConditionGroup) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rendered = formatFormula(group);
  const explained = explainFormula(group);
  const isDirty = draft !== null && draft !== rendered;

  // Öncelik parantezleri metne bir şey katmıyorsa ikinci satırı göstermeyiz.
  const showExplain = explained !== "" && explained !== rendered;

  function apply() {
    if (draft === null) return;
    const result = parseFormula(draft);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onChange(result.group);
    setDraft(null);
    setError(null);
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="shrink-0 font-mono text-xs text-ink-400">ƒ</span>
        <input
          value={draft ?? rendered}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
            if (e.key === "Escape") {
              setDraft(null);
              setError(null);
            }
          }}
          onBlur={apply}
          spellCheck={false}
          placeholder="sehir = Istanbul VE (yas > 30 VEYA maas < 10000)"
          className={cx(
            "w-full rounded-lg border bg-white px-3 py-1.5 font-mono text-xs text-ink-800",
            "placeholder:text-ink-400 focus:outline-none focus:ring-2",
            error
              ? "border-red-300 focus:border-red-400 focus:ring-red-100"
              : "border-ink-300 focus:border-brand-500 focus:ring-brand-100",
          )}
        />
        {isDirty && (
          <Button size="sm" onClick={apply} className="shrink-0">
            Uygula
          </Button>
        )}
      </div>

      {error ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : showExplain ? (
        <p className="mt-1 font-mono text-xs text-ink-500">
          <span className="font-sans font-medium text-ink-400">anlamı: </span>
          {explained}
        </p>
      ) : (
        <p className="mt-1 text-xs text-ink-400">
          Formülü elle yazabilirsiniz — VE / VEYA, parantez, &gt; &lt; = !=
          contains, in, between, isNull desteklenir.
        </p>
      )}
    </div>
  );
}

/** Bir koşul grubunu ve içindeki alt grupları özyinelemeli olarak çizer. */
function GroupEditor({
  group,
  path,
  depth,
  columns,
  operators,
  onChange,
  onRemove,
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  group: ConditionGroup;
  path: NodePath;
  depth: number;
  columns: string[];
  operators: CatalogOperator[];
  onChange: (group: ConditionGroup) => void;
  onRemove?: () => void;
  onMove?: (direction: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}) {
  const drag = useDrag();
  const style = depthStyle(depth);
  const isRoot = depth === 0;

  // Koşullar ve alt gruplar tek bir sıralı liste gibi ele alınır; böylece yeni
  // eklenen koşul sona gelir ve her öğe taşınabilir.
  const children = orderedChildren(group);
  const count = children.length;

  const state = connectorState(group);
  const runs = andRuns(group);
  // Karışık bir grupta VE ile bağlı ardışık öğeler görünmez bir parantez içindedir.
  const runSizes = runs.reduce<Record<number, number>>((acc, run) => {
    acc[run] = (acc[run] ?? 0) + 1;
    return acc;
  }, {});

  function replaceChild(index: number, child: GroupChild) {
    onChange(withChildren(group, children.map((c, i) => (i === index ? child : c))));
  }

  function removeChild(index: number) {
    onChange(withChildren(group, children.filter((_, i) => i !== index)));
  }

  function moveTo(index: number, direction: -1 | 1) {
    onChange(moveChild(group, index, index + direction));
  }

  function addCondition() {
    onChange(
      withChildren(group, [
        ...children,
        { kind: "condition", condition: emptyCondition(columns[0] ?? "") },
      ]),
    );
  }

  function addSubGroup() {
    // Alt grup, üst gruptan farklı mantıkla açılır — kullanıcının niyeti
    // genelde "bunlardan biri" içinde "şunların hepsi" kurmaktır.
    const seed = emptyConditionGroup(group.logic === "AND" ? "OR" : "AND");
    seed.conditions = [emptyCondition(columns[0] ?? "")];
    onChange(withChildren(group, [...children, { kind: "group", group: seed }]));
  }

  /** Sürüklenen öğenin kendi yerine bırakılması anlamsızdır; çizgi gösterilmez. */
  function dropLineVisible(index: number): boolean {
    const { from, over } = drag;
    if (!from || !over) return false;
    if (!samePath(over.parent, path) || over.index !== index) return false;

    const fromParent = from.slice(0, -1);
    if (samePath(fromParent, path)) {
      const fromIndex = from[from.length - 1];
      if (index === fromIndex || index === fromIndex + 1) return false;
    }
    return true;
  }

  const body = (
    <>
      {/* Grup başlığı: bağlaç durumu + toplu değiştirme + taşı/sil */}
      {(!isRoot || count > 1) && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <LogicToggle
            value={state}
            accent={style.accent}
            disabled={count < 2}
            onChange={(logic) => onChange(setAllConnectors(group, logic))}
          />
          <span className="text-[11px] text-ink-400">
            {count < 2
              ? "tek koşul"
              : state === "MIXED"
                ? "karışık — VE önce bağlar"
                : state === "AND"
                  ? "hepsi sağlanmalı"
                  : "en az biri yeterli"}
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            {onMove && (
              <MoveControls
                onMove={onMove}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                label="Grubu"
              />
            )}
            {onRemove && (
              <Button variant="ghost" size="sm" onClick={onRemove} title="Grubu kaldır">
                ✕
              </Button>
            )}
          </div>
        </div>
      )}

      <div>
        {children.map((child, index) => {
          const inChain = runSizes[runs[index]] > 1 && state === "MIXED";

          return (
            <div key={index}>
              {/* Bir önceki öğeyle arasındaki bağlaç */}
              {index > 0 && (
                <ConnectorRow
                  value={runs[index] === runs[index - 1] ? "AND" : "OR"}
                  onChange={(logic) => onChange(setConnectorAt(group, index, logic))}
                />
              )}

              <DropLine active={dropLineVisible(index)} />

              <DraggableChild
                path={[...path, index]}
                parent={path}
                index={index}
                accent={inChain ? style.rail : undefined}
              >
                {child.kind === "condition" ? (
                  <ConditionRow
                    condition={child.condition}
                    columns={columns}
                    operators={operators}
                    showMove={count > 1}
                    canMoveUp={index > 0}
                    canMoveDown={index < count - 1}
                    onMove={(direction) => moveTo(index, direction)}
                    onChange={(patch) =>
                      replaceChild(index, {
                        kind: "condition",
                        condition: { ...child.condition, ...patch },
                      })
                    }
                    onRemove={() => removeChild(index)}
                  />
                ) : (
                  <GroupEditor
                    group={child.group}
                    path={[...path, index]}
                    depth={depth + 1}
                    columns={columns}
                    operators={operators}
                    onChange={(next) => replaceChild(index, { kind: "group", group: next })}
                    onRemove={() => removeChild(index)}
                    onMove={count > 1 ? (direction) => moveTo(index, direction) : undefined}
                    canMoveUp={index > 0}
                    canMoveDown={index < count - 1}
                  />
                )}
              </DraggableChild>
            </div>
          );
        })}

        {/* Listenin sonuna bırakma alanı */}
        <DropZone parent={path} index={count} active={dropLineVisible(count)} />
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={addCondition}>
          + Koşul
        </Button>
        {depth + 1 < MAX_DEPTH && (
          <Button variant="secondary" size="sm" onClick={addSubGroup}>
            + Alt grup
          </Button>
        )}
      </div>
    </>
  );

  if (isRoot) return <div>{body}</div>;

  // Alt gruplar: solda renkli ray, kutulu ve girintili — parantez görsel karşılığı.
  return (
    <div className="flex gap-2">
      <span className={cx("w-0.5 shrink-0 rounded-full", style.rail)} aria-hidden />
      <div className={cx("flex-1 rounded-lg border p-2.5", style.box)}>{body}</div>
    </div>
  );
}

// ------------------------------------------------------- Sürükleme bileşenleri

/**
 * Sürüklenebilir sarmalayıcı. `draggable` yalnızca tutamağa basıldığında açılır;
 * aksi halde satır içindeki metin kutularında seçim yapmak imkânsız olurdu.
 */
function DraggableChild({
  path,
  parent,
  index,
  accent,
  children,
}: {
  path: NodePath;
  parent: NodePath;
  index: number;
  accent?: string;
  children: ReactNode;
}) {
  const drag = useDrag();
  const [armed, setArmed] = useState(false);

  const isDragging = drag.from !== null && samePath(drag.from, path);

  // Fare tutamağın dışında bırakılırsa `onMouseUp` gelmez; satır sonsuza kadar
  // sürüklenebilir kalır ve iç içe satırlarda yanlış öğe yakalanır. Pencere
  // seviyesindeki bu dinleyici her durumda kilidi açar.
  useEffect(() => {
    if (!armed) return;
    const release = () => setArmed(false);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [armed]);

  return (
    <div
      draggable={armed}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        // Firefox sürüklemeyi başlatmak için veri bekler.
        e.dataTransfer.setData("text/plain", path.join("."));
        drag.begin(path);
      }}
      onDragEnd={(e) => {
        e.stopPropagation();
        setArmed(false);
        drag.cancel();
      }}
      onDragOver={(e) => {
        if (!drag.active()) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        const rect = e.currentTarget.getBoundingClientRect();
        const below = e.clientY > rect.top + rect.height / 2;
        drag.hover({ parent, index: below ? index + 1 : index });
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setArmed(false);
        drag.commit();
      }}
      className={cx(
        "flex items-start gap-1.5 rounded-md transition-opacity",
        isDragging && "opacity-40",
      )}
    >
      <span
        onPointerDown={() => setArmed(true)}
        title="Sürükleyerek taşı"
        aria-hidden
        className={cx(
          "mt-1 grid h-8 w-5 shrink-0 cursor-grab place-items-center rounded",
          "text-sm leading-none text-ink-300 select-none touch-none",
          "hover:bg-ink-100 hover:text-ink-500 active:cursor-grabbing",
          armed && "bg-ink-100 text-ink-600",
        )}
      >
        ⠿
      </span>

      {/* Karışık gruplarda VE zinciri sol kenardaki çizgiyle görünür kılınır. */}
      {accent && <span className={cx("mt-1 w-0.5 shrink-0 self-stretch rounded-full opacity-50", accent)} />}

      <div className="min-w-0 flex-1 py-0.5">{children}</div>
    </div>
  );
}

/** Bırakma noktasını gösteren ince çizgi. */
function DropLine({ active }: { active: boolean }) {
  return (
    <div
      aria-hidden
      className={cx(
        "my-0.5 h-0.5 rounded-full transition-colors",
        active ? "bg-brand-600" : "bg-transparent",
      )}
    />
  );
}

/**
 * Listenin sonundaki bırakma alanı — son sıraya taşımayı mümkün kılar.
 *
 * Sürükleme sırasında görünür olur ama yeri HER ZAMAN ayrılıdır. Yalnızca
 * sürüklerken DOM'a girseydi, tutma anında sayfa aşağı kayar ve kullanıcı
 * tuttuğu satırı imlecin altından kaçırırdı.
 */
function DropZone({
  parent,
  index,
  active,
}: {
  parent: NodePath;
  index: number;
  active: boolean;
}) {
  const drag = useDrag();
  const dragging = drag.from !== null;

  return (
    <div
      aria-hidden
      onDragOver={(e) => {
        if (!drag.active()) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        drag.hover({ parent, index });
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        drag.commit();
      }}
      className={cx(
        "mt-1 h-4 rounded-md border-2 border-dashed transition-colors",
        !dragging
          ? "border-transparent"
          : active
            ? "border-brand-500 bg-brand-50"
            : "border-ink-200",
      )}
    />
  );
}

// ---------------------------------------------------------------- Denetimler

/** İki öğe arasındaki bağlaç. Tıklanınca VE ↔ VEYA arasında geçer. */
function ConnectorRow({
  value,
  onChange,
}: {
  value: Logic;
  onChange: (logic: Logic) => void;
}) {
  const isOr = value === "OR";

  return (
    <div className="flex items-center gap-2 py-0.5 pl-6">
      <button
        type="button"
        onClick={() => onChange(isOr ? "AND" : "OR")}
        title="Bağlacı değiştir"
        className={cx(
          "rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors",
          isOr
            ? "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-200"
            : "border-ink-300 bg-ink-100 text-ink-700 hover:bg-ink-200",
        )}
      >
        {isOr ? "VEYA" : "VE"}
      </button>
      <span className="h-px flex-1 bg-ink-200" aria-hidden />
    </div>
  );
}

/** Grup içindeki sırayı değiştiren yukarı/aşağı çifti. */
function MoveControls({
  onMove,
  canMoveUp,
  canMoveDown,
  label,
}: {
  onMove: (direction: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  label: string;
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={!canMoveUp}
        onClick={() => onMove(-1)}
        title={`${label} yukarı taşı`}
        className="px-1.5"
      >
        ↑
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={!canMoveDown}
        onClick={() => onMove(1)}
        title={`${label} aşağı taşı`}
        className="px-1.5"
      >
        ↓
      </Button>
    </>
  );
}

/** Gruptaki tüm araları birden değiştiren düğme çifti; karışıkta ikisi de sönük. */
function LogicToggle({
  value,
  accent,
  disabled,
  onChange,
}: {
  value: Logic | "MIXED";
  accent: string;
  disabled?: boolean;
  onChange: (logic: Logic) => void;
}) {
  return (
    <div className="inline-flex shrink-0 overflow-hidden rounded-md border border-ink-300 bg-white">
      {(["AND", "OR"] as const).map((logic) => (
        <button
          key={logic}
          type="button"
          disabled={disabled}
          onClick={() => onChange(logic)}
          title={
            value === "MIXED"
              ? `Tüm araları ${logic === "AND" ? "VE" : "VEYA"} yap`
              : undefined
          }
          className={cx(
            "px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed",
            value === logic
              ? cx(accent, "text-white")
              : "text-ink-500 hover:bg-ink-100 disabled:hover:bg-transparent",
          )}
        >
          {logic === "AND" ? "VE" : "VEYA"}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Koşul satırı

function ConditionRow({
  condition,
  columns,
  operators,
  onChange,
  onRemove,
  onMove,
  showMove,
  canMoveUp,
  canMoveDown,
}: {
  condition: Condition;
  columns: string[];
  operators: CatalogOperator[];
  onChange: (patch: Partial<Condition>) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  showMove: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const operator = operators.find((o) => o.value === condition.operator);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ColumnPicker
        value={condition.column}
        columns={columns}
        onChange={(v) => onChange({ column: v })}
        className="min-w-32 flex-1"
      />

      <Select
        value={condition.operator}
        onChange={(e) => onChange({ operator: e.target.value })}
        className="min-w-36 flex-1"
      >
        {operators.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>

      {operator?.needsValue && (
        <Input
          value={condition.value ?? ""}
          onChange={(e) => onChange({ value: e.target.value })}
          placeholder="değer"
          className="min-w-24 flex-1"
        />
      )}

      {operator?.needsSecondValue && (
        <Input
          value={condition.value2 ?? ""}
          onChange={(e) => onChange({ value2: e.target.value })}
          placeholder="üst sınır"
          className="min-w-24 flex-1"
        />
      )}

      <div className="flex items-center gap-0.5">
        {showMove && (
          <MoveControls
            onMove={onMove}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            label="Koşulu"
          />
        )}
        <Button variant="ghost" size="sm" onClick={onRemove} title="Koşulu kaldır">
          ✕
        </Button>
      </div>
    </div>
  );
}

/** Mevcut kolonlardan seçim yapılır; aksiyonlar için yeni kolon adı da yazılabilir. */
function ColumnPicker({
  value,
  columns,
  onChange,
  allowNew = false,
  className,
}: {
  value: string;
  columns: string[];
  onChange: (value: string) => void;
  allowNew?: boolean;
  className?: string;
}) {
  const listId = useId();

  if (!allowNew) {
    return (
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={className}
      >
        <option value="">Kolon seçin…</option>
        {columns.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
        {/* Formülle yazılan kolon listede yoksa seçim kaybolmasın. */}
        {value && !columns.includes(value) && <option value={value}>{value}</option>}
      </Select>
    );
  }

  // datalist sayesinde hem seçim hem serbest yazım (yeni kolon) mümkün.
  return (
    <>
      <Input
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Kolon (yeni de olabilir)"
        className={className}
      />
      <datalist id={listId}>
        {columns.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  );
}

// ---------------------------------------------------------------- Yardımcılar

function valuePlaceholder(action: CatalogAction): string {
  switch (action.value) {
    case "multiply":
      return "çarpan (örn. 1.1)";
    case "divide":
      return "bölen";
    case "add":
    case "subtract":
      return "sayı";
    case "round":
      return "ondalık basamak (örn. 2)";
    case "replace":
      return "aranan metin";
    case "castDate":
      return "biçim (örn. yyyy-MM-dd)";
    case "renameColumn":
    case "copyColumn":
      return "—";
    default:
      return "atanacak değer";
  }
}

function secondValuePlaceholder(action: CatalogAction): string {
  switch (action.value) {
    case "replace":
      return "yerine yazılacak";
    case "renameColumn":
      return "yeni kolon adı";
    case "copyColumn":
      return "hedef kolon adı";
    default:
      return "";
  }
}

/** Kuralın ne yapacağını düz Türkçe cümleyle özetler. */
function describe(
  rule: Rule,
  action: CatalogAction | undefined,
  condition: ConditionGroup,
): string {
  const label = action?.label ?? rule.action.type;
  const column = rule.action.targetColumn || "seçilen kolon";
  const value = rule.action.value ? `"${rule.action.value}"` : "";

  const target =
    action?.scope === "dataset"
      ? "Tüm veri setinde"
      : isEmptyGroup(condition)
        ? "Tüm satırlarda"
        : "Koşulu sağlayan satırlarda";

  if (rule.action.type === "deleteRow") return `${target} satır silinir.`;
  if (rule.action.type === "keepRow")
    return "Yalnızca koşulu sağlayan satırlar tutulur, kalanlar elenir.";

  return `${target} "${column}" kolonuna ${label.toLowerCase()} ${value} uygulanır.`;
}
