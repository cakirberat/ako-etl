"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import type {
  PagedData,
  ProcessResult,
  Rule,
  RuleCatalog,
  RulePreset,
  RuleSuggestion,
} from "@/lib/types";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
  Spinner,
  cx,
} from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { RuleBuilder, emptyRule } from "@/components/RuleBuilder";
import { ExecutionReport } from "@/components/ExecutionReport";
import { SuggestionsPanel } from "@/components/SuggestionsPanel";

/**
 * Kural Stüdyosu — projenin ana ekranı.
 *
 * Akış üç adımdır: kural kur → önizle → çalıştır ve kaydet. Çalıştırma düğmeleri
 * sayfanın altında sabit bir çubukta durur; kural zinciri uzadığında kullanıcının
 * her seferinde başa dönmesi gerekmez.
 */

const ONBOARDING_KEY = "dataflow.kural-studyosu.rehber-gizli";

/**
 * Rehberin gizlenip gizlenmediği tarayıcıda saklanır. `useSyncExternalStore` ile
 * okunur: sunucuda "gizli" varsayılır, böylece ilk çizimde titreme olmaz.
 */
const guideStore = {
  listeners: new Set<() => void>(),
  subscribe(listener: () => void) {
    guideStore.listeners.add(listener);
    return () => {
      guideStore.listeners.delete(listener);
    };
  },
  isHidden: () => window.localStorage.getItem(ONBOARDING_KEY) === "1",
  hide() {
    window.localStorage.setItem(ONBOARDING_KEY, "1");
    guideStore.listeners.forEach((listener) => listener());
  },
};

export function Workspace({ fileId }: { fileId: number }) {
  const [source, setSource] = useState<PagedData | null>(null);
  const [catalog, setCatalog] = useState<RuleCatalog | null>(null);
  const [presets, setPresets] = useState<RulePreset[]>([]);
  const [presetId, setPresetId] = useState("");

  const [rules, setRules] = useState<Rule[]>([]);
  const [name, setName] = useState("");
  const [result, setResult] = useState<ProcessResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"source" | "result">("source");
  const [savingPreset, setSavingPreset] = useState(false);

  // Kural kurma modu: "elle" = sıfırdan kendin kur; "otomatik" = sistemin önerileri.
  const [mode, setMode] = useState<"elle" | "otomatik">("elle");
  const [suggestions, setSuggestions] = useState<RuleSuggestion[] | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Rehber yalnızca ilk kullanımda görünür; kapatıldığında bir daha açılmaz.
  const guideHidden = useSyncExternalStore(
    guideStore.subscribe,
    guideStore.isHidden,
    () => true,
  );

  useEffect(() => {
    Promise.all([
      api.get<PagedData>(`/data/files/${fileId}?page=1&pageSize=200`),
      api.get<RuleCatalog>("/rules/catalog"),
      api.get<RulePreset[]>("/rules/presets"),
    ])
      .then(([data, cat, pre]) => {
        setSource(data);
        setCatalog(cat);
        setPresets(pre);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [fileId]);

  // Belirli bir kural listesini çalıştırır. Verilmezse mevcut zinciri kullanır.
  const run = useCallback(
    async (dryRun: boolean, override?: Rule[]) => {
      const toRun = override ?? rules;
      if (toRun.length === 0) {
        setError("Çalıştırmak için en az bir kural tanımlayın.");
        return;
      }

      setRunning(true);
      setError(null);
      setNotice(null);

      try {
        const data = await api.post<ProcessResult>("/data/process", {
          fileId,
          name: name || undefined,
          dryRun,
          // Sıra numaraları listedeki konuma göre yeniden yazılır.
          rules: toRun.map((r, i) => ({ ...r, order: i + 1 })),
        });

        setResult(data);
        setTab("result");
        setNotice(
          dryRun
            ? "Önizleme oluşturuldu — bu sonuç henüz kaydedilmedi."
            : "İşlenmiş veri kaydedildi. İşlem geçmişinden erişebilirsiniz.",
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "İşlem başarısız.");
      } finally {
        setRunning(false);
      }
    },
    [fileId, name, rules],
  );

  // Sistemden otomatik temizlik önerilerini çeker.
  const loadSuggestions = useCallback(async () => {
    setLoadingSuggestions(true);
    setError(null);
    try {
      const data = await api.get<RuleSuggestion[]>(
        `/data/files/${fileId}/suggestions`,
      );
      setSuggestions(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Öneriler alınamadı.");
    } finally {
      setLoadingSuggestions(false);
    }
  }, [fileId]);

  // Önerilen kuralları mevcut zincire ekler (elle kurulanlarla harmanlanır).
  function addRules(incoming: Rule[]) {
    setRules((prev) => {
      const merged = [...prev, ...incoming];
      return merged.map((r, i) => ({ ...r, order: i + 1 }));
    });
    setNotice(
      `${incoming.length} kural zincire eklendi. Düzenleyip "Önizle" ile sonucu görebilirsin.`,
    );
  }

  // "Uygula ve kaydet": önerileri zincire ekler VE hemen çalıştırıp kaydeder.
  function applyAll(incoming: Rule[]) {
    const merged = [...rules, ...incoming].map((r, i) => ({ ...r, order: i + 1 }));
    setRules(merged);
    void run(false, merged);
  }

  function switchMode(next: "elle" | "otomatik") {
    setMode(next);
    if (next === "otomatik" && suggestions === null && !loadingSuggestions) {
      void loadSuggestions();
    }
  }

  function applyPreset(id: string) {
    setPresetId(id);
    const preset = presets.find((p) => String(p.id) === id);
    if (!preset) return;

    setRules(preset.rules.map((r, i) => ({ ...r, order: i + 1 })));
    setName(preset.name);
    setNotice(`"${preset.name}" şablonu yüklendi — düzenleyebilirsiniz.`);
  }

  /** Mevcut kural zincirini yeniden kullanılabilir bir şablon olarak kaydeder. */
  async function savePreset(presetName: string, description: string) {
    setSaving(true);
    setError(null);
    try {
      await api.post<number>("/rules/presets", {
        name: presetName,
        description: description || undefined,
        category: "genel",
        rules: rules.map((r, i) => ({ ...r, order: i + 1 })),
      });

      const fresh = await api.get<RulePreset[]>("/rules/presets");
      setPresets(fresh);
      setPresetId(String(fresh.find((p) => p.name === presetName)?.id ?? ""));
      setSavingPreset(false);
      setNotice(
        `"${presetName}" şablon olarak kaydedildi — diğer veri setlerinde de kullanabilirsiniz.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Şablon kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function deletePreset() {
    const preset = presets.find((p) => String(p.id) === presetId);
    if (!preset || preset.isSystemPreset) return;

    setError(null);
    try {
      await api.delete(`/rules/presets/${preset.id}`);
      setPresets((list) => list.filter((p) => p.id !== preset.id));
      setPresetId("");
      setNotice(`"${preset.name}" şablonu silindi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Şablon silinemedi.");
    }
  }

  if (loading) return <Spinner label="Veri seti yükleniyor…" />;
  if (error && !source) return <Alert tone="error">{error}</Alert>;
  if (!source || !catalog) return null;

  // Kural motorunun ürettiği yeni kolonlar tabloda vurgulanır.
  const newColumns =
    result?.columns.filter((c) => !source.columns.includes(c)) ?? [];

  const activeRules = rules.filter((r) => r.enabled).length;
  const selectedPreset = presets.find((p) => String(p.id) === presetId);
  const showGuide = !guideHidden && rules.length === 0 && !result;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/panel/veri-setleri"
            className="text-xs text-ink-500 hover:text-brand-600 hover:underline"
          >
            ← Veri setleri
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-ink-900">
            Kural Stüdyosu
          </h1>
          <p className="mt-0.5 text-sm text-ink-500">
            {formatNumber(source.totalRows)} satır · {source.columns.length}{" "}
            kolon
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={presetId}
            onChange={(e) => applyPreset(e.target.value)}
            className="w-auto"
            aria-label="Kayıtlı şablon"
          >
            <option value="">Kayıtlı şablon yükle…</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.isSystemPreset ? " (sistem)" : ""}
              </option>
            ))}
          </Select>

          {selectedPreset && !selectedPreset.isSystemPreset && (
            <Button
              variant="danger"
              size="sm"
              onClick={deletePreset}
              title="Bu şablonu sil"
            >
              Şablonu sil
            </Button>
          )}
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone={result?.dryRun ? "info" : "success"}>{notice}</Alert>}

      {/* --- İlk kullanım rehberi --- */}
      {showGuide && (
        <GettingStarted
          onManual={() => {
            switchMode("elle");
            setRules([emptyRule(1)]);
          }}
          onAuto={() => switchMode("otomatik")}
          onDismiss={guideStore.hide}
        />
      )}

      {/* --- Mod seçici: Elle mi, Otomatik mi? --- */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-ink-300 bg-white p-1">
          {(
            [
              ["elle", "✍️ Elle kural kur"],
              ["otomatik", "🪄 Otomatik öneriler"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => switchMode(value)}
              className={cx(
                "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
                mode === value
                  ? "bg-brand-600 text-white"
                  : "text-ink-600 hover:text-ink-900",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-500">
          {mode === "elle"
            ? "Koşulu ve aksiyonu kendiniz belirlersiniz."
            : "Sistem veriyi inceleyip hazır temizlik kuralları önerir; seçtiklerinizi zincire ekler."}
        </p>
      </div>

      {/* --- Otomatik mod: sistemin önerileri --- */}
      {mode === "otomatik" &&
        (loadingSuggestions ? (
          <Card>
            <div className="px-5 py-8">
              <Spinner label="Sistem veriyi inceliyor…" />
            </div>
          </Card>
        ) : suggestions ? (
          <SuggestionsPanel
            suggestions={suggestions}
            onAdd={addRules}
            onApplyAll={applyAll}
            running={running}
          />
        ) : null)}

      {/* --- Kural kurgusu (her iki modda da görünür; otomatik öneriler buraya eklenir) --- */}
      <Card>
        <CardHeader
          title="Kural Zinciri"
          description="Kurallar yukarıdan aşağıya sırayla çalışır — her kural bir öncekinin çıktısı üzerinde işlem yapar."
          action={
            <div className="flex items-center gap-2">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="İşlem adı (isteğe bağlı)"
                className="w-56"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setRules((r) => [...r, emptyRule(r.length + 1)])}
              >
                + Kural ekle
              </Button>
            </div>
          }
        />

        <RuleBuilder
          rules={rules}
          columns={source.columns}
          catalog={catalog}
          onChange={setRules}
        />

        {rules.length > 0 && (
          <div className="flex items-center justify-between border-t border-ink-200 bg-ink-50 px-5 py-3">
            <p className="text-xs text-ink-500">
              {activeRules} aktif kural / {rules.length} toplam
            </p>
            <Button variant="ghost" size="sm" onClick={() => setRules([])}>
              Tümünü temizle
            </Button>
          </div>
        )}
      </Card>

      {/* --- Sonuç --- */}
      {result && <ExecutionReport result={result} />}

      {/* --- Veri görünümü --- */}
      <Card>
        <CardHeader
          title="Veri"
          description={
            tab === "source"
              ? "Yüklenen ham veri — hiçbir kural uygulanmamış hali."
              : "Kural zincirinden geçmiş sonuç."
          }
          action={
            <div className="flex items-center gap-2">
              {result?.processedDatasetId && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    api.download(
                      `/data/processed/${result.processedDatasetId}/export`,
                      `${result.name || "dataflow"}.csv`,
                    )
                  }
                >
                  CSV indir
                </Button>
              )}
              <div className="inline-flex rounded-lg border border-ink-300 bg-white p-0.5">
                {(
                  [
                    ["source", `Ham (${formatNumber(source.totalRows)})`],
                    [
                      "result",
                      result
                        ? `Sonuç (${formatNumber(result.rowsAfter)})`
                        : "Sonuç",
                    ],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => setTab(value)}
                    disabled={value === "result" && !result}
                    className={cx(
                      "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                      tab === value
                        ? "bg-ink-800 text-white"
                        : "text-ink-600 hover:text-ink-900 disabled:text-ink-300",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          }
        />

        {tab === "source" ? (
          <DataTable columns={source.columns} rows={source.rows} />
        ) : result ? (
          <DataTable
            columns={result.columns}
            rows={result.rows}
            highlightColumns={newColumns}
          />
        ) : null}

        {tab === "result" && newColumns.length > 0 && (
          <div className="border-t border-ink-200 bg-brand-50/50 px-5 py-2.5">
            <span className="text-xs text-brand-700">
              Kural motorunun eklediği yeni kolonlar:{" "}
              {newColumns.map((c) => (
                <Badge key={c} tone="brand">
                  {c}
                </Badge>
              ))}
            </span>
          </div>
        )}
      </Card>

      {/* --- Sabit aksiyon çubuğu: sayfanın neresinde olursanız olun erişilebilir --- */}
      <ActionBar
        ruleCount={rules.length}
        activeCount={activeRules}
        running={running}
        onPreview={() => run(true)}
        onRun={() => run(false)}
        onSavePreset={() => setSavingPreset(true)}
      />

      {savingPreset && (
        <SavePresetDialog
          defaultName={name}
          ruleCount={rules.length}
          saving={saving}
          onCancel={() => setSavingPreset(false)}
          onSave={savePreset}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Aksiyon çubuğu

/**
 * Sayfanın altına yapışan çalıştırma çubuğu. Kural zinciri uzadıkça düğmeler
 * ekranın dışında kalmasın diye buradadır — kullanıcı her çalıştırmada başa
 * dönmek zorunda kalmaz.
 */
function ActionBar({
  ruleCount,
  activeCount,
  running,
  onPreview,
  onRun,
  onSavePreset,
}: {
  ruleCount: number;
  activeCount: number;
  running: boolean;
  onPreview: () => void;
  onRun: () => void;
  onSavePreset: () => void;
}) {
  const empty = ruleCount === 0;

  return (
    <div className="df-no-print sticky bottom-0 z-20 -mx-6 -mb-6 mt-2 border-t border-ink-200 bg-white/95 px-6 py-3 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-800">
            {empty
              ? "Henüz kural yok"
              : `${activeCount} aktif kural${
                  ruleCount > activeCount ? ` · ${ruleCount - activeCount} devre dışı` : ""
                }`}
          </p>
          <p className="text-xs text-ink-500">
            {empty
              ? "Başlamak için “+ Kural ekle” deyin ya da otomatik önerileri açın."
              : "Önizle veriyi değiştirmez; Çalıştır ve kaydet sonucu işlem geçmişine yazar."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            onClick={onSavePreset}
            disabled={empty || running}
            title="Bu kural zincirini şablon olarak kaydet"
          >
            Şablon olarak kaydet
          </Button>
          <Button variant="secondary" onClick={onPreview} disabled={empty || running}>
            {running ? "Çalışıyor…" : "Önizle"}
          </Button>
          <Button onClick={onRun} disabled={empty || running}>
            Çalıştır ve kaydet
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Şablon kaydetme

function SavePresetDialog({
  defaultName,
  ruleCount,
  saving,
  onCancel,
  onSave,
}: {
  defaultName: string;
  ruleCount: number;
  saving: boolean;
  onCancel: () => void;
  onSave: (name: string, description: string) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");

  const valid = name.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-ink-900/40 p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl border border-ink-200 bg-white shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-ink-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-ink-900">
            Kural zincirini şablon olarak kaydet
          </h2>
          <p className="mt-0.5 text-xs text-ink-500">
            {ruleCount} kural kaydedilecek. Şablonu daha sonra başka veri
            setlerinde tek tıkla yükleyebilirsiniz.
          </p>
        </div>

        <div className="space-y-3 px-5 py-4">
          <Field label="Şablon adı">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid) onSave(name.trim(), description.trim());
                if (e.key === "Escape") onCancel();
              }}
              placeholder="örn. Sipariş verisi temizliği"
              autoFocus
            />
          </Field>

          <Field label="Açıklama" hint="İsteğe bağlı — şablonun ne yaptığını kısaca yazın.">
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="örn. Boş şehirleri doldurur, tutarı sayıya çevirir"
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-ink-200 px-5 py-3">
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            İptal
          </Button>
          <Button
            onClick={() => onSave(name.trim(), description.trim())}
            disabled={!valid || saving}
          >
            {saving ? "Kaydediliyor…" : "Kaydet"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- İlk kullanım

/** Ekranı ilk kez açan için üç adımlık kısa yönlendirme. */
function GettingStarted({
  onManual,
  onAuto,
  onDismiss,
}: {
  onManual: () => void;
  onAuto: () => void;
  onDismiss: () => void;
}) {
  const steps = [
    {
      title: "Kural kur",
      body: "Bir koşul (örn. Şehir boşsa) ve bir aksiyon (örn. “Bilinmiyor” yaz) seçin. Ya da sistemin önerilerini kullanın.",
    },
    {
      title: "Önizle",
      body: "Sonucu ve kaç satırın etkilendiğini görün. Bu adımda hiçbir şey kaydedilmez, veriniz değişmez.",
    },
    {
      title: "Çalıştır ve kaydet",
      body: "Sonuç işlem geçmişine kaydedilir; CSV olarak indirebilir, kural setini şablon yapabilirsiniz.",
    },
  ];

  return (
    <Card className="border-brand-200 bg-brand-50/40">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-sm font-semibold text-ink-900">
            Nasıl çalışır?
          </h2>
          <p className="mt-0.5 text-xs text-ink-500">
            Ham veriniz hiçbir zaman değişmez — her çalıştırma ayrı bir sonuç
            olarak kaydedilir.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDismiss} title="Bir daha gösterme">
          Anladım
        </Button>
      </div>

      <ol className="grid gap-3 px-5 py-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-2.5">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-600 text-xs font-semibold text-white">
              {index + 1}
            </span>
            <div>
              <p className="text-sm font-medium text-ink-800">{step.title}</p>
              <p className="mt-0.5 text-xs text-ink-500">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2 border-t border-brand-200 px-5 py-3">
        <Button size="sm" onClick={onManual}>
          İlk kuralı ekle
        </Button>
        <Button size="sm" variant="secondary" onClick={onAuto}>
          Otomatik önerileri getir
        </Button>
      </div>
    </Card>
  );
}
