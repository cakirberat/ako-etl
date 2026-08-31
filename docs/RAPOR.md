# DataFlow — Proje Raporu

**Veri Dönüşüm ve Kural Motoru Platformu**

| | |
| --- | --- |
| **Proje adı** | DataFlow |
| **Depo** | AKO-Staj-Proje-1 |
| **Rapor tarihi** | 31 Ağustos 2026 |
| **Ekip** | 6 kişi · 3 ikili ekip (Arayüz · Çekirdek · Motor) |
| **Süre** | 6 hafta |
| **Teknolojiler** | .NET 9 Web API · Next.js 16 · React 19 · TypeScript · EF Core 9 · SQLite · Tailwind CSS 4 |

---

## İçindekiler

1. [Yönetici özeti](#1--yönetici-özeti)
2. [Problem tanımı](#2--problem-tanımı)
3. [Amaç ve kapsam](#3--amaç-ve-kapsam)
4. [Gereksinimler](#4--gereksinimler)
5. [Teknoloji seçimleri ve gerekçeleri](#5--teknoloji-seçimleri-ve-gerekçeleri)
6. [Sistem mimarisi](#6--sistem-mimarisi)
7. [Veri modeli](#7--veri-modeli)
8. [Backend — katman katman anlatım](#8--backend--katman-katman-anlatım)
9. [Frontend — katman katman anlatım](#9--frontend--katman-katman-anlatım)
10. [API sözleşmesi](#10--api-sözleşmesi)
11. [Kural modeli referansı](#11--kural-modeli-referansı)
12. [Güvenlik](#12--güvenlik)
13. [Uçtan uca örnek senaryo](#13--uçtan-uca-örnek-senaryo)
14. [Test ve doğrulama](#14--test-ve-doğrulama)
15. [Kurulum ve çalıştırma](#15--kurulum-ve-çalıştırma)
16. [Tasarım kararları ve ödünler](#16--tasarım-kararları-ve-ödünler)
17. [Bilinen sınırlamalar ve gelecek çalışmalar](#17--bilinen-sınırlamalar-ve-gelecek-çalışmalar)
18. [Proje yönetimi](#18--proje-yönetimi)
19. [Sonuç](#19--sonuç)
20. [Ekler](#20--ekler)

---

## 1 · Yönetici özeti

**DataFlow**, kurumlara farklı kaynaklardan gelen **bozuk ve tutarsız veri
setlerini** (CSV, Excel, JSON veya doğrudan API gövdesi) sisteme alan; verinin
"ne kadar bozuk" olduğunu otomatik ölçen; ve kullanıcının **hiç kod yazmadan
arayüzden tanımladığı sıralı kurallarla** bu veriyi temizleyip dönüştüren tam
yığın (full-stack) bir web uygulamasıdır.

Sistemin ayırt edici üç özelliği vardır:

1. **Şemasız veri kabulü.** Yüklenen dosyanın kolon yapısı önceden bilinmez.
   Sistem kolonları çalışma zamanında öğrenir; hiçbir dosya için önceden tablo
   tanımlamak gerekmez.
2. **Kullanıcı tanımlı kural motoru.** 20 koşul operatörü ve 25 dönüşüm
   aksiyonu, iç içe VE/VEYA grupları ile birleştirilerek sıralı bir işlem
   hattı (pipeline) oluşturur. Bir kuralın çıktısı bir sonraki kuralın
   girdisidir.
3. **Tam izlenebilirlik.** Ham veri hiçbir zaman değiştirilmez. Her çalıştırma
   yeni bir kayıt üretir ve her kuralın kaç satırı eşleştirdiği, kaç hücreyi
   değiştirdiği, kaç milisaniye sürdüğü ayrı ayrı raporlanır.

**Sayılarla proje:**

| Ölçüt | Değer |
| --- | --- |
| Backend kaynak kodu | ~3.600 satır C# (migration dosyaları hariç) |
| Frontend kaynak kodu | ~5.400 satır TypeScript / TSX |
| Katman sayısı (backend) | 3 (API · Business · DataAccess) |
| API uç noktası | 17 (+ servis bilgi ucu) |
| Veritabanı tablosu | 5 |
| Koşul operatörü | 20 |
| Dönüşüm aksiyonu | 25 |
| Desteklenen dosya formatı | 4 (`.csv`, `.xlsx`, `.xls`, `.json`) + API gövdesi |
| Örnek (bilerek bozulmuş) veri seti | 7 dosya, 1.500+ satır |

---

## 2 · Problem tanımı

Kurumlarda veri nadiren temiz gelir. Aynı bilgi, onu üreten departmana göre
farklı biçimlerde ifade edilir:

| Sorun türü | Gerçek hayattan örnek |
| --- | --- |
| **Format çeşitliliği** | Muhasebe Excel, İK JSON, saha ekibi CSV gönderir. |
| **Yazım tutarsızlığı** | `İSTANBUL` / `istanbul` / `Istanbul` / ` Istanbul ` aynı şehirdir. |
| **Eksik veri gösterimi** | Boşluk, `-`, `n/a`, `null`, `yok`, `bilinmiyor` — hepsi "veri yok" demektir. |
| **Metne dönmüş sayı** | `"1.250,50 TL"`, `"%12"`, `"3 500"` — matematiksel işlem yapılamaz. |
| **Tarih biçimi karmaşası** | `2025-01-03` ile `03.01.2025` aynı gündür. |
| **Tekrarlanan kayıt** | Aynı müşteri iki kez girilmiştir. |
| **Tamamen boş kolon** | Dosyada var, ama hiçbir satırda değer yok. |

Bu sorunların bugünkü çözümü genellikle **Excel'de elle temizlik**tir. Bu
yaklaşımın üç maliyeti vardır:

- **Zaman.** Analist mesaisinin büyük kısmı analiz yapmaya değil, veriyi
  temizlemeye gider.
- **Tekrarlanamazlık.** Aynı dosya bir ay sonra tekrar geldiğinde temizlik
  işlemi sıfırdan yapılır; geçen sefer ne yapıldığı hatırlanmaz.
- **İz bırakmama.** Hangi hücrenin neden değiştiği kayıt altında değildir.
  Denetim (audit) sorularına cevap verilemez.

---

## 3 · Amaç ve kapsam

### 3.1 Amaç

Veri temizleme işini üç adıma indirgeyen, **tekrarlanabilir** ve **izlenebilir**
bir platform kurmak:

> **Yükle → Gör → Kurala bağla**

### 3.2 Kapsam içi

- Dosya yükleme (CSV / XLSX / XLS / JSON) ve API gövdesiyle veri gönderme
- Yükleme anında otomatik veri kalitesi profili çıkarma
- Veri setini inceleyip otomatik temizlik kuralları önerme
- Arayüzden kod yazmadan koşul → aksiyon kuralları kurma (iç içe VE/VEYA)
- Kuralları sırayla çalıştırma, adım adım yürütme raporu üretme
- Kuru çalıştırma (dry-run) ile sonucu kaydetmeden önizleme
- Sonucu kaydetme, işlem geçmişini görüntüleme, CSV olarak dışa aktarma
- Yeniden kullanılabilir kural şablonları (preset) kaydetme
- JWT tabanlı kimlik doğrulama ve kullanıcı bazlı veri yalıtımı
- Denetim kaydı (audit log)

### 3.3 Kapsam dışı (bilinçli olarak)

- Çok kiracılı (multi-tenant) kurumsal yapı ve rol bazlı detaylı yetkilendirme
- Zamanlanmış / otomatik veri akışları (scheduler, ETL orkestrasyonu)
- 25 MB üzeri, bellek dışı (out-of-core) işlenmesi gereken veri setleri
- Veri kaynağı olarak doğrudan veritabanı bağlantısı
- Grafik/görselleştirme ve raporlama panosu

---

## 4 · Gereksinimler

### 4.1 Fonksiyonel gereksinimler

| Kod | Gereksinim | Karşılandığı yer |
| --- | --- | --- |
| FR-01 | Kullanıcı kayıt olabilmeli ve giriş yapabilmeli | `AuthController`, `AuthService` |
| FR-02 | Kullanıcı yalnızca kendi veri setlerini görebilmeli | `BaseApiController.CurrentUserId` filtresi |
| FR-03 | Sistem CSV, XLSX, XLS ve JSON dosyalarını okuyabilmeli | `FileParserFactory` + 3 parser |
| FR-04 | Sistem doğrudan JSON gövdesiyle veri kabul edebilmeli | `POST /api/data/push` |
| FR-05 | Yükleme sonrası veri kalitesi raporu üretilmeli | `DataQualityAnalyzer` |
| FR-06 | Sistem otomatik temizlik kuralları önerebilmeli | `RuleSuggester` |
| FR-07 | Kullanıcı arayüzden koşul → aksiyon kuralları kurabilmeli | `RuleBuilder` bileşeni |
| FR-08 | Koşullar iç içe VE/VEYA gruplarıyla birleşebilmeli | `ConditionGroupDto`, `ConditionEvaluator` |
| FR-09 | Kurallar sırayla çalışmalı, çıktı bir sonrakine girdi olmalı | `RuleEngine` |
| FR-10 | Her kural için adım raporu üretilmeli | `RuleExecutionLogDto` |
| FR-11 | Kullanıcı sonucu kaydetmeden önizleyebilmeli | `dryRun: true` |
| FR-12 | İşlem geçmişi saklanmalı ve görüntülenebilmeli | `ProcessedDataset`, `/panel/gecmis` |
| FR-13 | Temizlenmiş veri CSV olarak indirilebilmeli | `ExportCsvAsync` |
| FR-14 | Kural setleri şablon olarak kaydedilip tekrar uygulanabilmeli | `RulePreset`, `RulesController` |
| FR-15 | Kritik işlemler denetim kaydına yazılmalı | `AuditService` |

### 4.2 Fonksiyonel olmayan gereksinimler

| Kod | Gereksinim | Karşılanma biçimi |
| --- | --- | --- |
| NFR-01 | **Güvenlik** — token tarayıcı JavaScript'ine inmemeli | HttpOnly çerez + BFF vekil deseni |
| NFR-02 | **Güvenlik** — şifreler geri döndürülemez saklanmalı | BCrypt hash |
| NFR-03 | **Dayanıklılık** — bozuk bir kural tüm işlemi çökertmemeli | Kural bazlı `try/catch`, adım atlanır ve raporlanır |
| NFR-04 | **Dayanıklılık** — bozuk satırlı dosya okunabilmeli | CsvHelper toleranslı yapılandırması |
| NFR-05 | **Genişletilebilirlik** — yeni format eklemek mevcut kodu değiştirmemeli | Factory Pattern + `IFileParser` |
| NFR-06 | **Genişletilebilirlik** — yeni aksiyon arayüz değişikliği gerektirmemeli | `GET /api/rules/catalog` ile dinamik sihirbaz |
| NFR-07 | **Kurulabilirlik** — veritabanı kurulumu gerektirmemeli | SQLite, tek dosya, açılışta otomatik migration |
| NFR-08 | **Performans** — 500 satırlık set anlık işlenmeli | Bellek içi işleme; ölçülen süre tek haneli ms |
| NFR-09 | **Kaynak koruma** — büyük dosya sunucuyu boğmamalı | 25 MB sınırı (yapılandırılabilir) |
| NFR-10 | **Uluslararasılaştırma** — Türkçe karakterler bozulmamalı | UTF-8 BOM'lu CSV çıktısı, `tr-TR` kültürüyle harf dönüşümü |

---

## 5 · Teknoloji seçimleri ve gerekçeleri

| Katman | Teknoloji | Neden seçildi |
| --- | --- | --- |
| Sunum | **Next.js 16 (App Router)** | Sunucu bileşenleri sayesinde token sunucuda kalır; route handler'lar BFF (Backend For Frontend) vekili olarak kullanılabilir. |
| Sunum | **React 19 + TypeScript** | Kural sihirbazı gibi durum yoğun bir arayüz için bileşen modeli; TypeScript API sözleşmesini derleme zamanında doğrular. |
| Sunum | **Tailwind CSS 4** | Tasarım sistemini tek dosyada (`components/ui.tsx`) toplayıp tutarlılık sağlamak. |
| Uygulama | **.NET 9 Web API** | Güçlü tip sistemi, olgun DI konteyneri, yerleşik JWT desteği; kural motoru gibi CPU yoğun bir bileşen için yüksek başarım. |
| Veri erişimi | **EF Core 9 (Code-First)** | Şema kod tarafında versiyonlanır; migration ile her geliştirici aynı yapıyı yerelde üretir. |
| Veritabanı | **SQLite** | Kurulum gerektirmez, tek dosyadır, `.gitignore` kapsamındadır. Sunum ve staj ortamı için sürtünmesiz. Provider değişimi tek satırlık bir değişikliktir. |
| Kimlik | **JWT (HmacSha256)** | Durumsuz (stateless) doğrulama; API'nin oturum durumu tutmasına gerek kalmaz. |
| Şifreleme | **BCrypt.Net-Next** | Uyarlanabilir maliyetli, tuzlamayı kendi yöneten endüstri standardı. |
| CSV | **CsvHelper 33** | Bozuk satır toleransı, özelleştirilebilir ayırıcı ve kaçış davranışı. |
| Excel | **ExcelDataReader 3.9** | Akış (stream) tabanlı okuma — dosyanın tamamını nesne modeli olarak belleğe açmaz. |
| API dokümanı | **Swashbuckle (Swagger)** | Ekipler arası sözleşmenin canlı ve denenebilir hali. |

---

## 6 · Sistem mimarisi

### 6.1 Katmanlı görünüm

```
┌───────────────────────────────────────────────────────────────┐
│  SUNUM KATMANI — Next.js 16 (localhost:3000)                  │
│  Sayfalar · Kural stüdyosu · Veri tabloları · Kalite paneli   │
│  proxy.ts (route protection) · Route Handler'lar (BFF vekil)  │
└──────────────────────────────┬────────────────────────────────┘
                               │  HTTP + HttpOnly çerez
                               │  (token tarayıcı JS'ine hiç inmez)
┌──────────────────────────────▼────────────────────────────────┐
│  UYGULAMA KATMANI — .NET 9 Web API (localhost:5080)           │
│                                                                │
│  DataFlow.API        Controller · JWT · Swagger · Hata mw.    │
│  DataFlow.Business   Parser fabrikası · Kural motoru ·        │
│                      Kalite analizörü · Öneri motoru · Servis │
│  DataFlow.DataAccess EF Core · Entity · Migration             │
└──────────────────────────────┬────────────────────────────────┘
                               │  EF Core
┌──────────────────────────────▼────────────────────────────────┐
│  VERİ KATMANI — SQLite (dataflow.db)                          │
│  Users · UploadedFiles · ProcessedDatasets ·                  │
│  RulePresets · AuditLogs                                      │
└───────────────────────────────────────────────────────────────┘
```

**Bağımlılık yönü tek yönlüdür:** `API → Business → DataAccess`

- `DataAccess`, `Business`'ı **tanımaz**.
- `Business`, `API`'yi **tanımaz** — yani ASP.NET Core'a bağımlı değildir.

Bu ayrım pratikte şu anlama gelir: kural motoru, kalite analizörü ve parser'lar
bir web sunucusu olmadan, düz bir konsol uygulamasında ya da birim testinde
çalıştırılabilir. Web çatısı bir **teslimat detayıdır**, iş mantığının parçası
değildir.

### 6.2 Proje dizin yapısı

```
DataFlow/
├─ backend/
│  ├─ DataFlow.sln
│  └─ src/
│     ├─ DataFlow.API/                 # Sunum ucu (HTTP)
│     │  ├─ Controllers/               # Auth · Data · Rules · Base
│     │  ├─ Extensions/                # ServiceRegistration (DI kayıtları)
│     │  ├─ Middleware/                # ExceptionHandlingMiddleware
│     │  ├─ Seed/                      # DbSeeder (demo kullanıcı + şablonlar)
│     │  ├─ Program.cs
│     │  └─ appsettings.json
│     ├─ DataFlow.Business/            # İş mantığı — çatıdan bağımsız
│     │  ├─ Abstract/                  # IFileParser · IRuleEngine · IServices
│     │  ├─ Common/                    # DatasetModel · ValueHelper ·
│     │  │                             # DataQualityAnalyzer · JsonDefaults
│     │  ├─ Concrete/
│     │  │  ├─ Parsers/                # Csv · Excel · Json
│     │  │  ├─ Rules/                  # RuleEngine · ConditionEvaluator ·
│     │  │  │                          # ActionExecutor · RuleSuggester
│     │  │  └─ Services/               # Auth · Data · Audit
│     │  ├─ Dtos/                      # Auth · Common · Data · Rules
│     │  └─ Factories/                 # FileParserFactory
│     └─ DataFlow.DataAccess/          # Kalıcılık
│        ├─ Context/AppDbContext.cs
│        ├─ Entities/                  # 5 varlık
│        └─ Migrations/
├─ frontend/
│  └─ src/
│     ├─ app/                          # Sayfalar + route handler'lar
│     │  ├─ api/auth/{login,register,logout}/
│     │  ├─ api/backend/[...path]/     # BFF vekili
│     │  ├─ giris/ · kayit/
│     │  └─ panel/{,yukle,veri-setleri,gecmis}/
│     ├─ components/                   # RuleBuilder · DataTable · ui · ...
│     ├─ lib/                          # api · types · session · ruleFormula
│     └─ proxy.ts                      # Route protection
├─ sample-data/                        # Bilerek bozulmuş örnek veri setleri
└─ docs/                               # Mimari · API · UML · ER · Rapor
```

### 6.3 Veri akışı — dosya yüklemeden sonuca

**Aşama 1: Yükleme**

```
Kullanıcı dosyayı sürükler
        │
        ▼
Next.js  POST /api/backend/data/upload      (vekil, token'ı ekler)
        │
        ▼
.NET     DataController.Upload
        │  uzantı doğrulaması + boyut doğrulaması
        ▼
        FileParserFactory.GetParser(".csv")   ◄── Factory Pattern
        │
        ▼
        CsvFileParser / ExcelFileParser / JsonFileParser
        │  → DatasetModel { Columns, Rows }
        ▼
        dataset.Normalize()   (dikdörtgen veri garantisi)
        │
        ▼
        DataQualityAnalyzer.Analyze()
        │  → eksik oranı, tip tutarsızlığı, tekrar eden satır, kalite skoru
        ▼
        SQLite'a JSON olarak kaydet (UploadedFile)
        │
        ▼
        AuditService.LogAsync("UPLOAD")
        │
        ▼
Arayüz   Kalite raporu + ham veri önizlemesi (ilk 100 satır)
```

**Aşama 2: Kural çalıştırma**

```
Kullanıcı kural zincirini kurar ve "Önizle" ya da "Uygula ve kaydet" der
        │
        ▼
.NET     RuleEngine.Execute(dataset, rules)     ◄── Pipeline Pattern
        │
        │   dataset.Clone()  →  ham veri ASLA değişmez
        │
        │   for each rule (Order'a göre SIRAYLA, Enabled olanlar):
        │       ┌ Aksiyon veri seti seviyesinde mi?
        │       │   evet → ApplyDatasetLevel (rename/drop/copy/dedup)
        │       │   hayır → ApplyRowLevel:
        │       │       ConditionEvaluator.Matches(row, condition)  → eşleşenler
        │       │       ActionExecutor.ApplyToRow(row, action)      → hücre değişimi
        │       └ RuleExecutionLogDto üret                          → adım raporu
        │
        │   Not: her kural bir öncekinin ÇIKTISI üzerinde çalışır.
        ▼
        DataQualityAnalyzer.Analyze(sonuç)   → "sonrası" kalite skoru
        │
        ▼
        dryRun ? (kaydetme, sadece dön) : ProcessedDataset olarak kaydet
        │
        ▼
Arayüz   Yürütme raporu + temizlenmiş tablo + CSV indirme
```

### 6.4 Kullanılan tasarım kalıpları

| Kalıp | Nerede | Neden |
| --- | --- | --- |
| **Factory** | `FileParserFactory` | Yeni format (XML, Parquet) eklerken mevcut kod değişmez; yalnızca yeni bir `IFileParser` yazılır ve DI'a kaydedilir. |
| **Pipeline / Chain** | `RuleEngine` | Sıralı ve birbirine bağımlı kuralların doğal karşılığı — "önce boşlukları doldur, sonra segmentle". |
| **Strategy** | `ActionExecutor` | Her aksiyon tipi ayrı bir davranış; motor hangi aksiyonun ne yaptığını bilmek zorunda değil. |
| **Composite** | `ConditionGroupDto` | Koşul ağacı: bir grup, hem tekil koşulları hem de kendisi gibi alt grupları içerir. Değerlendirme özyinelemelidir. |
| **Interpreter** | `ruleFormula.ts` (parser) | Kullanıcının yazdığı metin formülü, koşul ağacına çevrilir ve tersi yapılır. |
| **Dependency Injection** | `ServiceRegistration` | Test edilebilirlik; somut sınıflar yerine arayüzler enjekte edilir. |
| **Repository benzeri** | `DbContext` + servisler | Veri erişimi iş mantığından ayrı tutulur. |
| **Envelope (ApiResponse)** | Tüm uçlar | Frontend hata yönetimini tek noktada yapar. |
| **BFF (Backend For Frontend)** | `app/api/backend/[...path]` | Token sunucuda kalır, backend adresi tarayıcıya sızmaz. |
| **Middleware** | `ExceptionHandlingMiddleware` | Controller'larda `try/catch` tekrarı ortadan kalkar. |

---

## 7 · Veri modeli

### 7.1 ER diyagramı

```mermaid
erDiagram
  USER ||--o{ UPLOADED_FILE : yukler
  UPLOADED_FILE ||--o{ PROCESSED_DATASET : uretir
  USER ||--o{ PROCESSED_DATASET : sahiptir
  USER ||--o{ RULE_PRESET : olusturur
  USER ||--o{ AUDIT_LOG : kaydeder

  USER {
    int Id PK
    string Username UK
    string Email UK
    string PasswordHash
    string Role
    string FullName
    bool IsActive
    datetime CreatedAt
    datetime LastLoginAt
  }
  UPLOADED_FILE {
    int Id PK
    int UserId FK
    string FileName
    string SourceType
    long SizeInBytes
    string RawDataJson
    string ColumnsJson
    string QualityReportJson
    int RowCount
    int ColumnCount
    datetime UploadedAt
  }
  PROCESSED_DATASET {
    int Id PK
    int UploadedFileId FK
    int UserId FK
    string Name
    string AppliedRulesJson
    string ExecutionLogJson
    string CleanDataJson
    string ColumnsJson
    int RowsBefore
    int RowsAfter
    int CellsModified
    int DurationMs
    datetime ProcessedAt
  }
  RULE_PRESET {
    int Id PK
    int UserId FK
    string Name
    string Description
    string Category
    string RulesJson
    bool IsSystemPreset
    datetime CreatedAt
  }
  AUDIT_LOG {
    int Id PK
    int UserId FK
    string Username
    string Action
    string Detail
    string IpAddress
    datetime CreatedAt
  }
```

### 7.2 Tablolar ve amaçları

#### `Users`
Sisteme giriş yapan kullanıcılar. `Username` ve `Email` benzersiz indekslidir.
`PasswordHash` alanında **yalnızca BCrypt hash** tutulur; düz metin şifre
hiçbir yerde saklanmaz. `Role` alanı `Admin | Analyst | Viewer` değerlerini
alır (şu an yalnızca ayrım amaçlı; detaylı yetkilendirme kapsam dışı).

#### `UploadedFiles`
Sisteme yüklenen **ham** veri setidir ve **hiçbir zaman değiştirilmez**.
Bu, sistemin izlenebilirlik garantisinin temelidir: kullanıcı kaç kural
çalıştırırsa çalıştırsın, orijinal veri geri dönülebilir durumda kalır.

| Alan | Açıklama |
| --- | --- |
| `RawDataJson` | Satırların JSON hali: `[{"Ad":"Ali","Yas":34}, ...]` |
| `ColumnsJson` | Tespit edilen kolon adları: `["Ad","Yas","Maas"]` |
| `QualityReportJson` | Yükleme anında hesaplanan kalite raporunun tamamı |
| `SourceType` | `csv \| xlsx \| json \| api` |

Kalite raporu yükleme anında hesaplanıp **saklanır**; her liste görüntülemede
yeniden hesaplanmaz. Bu, veri seti listesi ekranının hızlı açılmasını sağlar.

#### `ProcessedDatasets`
Kural motorundan geçmiş sonuç. **Her çalıştırma yeni bir kayıt üretir** — üzerine
yazılmaz. Kaydın içinde üç şey birlikte durur:

- `AppliedRulesJson` — uygulanan kural setinin tamamı (**tekrar üretilebilirlik**)
- `ExecutionLogJson` — her adımın ne yaptığının raporu (**izlenebilirlik**)
- `CleanDataJson` — nihai temiz veri (**sonuç**)

Üçünün birlikte saklanması sayesinde aylar sonra bile "bu veri nasıl bu hale
geldi?" sorusu cevaplanabilir.

#### `RulePresets`
Yeniden kullanılabilir kural şablonları. `IsSystemPreset = true` olanlar
uygulamayla birlikte gelir (`DbSeeder`) ve silinemez; kullanıcının kendi
kaydettikleri yalnızca kendisine görünür ve silinebilir.

Sistemle gelen üç şablon:

| Şablon | Kategori | Ne yapar |
| --- | --- | --- |
| Satış — Yaş Segmentasyonu | `satis` | Yaşa göre X/Y/Z segmenti atar, boş doğum yerini `Belirsiz` yapar |
| Genel Temizlik | `genel` | Boşlukları kırpar, tekrar eden satırları siler, boş kayıtları eler |
| Çalışan — Maaş Düzenleme | `calisan` | Maaşı sayıya çevirir, eksik departmanı doldurur, düşük maaşlara zam uygular |

#### `AuditLogs`
Kim, ne zaman, hangi işlemi yaptı. `Action` alanı `LOGIN | REGISTER | UPLOAD |
PROCESS | DELETE | EXPORT` değerlerinden birini alır. IP adresi de kaydedilir.

### 7.3 Şemasız (schema-less) saklama kararı

**Problem.** Kullanıcının yükleyeceği dosyaların kolonları önceden bilinemez.
Her farklı dosya için yeni bir ilişkisel tablo oluşturmak (dinamik `CREATE
TABLE`) hem migration disiplinini bozar hem de yüzlerce çöp tablo üretir.

**Çözüm.** Satırlar bellek içinde `List<Dictionary<string, object?>>` olarak
modellenir; veritabanına **JSON metin** olarak yazılır. Kolon adları ayrı bir
JSON dizisinde tutulur.

**Ödünler:**

| | |
| --- | --- |
| ✅ | Herhangi bir kolon yapısı desteklenir, yeni migration gerekmez |
| ✅ | Ham veri ve işlenmiş veri birlikte saklanabilir (izlenebilirlik) |
| ✅ | Kural setinin kendisi de aynı biçimde saklanabilir |
| ⚠️ | SQL ile kolon bazlı sorgu yapılamaz — bu proje için gerekmiyor, tüm filtreleme kural motorunda bellek içinde yapılıyor |
| ⚠️ | Çok büyük veri setlerinde bellek tüketimi artar — sınır 25 MB / dosya olarak konuldu |

---

## 8 · Backend — katman katman anlatım

### 8.1 Uygulama başlangıcı (`Program.cs`)

Başlangıç dosyası bilinçli olarak kısa tutulmuştur; tüm servis kayıtları
`ServiceRegistration` uzantı metotlarına taşınmıştır.

```csharp
builder.Services
    .AddDataFlowServices(builder.Configuration)   // DbContext, parser'lar, servisler
    .AddDataFlowAuth(builder.Configuration)       // JWT Bearer
    .AddDataFlowCors(builder.Configuration)       // İzin verilen origin'ler
    .AddDataFlowSwagger();                        // API dokümantasyonu
```

Uygulama ayağa kalkarken iki şey otomatik yapılır:

```csharp
await db.Database.MigrateAsync();                 // şema oluştur / güncelle
if (config.GetValue("Seed:Enabled", true))
    await DbSeeder.SeedAsync(db, config);         // demo kullanıcı + şablonlar
```

Bu sayede projeyi ilk kez klonlayan bir geliştirici **hiçbir veritabanı komutu
çalıştırmadan** sistemi çalışır halde bulur.

**Middleware sırası** kritiktir:

```
ExceptionHandlingMiddleware   →  en dışta: her hatayı yakalar
Swagger (yalnızca Development)
CORS
Authentication                →  token doğrulanır
Authorization                 →  [Authorize] kontrolü
Controllers
```

### 8.2 Merkezi hata yönetimi

`ExceptionHandlingMiddleware`, istisna tipini HTTP durum koduna eşler:

| İstisna tipi | HTTP kodu | Tipik durum |
| --- | --- | --- |
| `UnauthorizedAccessException` | 401 | Hatalı şifre, geçersiz oturum |
| `InvalidOperationException` | 409 | Kullanıcı adı zaten alınmış |
| `InvalidDataException` | 400 | Dosya okunamadı, boş içerik |
| `NotSupportedException` | 415 | Desteklenmeyen dosya formatı |
| `KeyNotFoundException` | 404 | Kayıt bulunamadı |
| *(diğer)* | 500 | Beklenmeyen hata |

500 hataları `LogError` ile tam yığın iziyle loglanır; diğerleri `LogWarning`.
Yığın izi **yalnızca geliştirme ortamında** istemciye döner:

```csharp
var details = _env.IsDevelopment() ? new[] { ex.ToString() } : Array.Empty<string>();
```

Bu sayede üretimde iç yapı sızmaz, geliştirmede ise hata ayıklama kolaydır.

### 8.3 Ortak yanıt zarfı (`ApiResponse<T>`)

Tüm uçlar aynı biçimi döner:

```jsonc
{
  "success": true,
  "message": "15 satır, 8 kolon okundu.",
  "data": { /* uca özel içerik */ },
  "errors": []
}
```

Frontend'de `lib/api.ts` içindeki tek bir `handle()` fonksiyonu bu zarfı açar;
her çağrı yerinde ayrı hata kontrolü yazılmaz.

### 8.4 Veri modeli: `DatasetModel`

Kural motorunun üzerinde çalıştığı bellek içi veri yapısıdır.

```csharp
public class DatasetModel
{
    public List<string> Columns { get; set; }
    public List<Dictionary<string, object?>> Rows { get; set; }
}
```

Dört yardımcı metodu vardır:

| Metot | Ne yapar | Neden gerekli |
| --- | --- | --- |
| `RebuildColumns()` | Satırlarda geçen tüm kolonları **ilk görülme sırasına göre** toplar | Aksiyonlar yeni kolon üretebilir (`Segment` gibi); kolon listesi güncel kalmalı |
| `Normalize()` | Eksik kolonları `null` ile tamamlar | **Dikdörtgen veri garantisi** — tablo görünümü ve kalite analizi bunu varsayar |
| `ResolveColumn(name)` | Kolon adını büyük/küçük harf duyarsız bulur | Kullanıcı `yas` yazdığında `Yas` kolonunu bulabilmeli |
| `Clone()` | Derin kopya (satır sözlükleri dahil) | **Ham veri asla değişmez** garantisinin uygulaması |

`Clone()`, kural motorunun ilk yaptığı iştir. Bu tek satır, projenin
izlenebilirlik vaadinin teknik karşılığıdır.

### 8.5 Dosya okuyucular (Factory Pattern)

#### Fabrika

```csharp
public FileParserFactory(IEnumerable<IFileParser> parsers)
{
    _parsers = parsers.ToDictionary(p => p.Extension, StringComparer.OrdinalIgnoreCase);
    if (_parsers.TryGetValue(".xlsx", out var excel))
        _parsers.TryAdd(".xls", excel);   // .xls, xlsx okuyucusuna yönlendirilir
}
```

DI konteyneri kayıtlı tüm `IFileParser` uygulamalarını enjekte eder. **Yeni bir
format eklemek için fabrikaya dokunmak gerekmez** — yeni sınıf yazılır ve
`ServiceRegistration`'a bir satır eklenir.

#### CSV okuyucu

İki özel zorluğu çözer:

**1. Ayırıcı tespiti.** Türkiye'de Excel CSV'yi noktalı virgülle kaydeder,
Anglosakson araçlar virgülle. İlk dolu satırda aday ayırıcılardan en çok
geçeni seçer:

```csharp
var candidates = new[] { ";", ",", "\t", "|" };
return candidates.OrderByDescending(d => firstLine.Split(d).Length).First();
```

**2. Bozuk satır toleransı.** CsvHelper varsayılan olarak eksik kolon veya
bozuk kaçış karakteri gördüğünde istisna fırlatır. Bu proje **bilerek bozuk**
veriyle çalıştığı için bu davranış kapatılmıştır:

```csharp
MissingFieldFound = null,          // eksik kolonlu satırlarda patlama
BadDataFound = null,               // kaçış karakteri bozuk satırlarda patlama
HeaderValidated = null,
IgnoreBlankLines = true,
```

**3. Başlık normalizasyonu.** Boş başlıklar `Kolon1`, `Kolon2` olur; tekrar
eden başlıklar `Ad`, `Ad_2`, `Ad_3` biçiminde benzersizleştirilir. Bu metot
`internal static` olduğu için Excel okuyucu da aynı mantığı kullanır.

#### JSON okuyucu

Üç yaygın JSON şeklini destekler:

| Şekil | Örnek |
| --- | --- |
| Doğrudan dizi | `[{...},{...}]` |
| Sarmalanmış dizi | `{"data":[...]}` — `data`, `items`, `records`, `rows`, `result`, `results` anahtarları taranır |
| Tek nesne | `{...}` → tek satırlık tablo |

**İç içe nesne düzleştirme (flatten).** Tablo görünümü ancak düz veriyle
mümkündür, bu yüzden:

```
{"ad": "Ali", "adres": {"sehir": "Ankara", "ilce": "Çankaya"}}
        ↓
{"ad": "Ali", "adres.sehir": "Ankara", "adres.ilce": "Çankaya"}
```

Diziler ise ham JSON metni olarak saklanır (kayıp olmasın diye).

#### Excel okuyucu

`ExcelDataReader` ile **akış tabanlı** okuma yapar — dosyanın tamamı nesne
modeli olarak belleğe açılmaz. İlk sayfa (worksheet) okunur. Eski `.xls`
dosyalarındaki Windows-1254 kod sayfası için:

```csharp
Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
// ...
FallbackEncoding = Encoding.GetEncoding(1254)
```

Başlık satırı tamamen boşsa bir sonraki satıra bakılır (Excel dosyalarında
sık görülen boş üst satır sorunu).

### 8.6 Tip zorlama katmanı — `ValueHelper`

Projenin en kritik yardımcı sınıfıdır. Bozuk verinin karşılaştırılabilir hale
gelmesi buradan geçer.

#### "Eksik veri" tanımı

Boş metnin yanı sıra şu ifadeler de eksik sayılır:

```
"", "null", "nil", "n/a", "na", "-", "--", "yok",
"bilinmiyor", "undefined", "nan", "#n/a"
```

Bu yüzden `isNull` operatörü kullanıcı beklentisine uygun davranır: veri
setinde `-` yazan hücre de "boş" kabul edilir.

#### Sayı ayrıştırma algoritması

Bu metot (`TryAsNumber`) projede en çok düşünülmüş parçalardan biridir. Üç ayrı
tuzağı çözer:

**Tuzak 1 — Harf içeren kodların sayıya dönmesi.**
`"URN-1001"` gibi bir ürün kodu, harfleri temizlenirse `-1001` sayısına döner
ve veri sessizce bozulur. Bu yüzden önce bir **karakter beyaz listesi**
uygulanır:

```csharp
foreach (var c in raw)
{
    var ok = char.IsDigit(c)
             || c is '.' or ',' or '-' or '+' or '%' or ' '
             || c is '₺' or '$' or '€' or '£';
    if (!ok) return false;      // harf gördüysek: bu bir sayı değil
}
```

**Tuzak 2 — TR/EN ondalık ayıracı karmaşası.**
`1.234,56` (Türkçe) ile `1,234.56` (İngilizce) aynı sayıdır. Hangisinin ondalık
olduğu, **hangisinin daha sağda olduğuna** bakılarak anlaşılır:

```csharp
if (lastComma > lastDot)  cleaned = cleaned.Replace(".", "").Replace(',', '.');  // 1.234,56
else                      cleaned = cleaned.Replace(",", "");                    // 1,234.56
```

**Tuzak 3 — Tek ayıraçlı belirsizlik.**
`"22.000"` Türkçe veride yirmi iki bindir, `22.0` değil. Ayıracın sağında
**tam 3 hane** varsa binlik ayıracı kabul edilir:

```csharp
var decimals = cleaned.Length - lastDot - 1;
if (decimals == 3) cleaned = cleaned.Replace(".", "");
```

Sonuç: `"1.250,50 TL"` → `1250.50`, `"%12"` → `12`, `"3 500"` → `3500`,
`"URN-1001"` → *sayı değil*.

#### Tarih ayrıştırma

Önce sekiz sabit biçim denenir (`yyyy-MM-dd`, `dd.MM.yyyy`, `dd/MM/yyyy`,
`MM/dd/yyyy`, `yyyy/MM/dd`, ISO ve saatli varyantlar), sonra sırasıyla
`InvariantCulture` ve `tr-TR` kültürüyle serbest ayrıştırma denenir.

#### Boolean ayrıştırma

Türkçe ifadeleri de tanır:

| `true` sayılanlar | `false` sayılanlar |
| --- | --- |
| `true`, `1`, `evet`, `yes`, `e`, `y`, `var` | `false`, `0`, `hayır`, `hayir`, `no`, `h`, `n`, `yok` |

#### Kolon tipi çıkarımı (`InferType`)

Kolonun **baskın** tipi bulunur. Dolu hücrelerin **%80'i** aynı tipe
çevrilebiliyorsa kolon o tiptedir:

```csharp
double threshold = filled * 0.8;
if (numbers >= threshold) return "number";
if (dates   >= threshold) return "date";
if (bools   >= threshold) return "boolean";
return "text";
```

Bu eşik, **tip tutarsızlığı** tespitinin temelidir: kolon "sayı" ilan
edildikten sonra sayıya çevrilemeyen hücreler *uyumsuz* olarak raporlanır.

#### Sıralama karşılaştırması (`TryCompareOrdered`) — çözülen bir hata

Basit bir `Compare` metodu, sayıya çevrilemeyen değerlerde metin sıralamasına
düşer. Bu, `Tutar > 500` sorgusunda gerçek bir veri hatasına yol açıyordu:
hücre `"?"` olduğunda, `'?'` karakteri `'5'`ten büyük olduğu için kirli satır
**yanlışlıkla eşleşiyordu**.

Çözüm, sıralama operatörleri için ayrı bir metot yazmak oldu:

```csharp
// Eşik sayısal/tarihsel ama hücre değilse: karşılaştırılamaz → eşleşme yok.
if (TryAsNumber(right, out _) || TryAsDate(right, out _)) return false;
```

Ek olarak `Ordered()` sarmalayıcısı boş hücrelerin hiçbir sıralama koşuluna
uymamasını garanti eder.

### 8.7 Veri kalitesi analizörü

`DataQualityAnalyzer.Analyze()`, her kolon için bir profil çıkarır:

| Alan | Anlamı |
| --- | --- |
| `inferredType` | `number \| date \| boolean \| text \| empty` |
| `nullCount` / `nullRatio` | Eksik hücre sayısı ve oranı |
| `distinctCount` | Farklı değer sayısı |
| `typeMismatchCount` | Baskın tipe uymayan hücre sayısı |
| `sampleValues` | İlk 5 farklı örnek değer |

Ardından veri seti geneli için:

- `duplicateRowCount` — birebir tekrar eden satır sayısı
- `totalNullCells`, `totalTypeMismatches`
- `qualityScore` — 0–100 arası veri sağlık skoru

#### Kalite skoru formülü

```
sorunluHücre = boşHücre + tipUyumsuzluğu + (tekrarEdenSatır × kolonSayısı)
toplamHücre  = satırSayısı × kolonSayısı

skor = 100 × (1 − min(1, sorunluHücre / toplamHücre))
```

Tekrar eden satırın **kolon sayısıyla çarpılması** bilinçlidir: bir satırın
tamamen tekrar olması, tek bir hücrenin boş olmasından çok daha ağır bir
sorundur; ceza da o oranda olmalıdır.

#### Otomatik uyarılar

Analizör, insan tarafından okunabilir uyarılar da üretir:

- Kolonun %50'den fazlası boşsa
- Kolonda tip uyumsuzluğu varsa
- Kolon tamamen boşsa (*"silinebilir"*)
- Kolondaki tüm satırlar aynı değere sahipse (*bilgi taşımayan kolon*)
- Tekrar eden satır varsa

### 8.8 Kural motoru — `RuleEngine`

Projenin kalbidir. Akış:

```csharp
var working = dataset.Clone();          // 1) ham veri korunur
working.Normalize();

var ordered = rules.Where(r => r.Enabled)
                   .OrderBy(r => r.Order)
                   .ToList();           // 2) sıraya dizilir, kapalılar elenir

foreach (var rule in ordered)           // 3) SIRAYLA çalıştırılır
{
    try
    {
        if (ActionTypes.DatasetLevel.Contains(rule.Action.Type))
            ApplyDatasetLevel(working, rule, log);
        else
            ApplyRowLevel(working, rule, log);
    }
    catch (Exception ex)
    {
        // 4) Tek bir bozuk kural TÜM işlemi çökertmemeli
        log.Skipped = true;
        log.Warning = $"Kural çalıştırılamadı: {ex.Message}";
    }
    // 5) her adım için ayrı rapor
}

working.RebuildColumns();               // 6) yeni kolonlar listeye girsin
working.Normalize();                    // 7) dikdörtgen veri garantisi
```

#### Satır seviyesi aksiyonlar

Önce koşulu sağlayan satırlar toplanır, sonra aksiyon tipine göre ayrılır:

| Aksiyon | Davranış |
| --- | --- |
| `deleteRow` | Eşleşen satırlar **silinir** |
| `keepRow` | **Yalnızca** eşleşen satırlar kalır (ters filtre) |
| *(diğerleri)* | Eşleşen her satırda `ActionExecutor.ApplyToRow` çağrılır |

`deleteRow` ve `keepRow` uygulanırken satırlar **referansa göre**
karşılaştırılır (`ReferenceComparer`). Bunun nedeni: içerikleri birebir aynı
iki satır varsa, içerik karşılaştırması ikisini de silerdi. Referans
karşılaştırması yalnızca gerçekten eşleşen nesneyi hedefler.

#### Veri seti seviyesi aksiyonlar

Satır döngüsü yerine tüm veri seti üzerinde **bir kez** çalışırlar:

| Aksiyon | Davranış | Not |
| --- | --- | --- |
| `renameColumn` | Tüm satırlarda anahtarı değiştirir, kolon listesini günceller | `Value2` = yeni ad |
| `dropColumn` | Kolonu her satırdan ve listeden kaldırır | — |
| `copyColumn` | Kolonu yeni adla kopyalar | `Value2` = hedef ad |
| `deduplicate` | Tekilleştirir | Kolon verilmişse o kolona, verilmemişse **tüm satıra** göre |

#### Yürütme raporu (`RuleExecutionLogDto`)

Her kural için üretilir ve sistemin en güçlü çıktısıdır:

```jsonc
{
  "order": 1,
  "ruleName": "Doğum yeri boşsa Belirsiz",
  "summary": "4 satır koşula uydu, 4 hücrede 'Değer ata' uygulandı.",
  "rowsMatched": 4,
  "rowsBefore": 15,
  "rowsAfter": 15,
  "cellsModified": 4,
  "durationMs": 1,
  "skipped": false,
  "warning": null
}
```

`summary` alanı aksiyon tipine göre insan diliyle yazılır — kullanıcı JSON
okumaz, cümle okur:

| Aksiyon | Örnek özet |
| --- | --- |
| `deleteRow` | "3 satır silindi (15 → 12)." |
| `keepRow` | "Koşulu sağlamayan 8 satır elendi (15 → 7)." |
| `deduplicate` | "2 tekrar eden satır silindi (15 → 13)." |
| `renameColumn` | "'Maas' → 'Maaş' olarak yeniden adlandırıldı." |
| *(hücre aksiyonları)* | "6 satır koşula uydu, 6 hücrede 'Sayıya çevir' uygulandı." |

Ayrıca **sessiz başarısızlıklar** yakalanır: koşula uyan satır bulunduğu halde
hiçbir hücre değişmediyse uyarı üretilir ("değer zaten aynı ya da hedef kolon
uygun tipte değil").

### 8.9 Koşul değerlendirici — `ConditionEvaluator`

#### Koşul ağacı ve bağlaç önceliği

Koşullar düz bir liste değil, bir **ağaçtır**. Her grup hem tekil koşulları hem
de kendisi gibi alt grupları içerir (Composite kalıbı). Bağlaç (VE/VEYA) her
iki öğe **arasında ayrı ayrı** seçilebilir.

Karışık kullanımda **VE, VEYA'dan önce bağlar** — matematikteki çarpma/toplama
önceliği gibi:

```
a VEYA b VE c VEYA d   ⟹   a VEYA (b VE c) VEYA d
```

Bu, tek geçişli bir algoritmayla uygulanır:

```csharp
var orTotal = false;                       // kapanmış zincirlerin OR toplamı
var andRun  = Evaluate(row, children[0]);  // içinde bulunulan AND zinciri

for (var i = 1; i < children.Count; i++)
{
    var value = Evaluate(row, children[i]);

    if (IsOr(children[i].Connector ?? group.Logic))
    {
        orTotal |= andRun;   // zincir kapandı
        andRun = value;      // yeni zincir başlıyor
    }
    else
    {
        andRun &= value;     // zincire eklendi
    }
}

return orTotal || andRun;
```

#### Sıralama sorunu ve çözümü

Koşullar ve alt gruplar backend'de **ayrı listelerde** durur
(`Conditions`, `Groups`) — ancak değerlendirme, kullanıcının gördüğü **tek
sıra** üzerinden yapılmalıdır. `OrderedChildren()` bu iki listeyi `Order`
alanına göre tek listede birleştirir. `OrderBy` kararlı (stable) olduğu için
sıra bilgisi taşımayan eski kayıtlarda davranış değişmez — **geriye dönük
uyumluluk** korunur.

#### Operatör değerlendirme sırası

1. **Değer istemeyen operatörler** önce ele alınır: `isNull`, `isNotNull`,
   `isEmpty`, `isNotEmpty`, `isNumeric`, `isNotNumeric`.
2. Karşılaştırma değeri yoksa `false` döner.
3. Metin operatörlerinde hücrenin baştaki/sondaki boşluğu **yok sayılır** —
   kullanıcı `" Ankara"` ile `"Ankara"` farkını düşünmek zorunda kalmamalı.
   (Saklanan değer bundan etkilenmez; bu yalnızca karşılaştırma davranışıdır.)
4. Kolon adı **büyük/küçük harf duyarsız** aranır — bozuk başlıklara tolerans.

#### Regex güvenliği

Kullanıcı serbest metin desen yazabildiği için iki koruma vardır:

```csharp
private static readonly TimeSpan RegexTimeout = TimeSpan.FromMilliseconds(200);
// ...
catch (ArgumentException)            { return false; }  // geçersiz desen
catch (RegexMatchTimeoutException)   { return false; }  // katastrofik geri izleme
```

200 ms zaman aşımı, kötü yazılmış bir desenin (ReDoS) sunucuyu kilitlemesini
engeller.

### 8.10 Aksiyon uygulayıcı — `ActionExecutor`

25 aksiyonu tek bir `switch` bloğunda uygular. Üç detayı öne çıkarmak gerekir:

**1. Türkçe harf dönüşümü.** `ToUpper`/`ToLower`/`ToTitleCase` `tr-TR`
kültürüyle yapılır. Aksi halde `i` → `I` olur ve `İstanbul` bozulur:

```csharp
private static readonly CultureInfo TurkishCulture = new("tr-TR");
next = ValueHelper.AsString(current)?.ToUpper(TurkishCulture);
```

**2. Değişiklik tespiti — çözülen bir hata.** Bir hücrenin gerçekten değişip
değişmediği, **biçimlendirilmiş metin üzerinden değil, değerin kendisi
üzerinden** karşılaştırılır:

```csharp
if (Equals(stored, next)) return false;
```

Önceki hali metin karşılaştırması yapıyordu; `AsString` ondalığı 10 haneye
kırptığı için `17490,550000000003` → `17490,55` yuvarlaması "değişiklik yok"
sanılıyor ve `cellsModified` sayacı yanlış hesaplanıyordu.

**3. Sıfıra bölme koruması.** Değeri bozmak yerine olduğu gibi bırakır:

```csharp
ActionTypes.Divide => Math.Abs(operand) < double.Epsilon ? current : value / operand,
```

**4. Değer literali ayrıştırma.** Arayüz her değeri metin olarak gönderir.
`ParseLiteral` uygun tipe indirger: `"null"` → `null`, `"42"` → `42.0`,
`"true"` → `true`, diğerleri metin kalır.

**5. Yeni kolon oluşturma.** Hedef kolon mevcut şemada yoksa aksiyon onu
oluşturur ve kolon listesine ekler — `Segment` gibi türetilmiş kolonlar
böyle doğar.

### 8.11 Otomatik öneri motoru — `RuleSuggester`

Veri setini inceleyip **güvenli ve tersine çevrilebilir** temizlik kuralları
önerir. Altı sinyal tarar:

| # | Tespit | Önerilen kural | Kategori |
| --- | --- | --- | --- |
| 1 | Kolon tamamen boş | `dropColumn` | `kolon` |
| 2 | Metin kolonunda baş/son boşluk | `trim` | `temizlik` |
| 3 | Sayısal kolonda karışık biçim veya çevrilemeyen hücre | `castNumber` | `tip` |
| 4 | Tarih kolonu farklı biçimlerde | `castDate` (`yyyy-MM-dd`) | `tip` |
| 5 | Metin kolonunda eksik değer | `fillNull` → `"Belirsiz"` | `eksik` |
| 6 | Birebir tekrar eden satır | `deduplicate` | `tekrar` |

Her öneri üç ek bilgi taşır:

- `reason` — **neden** önerildiğinin insan-okur açıklaması
  (*"'Sehir' kolonunda 4 boş hücre var; 'Belirsiz' ile doldurulabilir."*)
- `category` — arayüzde gruplama için
- `impact` — kaç hücre/satırın etkileneceği (öncelik sıralaması için)

**Sıralama bilinçlidir:** kolon bazlı temizlikler önce, tekilleştirme en sona
konulur. Nedeni: önceki temizlikler (örneğin boşluk kırpma) daha önce farklı
görünen satırları birebir aynı hale getirebilir ve **yeni tekrarlar ortaya
çıkarabilir**.

Ayrıca "zaten temiz" kolonlara gereksiz öneri yapılmaz — `MusteriNo`, `Yas`
gibi temiz tam sayı kolonlarında yalnızca gerçek uyumsuzluk ya da karışık
biçim (virgül/nokta/para birimi) varsa `castNumber` önerilir.

### 8.12 Servis katmanı — `DataService`

Controller ile veri katmanı arasındaki tüm iş akışını yönetir.

**Performans notu.** Veri seti listesi ucu (`GetFilesAsync`) satır verisi
taşımaz. `RawDataJson` megabaytlarca olabildiği için sorgu bir projeksiyonla
sınırlandırılır ve yalnızca özet alanlar ile kalite skoru çekilir:

```csharp
.Select(f => new { f.Id, f.FileName, /* ... */ f.QualityReportJson,
                   ProcessedCount = f.ProcessedDatasets.Count })
```

**Sayfalama.** `pageSize` istemciden geldiği için sınırlanır:
`Math.Clamp(pageSize, 1, 500)` — kötü niyetli veya hatalı bir istek tüm veriyi
tek seferde çekemez.

**Önizleme sınırı.** İşlem sonucu yanıtında yalnızca ilk **100 satır** döner
(`PreviewRowCount`); tam veri CSV dışa aktarımıyla alınır.

**CSV dışa aktarımı.** Excel'in Türkçe karakterleri doğru açması için **UTF-8
BOM** şarttır:

```csharp
using (var writer = new StreamWriter(buffer, new UTF8Encoding(true), leaveOpen: true))
```

BOM olmadan Excel dosyayı ANSI sanır ve `İ`, `ş`, `ğ` bozulur.

### 8.13 Kimlik doğrulama — `AuthService`

**Giriş akışı:**

1. Kullanıcı **kullanıcı adı veya e-posta** ile giriş yapabilir.
2. Kullanıcı bulunamasa bile BCrypt doğrulaması yapılır:

```csharp
var hash = user?.PasswordHash ?? DummyHash;
var valid = BCrypt.Net.BCrypt.Verify(request.Password, hash);
```

Bu, **zamanlama saldırısı (timing attack)** önlemidir: yanıt süresinden
kullanıcının var olup olmadığı anlaşılamaz.

3. Hesap pasifse ayrı bir mesajla reddedilir.
4. `LastLoginAt` güncellenir, denetim kaydı yazılır.
5. JWT üretilir.

**Token içeriği (claims):**

| Claim | Değer |
| --- | --- |
| `sub` / `NameIdentifier` | Kullanıcı Id'si |
| `Name` | Kullanıcı adı |
| `Email` | E-posta |
| `Role` | `Admin \| Analyst \| Viewer` |
| `jti` | Benzersiz token kimliği |

Varsayılan ömür **120 dakika** (`appsettings.json` → `Jwt:ExpiryMinutes`).

**Doğrulama ayarları:**

```csharp
ValidateIssuer = true, ValidateAudience = true,
ValidateLifetime = true, ValidateIssuerSigningKey = true,
ClockSkew = TimeSpan.Zero     // varsayılan 5 dakikalık tolerans kapatıldı
```

`ClockSkew = 0` sayesinde süresi dolan token **anında** geçersiz olur.

**Anahtar doğrulaması.** Uygulama, JWT anahtarı eksik veya 32 karakterden
kısaysa **başlamayı reddeder** — zayıf anahtarla üretime çıkma riski
kapatılmıştır:

```csharp
if (string.IsNullOrWhiteSpace(jwt.Key) || jwt.Key.Length < 32)
    throw new InvalidOperationException("Jwt:Key ayarı eksik veya 32 karakterden kısa...");
```

### 8.14 Kural kataloğu ucu — `RulesController.Catalog`

Bu uç, projedeki en önemli **bağımlılık kırma** aracıdır. Arayüz, desteklenen
operatör ve aksiyon listesini koda gömmez; backend'den alır:

```jsonc
{
  "operators": [
    { "value": "gt", "label": "büyüktür", "needsValue": true, "needsSecondValue": false }
  ],
  "actions": [
    { "value": "replace", "label": "Metni değiştir", "scope": "row",
      "needsColumn": true, "needsValue": true, "needsSecondValue": true }
  ]
}
```

Her aksiyon dört meta bilgi taşır: hangi kapsamda çalıştığı (`row` / `dataset`),
kolon isteyip istemediği, değer isteyip istemediği, ikinci değer isteyip
istemediği. Arayüz formunu bu meta bilgiye göre çizer.

**Sonuç:** motor yeni bir aksiyon kazandığında arayüzde **hiçbir değişiklik
gerekmez**. Bu uç `[AllowAnonymous]`'tur, çünkü hassas veri içermez ve giriş
ekranından önce yüklenebilir.

---

## 9 · Frontend — katman katman anlatım

### 9.1 Sayfa yapısı (App Router)

| Rota | Dosya | Açıklama |
| --- | --- | --- |
| `/` | `app/page.tsx` | `/panel`'e yönlendirir |
| `/giris` | `app/giris/` | Giriş ekranı |
| `/kayit` | `app/kayit/` | Kayıt ekranı |
| `/panel` | `app/panel/page.tsx` | Genel bakış — özet kartlar |
| `/panel/yukle` | `app/panel/yukle/` | Dosya yükleme + POST ile veri gönderme |
| `/panel/veri-setleri` | `app/panel/veri-setleri/` | Yüklenmiş veri setleri listesi |
| `/panel/veri-setleri/[id]` | `.../[id]/Workspace.tsx` | **Kural stüdyosu** — ana ekran |
| `/panel/gecmis` | `app/panel/gecmis/` | İşlem geçmişi |

Sunucu bileşenleri (`page.tsx`) veriyi sunucuda çeker; etkileşimli parçalar
(`Workspace.tsx`, `RuleBuilder.tsx`) `"use client"` ile istemci bileşenidir.

### 9.2 BFF vekil deseni — token neden tarayıcıya inmez?

Bu, projenin en önemli güvenlik tasarımıdır.

```
Tarayıcı JS                Next.js sunucu                .NET API
    │                            │                          │
    │  POST /api/auth/login      │                          │
    ├───────────────────────────►│                          │
    │                            │  POST /api/auth/login    │
    │                            ├─────────────────────────►│
    │                            │◄─────────────────────────┤
    │                            │      { token, user }     │
    │◄───────────────────────────┤                          │
    │  Set-Cookie: df_token      │  (HttpOnly)              │
    │  (JS bu çereze ERİŞEMEZ)   │                          │
    │                            │                          │
    │  GET /api/backend/data/... │                          │
    ├───────────────────────────►│                          │
    │                            │  Authorization: Bearer …  │
    │                            ├─────────────────────────►│
```

**Uygulaması iki dosyada:**

`app/api/auth/login/route.ts` — token'ı HttpOnly çereze yazar:

```typescript
response.cookies.set(TOKEN_COOKIE, token, buildCookieOptions(expiresIn));
// httpOnly: true, sameSite: "lax", secure: (üretimde) true
```

`app/api/backend/[...path]/route.ts` — tüm istekleri iletir ve `Authorization`
başlığını **sunucuda** ekler:

```typescript
const token = await getToken();
if (!token) return NextResponse.json({ success: false, message: "Oturum bulunamadı." },
                                     { status: 401 });
headers.set("Authorization", `Bearer ${token}`);
```

**Kazanımlar:**

| Kazanım | Açıklama |
| --- | --- |
| XSS ile token çalınamaz | HttpOnly çereze JavaScript erişemez |
| Backend adresi sızmaz | Tarayıcı yalnızca `/api/backend/...` görür |
| CORS yüzeyi tek origin | Tarayıcı hiçbir zaman `:5080`'e istek atmaz |
| Oturum hatası tek noktada | 401 tek yerde yakalanır |

**Vekildeki iki teknik ayrıntı:**

1. **`Content-Type` aynen taşınmalıdır.** Gövde ham bayt olarak aktarıldığı
   için, `multipart/form-data`'da boundary bu başlığın içindedir. Düşerse .NET
   gövdeyi ayrıştıramaz ve "file alanı zorunludur" hatası döner.

2. **İkili yanıtlar olduğu gibi geçirilir.** CSV dışa aktarımı JSON değildir;
   `content-type` JSON içermiyorsa gövde akış olarak, `Content-Disposition`
   başlığıyla birlikte aktarılır.

Ayrıca kullanıcı adı/rol gibi **hassas olmayan** bilgiler arayüzde
gösterilebilmesi için ayrı, okunabilir bir çerezde (`df_user`) tutulur —
**yetki kararı asla buna dayanmaz.**

### 9.3 Rota koruması (`proxy.ts`)

Next.js 16'da "proxy" olarak adlandırılan istek ara katmanı. Korumalı sayfalar
**sunucuya ulaşmadan önce** denetlenir:

```typescript
const PROTECTED  = ["/panel"];
const GUEST_ONLY = ["/giris", "/kayit"];
```

- Oturumu olmayan kullanıcı `/panel`'e giderse → `/giris?devam=/panel/...`
  (girişten sonra gitmek istediği sayfaya geri götürülür)
- Oturumu olan kullanıcı `/giris`'e giderse → `/panel`

Sonuç: oturumu olmayan kullanıcı panel HTML'ini **hiçbir zaman indiremez**.

### 9.4 API istemcisi (`lib/api.ts`)

Tüm istemci istekleri buradan geçer. Beş metodu vardır: `get`, `post`,
`delete`, `upload`, `download`.

Ortak `handle()` fonksiyonu üç iş yapar:

1. **401 yakalama** — oturum düştüyse otomatik `/giris`'e yönlendirir
2. **Zarf açma** — `ApiResponse<T>` içinden `data` çıkarılır
3. **Hata normalizasyonu** — `ApiError(message, status)` fırlatılır

Bu sayede çağrı yerleri sade kalır:

```typescript
const result = await api.post<ProcessResult>("/data/process", { fileId, rules, dryRun: true });
```

`download` metodu ikili yanıt için ayrıdır: `Blob` → `URL.createObjectURL` →
gizli `<a download>` tıklaması → `revokeObjectURL`.

### 9.5 Kural stüdyosu (`Workspace.tsx`) — ana ekran

Projenin en karmaşık ekranıdır. Akış üç adımdır:

> **Kural kur → Önizle → Çalıştır ve kaydet**

**İki mod sunar:**

| Mod | Ne yapar |
| --- | --- |
| **Elle** | Kullanıcı sıfırdan kural zinciri kurar |
| **Otomatik** | `RuleSuggester` önerileri listelenir; hepsi ya da tek tek eklenebilir |

**Ekran bölümleri:**

- Üstte: veri seti bilgisi, hazır şablon seçici, kural şablonu kaydetme
- Ortada: `RuleBuilder` — kural zinciri
- Altta sabit çubuk: **Önizle** ve **Uygula ve kaydet** düğmeleri
  (kural zinciri uzadığında kullanıcının başa dönmesi gerekmez)
- Sekmeler: **Kaynak veri** / **Sonuç** — yan yana karşılaştırma
- Sonuç sekmesinde: `ExecutionReport` (adım adım rapor) + temiz tablo + CSV indirme

**Önizleme (dry-run)** ile **kaydetme** aynı ucu kullanır; tek fark
`dryRun` bayrağıdır. Bu, kullanıcının sonucu görmeden kaydetmek zorunda
kalmamasını sağlar ve veritabanını gereksiz kayıtla doldurmaz.

**Rehber gizleme** `useSyncExternalStore` ile `localStorage`'dan okunur.
Sunucuda "gizli" varsayılır — böylece ilk çizimde titreme (hydration flash)
olmaz.

### 9.6 Kural sihirbazı (`RuleBuilder.tsx`)

1.159 satırlık, projenin en büyük tek bileşeni. Koşul tarafı bir **ağaçtır**:
her grup içinde koşullar ve alt gruplar tek sıralı liste gibi durur,
aralarındaki VE/VEYA ayrı ayrı seçilir.

**Görsel ipuçları:**

- **Derinlik renkleri.** İç içe her seviye farklı renkle çizilir
  (gri → mavi → amber → yeşil), böylece hangi koşulun hangi parantezde olduğu
  gözle ayrılır. Maksimum derinlik **4**'tür.
- **Sol kenar çizgisi (rail).** VE zincirlerinin görünmez parantezini gösterir.
- **"Anlamı" satırı.** Formülün altında, öncelik kuralı uygulanmış hali
  parantezlenerek yazılır: `a VEYA b VE c` → `a VEYA (b VE c)`.
- **Sürükle-bırak.** Öğeler tutamağından sürüklenerek gruplar arasında
  taşınabilir.

**Kural zinciri işlemleri:** ekleme, silme (sonrası sıra numaraları yeniden
hesaplanır), yukarı/aşağı taşıma, etkin/pasif yapma.

### 9.7 Formül dili (`lib/ruleFormula.ts`)

816 satırlık bu modül, koşul ağacı ile **metin formülü** arasında iki yönlü
dönüşüm yapar:

```
(sehir = Istanbul VE (yas > 30 VEYA maas < 10000)) VEYA departman = IT
```

Kullanıcı isterse koşulu formda tıklayarak, isterse doğrudan metin yazarak
kurar. İkisi her zaman senkrondur.

**Uygulama üç parçadan oluşur:**

**1. Tokenizer.** Metni sözcük (`word`), tırnaklı metin (`str`), sembol
(`sym`), parantez (`lparen`/`rparen`), virgül (`comma`) ve bağlaç (`and`/`or`)
belirteçlerine ayırır.

**2. Özyinelemeli inişli ayrıştırıcı (recursive descent parser).**

```
sequence  →  factor ( (VE|VEYA) factor )*
factor    →  "(" sequence ")"  |  condition
condition →  column operator [value [, value2]]
```

**3. Yazıcı (formatter).** Ağacı geri metne çevirir. `quote()` fonksiyonu
boşluk veya ayraç içeren değerleri tırnaklar; sayılar ve tek sözcükler sade
kalır.

**Operatör takma adları** hem sembol hem Türkçe kelime kabul eder:

| Yazım | Karşılığı |
| --- | --- |
| `=`, `==`, `eq` | `eq` |
| `!=`, `<>`, `neq` | `neq` |
| `*=`, `contains`, `içerir` | `contains` |
| `^=`, `startsWith` | `startsWith` |
| `~`, `~=`, `regex` | `regex` |
| `boş`, `isnull` | `isNull` |
| `dolu`, `isnotnull` | `isNotNull` |
| `sayısal`, `isnumeric` | `isNumeric` |
| `arasında`, `between` | `between` |

Küçük harfe çevirme `toLocaleLowerCase("tr")` ile yapılır — `İÇERİR` doğru
eşleşsin diye.

**Hata mesajları Türkçe ve konumsaldır:** *"Kapanmayan parantez."*,
*"'yas' için değer bekleniyordu."*, *"Bilinmeyen operatör: '><'"*.

**Tek çocuklu grup sadeleştirmesi:** `combine()` fonksiyonu, tek bir grup
çocuğu varsa onu doğrudan döndürür — anlamsız bir katman eklenmez. Bu,
formülün gidiş-dönüş (round-trip) kararlılığını sağlar.

### 9.8 Diğer bileşenler

| Bileşen | Satır | Görevi |
| --- | --- | --- |
| `ui.tsx` | 254 | Tasarım sistemi: `Button`, `Input`, `Select`, `Card`, `Badge`, `Alert`, `Field`, `Spinner`, `cx` |
| `DataTable.tsx` | 86 | Sayfalı, yatay kaydırmalı veri tablosu; `null` hücreleri görsel olarak ayırır |
| `QualityPanel.tsx` | 126 | Kalite skoru, kolon profilleri, uyarı listesi |
| `SuggestionsPanel.tsx` | 170 | Otomatik öneriler; kategori rozetleri, etki sayısı, tek tek / toplu ekleme |
| `ExecutionReport.tsx` | 91 | Adım adım yürütme raporu; atlanan kurallar ve uyarılar vurgulanır |
| `Sidebar.tsx` | 64 | Sol menü, aktif rota vurgusu |
| `UserMenu.tsx` | 34 | Kullanıcı adı, rol rozeti, çıkış |

`lib/types.ts` (200 satır), API sözleşmesinin TypeScript karşılığıdır.
Backend'deki DTO'ların birebir aynası olduğu için sözleşme ihlalleri **derleme
zamanında** yakalanır.

---

## 10 · API sözleşmesi

Canlı dokümantasyon: `http://localhost:5080/swagger`

### 10.1 Kimlik doğrulama

| Metot | Uç | Yetki | Gövde | Yanıt (`data`) |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | — | `{ username, password }` | `{ token, expiresIn, expiresAt, user }` |
| POST | `/api/auth/register` | — | `{ username, email, password, fullName? }` | aynı |
| GET | `/api/auth/me` | JWT | — | `{ id, username, email, role, fullName }` |

### 10.2 Veri yükleme

| Metot | Uç | Gövde | Yanıt |
| --- | --- | --- | --- |
| POST | `/api/data/upload` | `multipart/form-data`, alan adı `file` | `UploadResult` |
| POST | `/api/data/push` | `{ datasetName, category, rows: [...] }` | `UploadResult` |

Kabul edilen uzantılar: `.csv`, `.xlsx`, `.xls`, `.json` — en fazla **25 MB**.

**`UploadResult` örneği:**

```jsonc
{
  "fileId": 12,
  "fileName": "satis.csv",
  "sourceType": "csv",
  "sizeInBytes": 914,
  "rowCount": 15,
  "columnCount": 8,
  "uploadedAt": "2026-07-27T09:32:10Z",
  "columns": ["MusteriNo", "Ad", "Yas", "..."],
  "preview": [ { "MusteriNo": 1001, "Ad": "ahmet yılmaz" } ],
  "quality": {
    "qualityScore": 93,
    "rowCount": 15,
    "duplicateRowCount": 0,
    "totalNullCells": 6,
    "totalTypeMismatches": 1,
    "columns": [
      {
        "name": "Yas",
        "inferredType": "number",
        "nullCount": 1,
        "nullRatio": 0.0667,
        "distinctCount": 14,
        "typeMismatchCount": 0,
        "sampleValues": ["34", "67", "52"]
      }
    ],
    "warnings": ["'ToplamHarcama' kolonunda 1 hücre beklenen 'number' tipine uymuyor."]
  }
}
```

### 10.3 Veri okuma

| Metot | Uç | Açıklama |
| --- | --- | --- |
| GET | `/api/data/files` | Veri setlerinin özeti (satır verisi taşımaz) |
| GET | `/api/data/files/{id}?page=1&pageSize=50` | Sayfalı ham satırlar |
| GET | `/api/data/files/{id}/suggestions` | Otomatik temizlik önerileri |
| DELETE | `/api/data/files/{id}` | Veri setini ve bağlı işlemleri siler |

### 10.4 Kural motoru

| Metot | Uç | Açıklama |
| --- | --- | --- |
| GET | `/api/rules/catalog` | Operatör ve aksiyon kataloğu (`AllowAnonymous`) |
| GET | `/api/rules/presets?category=` | Sistem + kullanıcı şablonları |
| POST | `/api/rules/presets` | Yeni şablon kaydeder |
| DELETE | `/api/rules/presets/{id}` | Kullanıcının kendi şablonunu siler |
| POST | `/api/data/process` | Kural zincirini çalıştırır |

**`POST /api/data/process` — istek:**

```jsonc
{
  "fileId": 12,
  "name": "Satış segmentasyonu v2",
  "dryRun": true,
  "rules": [
    {
      "order": 1,
      "name": "Doğum yeri boşsa Belirsiz",
      "enabled": true,
      "condition": {
        "logic": "AND",
        "conditions": [{ "column": "DogumYeri", "operator": "isNull" }],
        "groups": []
      },
      "action": { "type": "setValue", "targetColumn": "DogumYeri", "value": "Belirsiz" }
    }
  ]
}
```

**Yanıt:**

```jsonc
{
  "processedDatasetId": 7,       // dryRun ise null
  "fileId": 12,
  "dryRun": false,
  "rowsBefore": 15,
  "rowsAfter": 14,
  "cellsModified": 36,
  "durationMs": 7,
  "columns": ["MusteriNo", "Ad", "...", "Segment"],
  "rows": [ /* temizlenmiş veri, ilk 100 satır */ ],
  "executionLog": [ /* adım adım rapor */ ],
  "qualityAfter": { /* QualityReport */ }
}
```

### 10.5 İşlem geçmişi

| Metot | Uç | Açıklama |
| --- | --- | --- |
| GET | `/api/data/processed` | Çalıştırılmış kural setlerinin özeti |
| GET | `/api/data/processed/{id}` | Detay: kurallar + log + temiz veri |
| GET | `/api/data/processed/{id}/export` | CSV indirir (UTF-8 BOM, Excel uyumlu) |

---

## 11 · Kural modeli referansı

### 11.1 Kural anatomisi

Bir kural, **koşul → aksiyon** çiftidir:

```jsonc
{
  "order": 2,                        // çalışma sırası
  "name": "Yaş 50'den büyükse X segmenti",
  "enabled": true,                   // geçici olarak kapatılabilir
  "condition": {                     // boş bırakılırsa TÜM satırlara uygulanır
    "logic": "AND",
    "conditions": [{ "column": "Yas", "operator": "gt", "value": "50" }],
    "groups": []
  },
  "action": { "type": "setValue", "targetColumn": "Segment", "value": "X" }
}
```

### 11.2 Koşul operatörleri (20)

| Kod | Anlamı | Değer ister |
| --- | --- | --- |
| `eq` / `neq` | eşittir / eşit değildir | ✔ |
| `gt` / `gte` / `lt` / `lte` | büyüktür / ≥ / küçüktür / ≤ | ✔ |
| `between` | arasındadır | ✔ (iki değer) |
| `contains` / `notContains` | içerir / içermez | ✔ |
| `startsWith` / `endsWith` | ile başlar / biter | ✔ |
| `in` / `notIn` | listede var / yok (virgülle ayrık) | ✔ |
| `regex` | düzenli ifadeye uyar | ✔ |
| `isNull` / `isNotNull` | boş / dolu | ✘ |
| `isEmpty` / `isNotEmpty` | boş metin / değil | ✘ |
| `isNumeric` / `isNotNumeric` | sayısal / değil | ✘ |

> `isNull`, boş metnin yanı sıra `n/a`, `-`, `null`, `yok`, `bilinmiyor` gibi
> yaygın "eksik veri" ifadelerini de eksik sayar.

### 11.3 Aksiyonlar (25)

| Grup | Aksiyonlar |
| --- | --- |
| **Satır seviyesi** | `deleteRow`, `keepRow`, `flagRow` |
| **Hücre — metin** | `setValue`, `fillNull`, `trim`, `toUpper`, `toLower`, `toTitleCase`, `replace`, `removeSpaces`, `onlyDigits` |
| **Hücre — sayısal** | `multiply`, `divide`, `add`, `subtract`, `round`, `abs` |
| **Tip dönüşümü** | `castNumber`, `castDate`, `castText` |
| **Kolon seviyesi** | `renameColumn`, `dropColumn`, `copyColumn`, `deduplicate` |

**Aksiyon detay tablosu:**

| Aksiyon | Türkçe etiket | `Value` | `Value2` | Kapsam |
| --- | --- | --- | --- | --- |
| `deleteRow` | Satırı sil | — | — | satır |
| `keepRow` | Sadece bu satırları tut | — | — | satır |
| `flagRow` | Satırı işaretle | işaret değeri | — | satır |
| `setValue` | Değer ata | yeni değer | — | hücre |
| `fillNull` | Boşsa doldur | dolgu değeri | — | hücre |
| `trim` | Baş/son boşlukları kırp | — | — | hücre |
| `toUpper` | BÜYÜK HARF | — | — | hücre |
| `toLower` | küçük harf | — | — | hücre |
| `toTitleCase` | İlk Harfler Büyük | — | — | hücre |
| `replace` | Metni değiştir | aranan | yerine | hücre |
| `removeSpaces` | Tüm boşlukları sil | — | — | hücre |
| `onlyDigits` | Sadece rakamları bırak | — | — | hücre |
| `multiply` | Çarp | çarpan | — | hücre |
| `divide` | Böl | bölen | — | hücre |
| `add` | Ekle | eklenen | — | hücre |
| `subtract` | Çıkar | çıkarılan | — | hücre |
| `round` | Yuvarla | ondalık hane (0–15) | — | hücre |
| `abs` | Mutlak değer | — | — | hücre |
| `castNumber` | Sayıya çevir | — | — | hücre |
| `castDate` | Tarihe çevir | biçim (vars. `yyyy-MM-dd`) | — | hücre |
| `castText` | Metne çevir | — | — | hücre |
| `renameColumn` | Kolonu yeniden adlandır | — | yeni ad | veri seti |
| `dropColumn` | Kolonu sil | — | — | veri seti |
| `copyColumn` | Kolonu kopyala | — | hedef ad | veri seti |
| `deduplicate` | Tekrar eden satırları sil | — | — | veri seti |

---

## 12 · Güvenlik

Sistemin güvenlik zinciri dokuz halkadan oluşur:

| # | Önlem | Uygulama |
| --- | --- | --- |
| 1 | **Şifre saklama** | BCrypt hash; düz metin hiçbir yerde tutulmaz |
| 2 | **Zamanlama saldırısı** | Var olmayan kullanıcıda da BCrypt maliyeti ödenir; yanıt süresinden kullanıcının varlığı anlaşılamaz |
| 3 | **Token imzalama** | JWT `HmacSha256`; issuer, audience, lifetime, signing key doğrulanır; `ClockSkew = 0` |
| 4 | **Zayıf anahtar koruması** | JWT anahtarı 32 karakterden kısaysa uygulama başlamaz |
| 5 | **XSS'e karşı token koruması** | Token HttpOnly + SameSite=Lax çerezde; tarayıcı JavaScript'i erişemez |
| 6 | **Backend gizleme** | İstemci `/api/backend/*` vekiline istek atar; `Authorization` başlığını sunucu ekler, backend adresi sızmaz |
| 7 | **Rota koruması** | `proxy.ts` korumalı sayfaları oturum yoksa `/giris`'e yönlendirir; panel HTML'i hiç indirilmez |
| 8 | **Uç koruması** | .NET tarafında `[Authorize]`; geçersiz token Controller'a ulaşmadan 401 ile geri çevrilir |
| 9 | **Yatay yetki yalıtımı** | Yetki **her zaman token'dan** okunur (`BaseApiController.CurrentUserId`). İstemciden gelen bir `userId`'ye asla güvenilmez |

### Ek koruma katmanları

| Risk | Önlem |
| --- | --- |
| **ReDoS** (kötü regex) | 200 ms `RegexMatchTimeout` |
| **Kaynak tüketimi** | 25 MB dosya sınırı; `pageSize` 1–500 arasına sıkıştırılır |
| **Bilgi sızıntısı** | Yığın izi yalnızca `Development` ortamında döner |
| **Bozuk kural DoS'u** | Her kural ayrı `try/catch` içinde; işlem çökmez, adım atlanır |
| **CSRF** | `SameSite=Lax` çerez politikası |
| **CORS** | Yalnızca yapılandırmada listelenen origin'ler (`localhost:3000`, `127.0.0.1:3000`) |
| **Sistem şablonu korunması** | `IsSystemPreset = true` kayıtlar silinemez (silme sorgusunda filtrelenir) |

### Yatay yetki yalıtımının kod karşılığı

Her veri sorgusu kullanıcı kimliğiyle filtrelenir:

```csharp
var file = await _db.UploadedFiles.AsNoTracking()
    .FirstOrDefaultAsync(f => f.Id == fileId && f.UserId == userId);
```

`f.UserId == userId` koşulu olmasaydı, kullanıcı `fileId` değerini değiştirerek
başkasının veri setini okuyabilirdi (IDOR — Insecure Direct Object Reference).
Bu koşul veri servisindeki **her** sorguda mevcuttur.

### Bilinen güvenlik notu

`appsettings.json` içindeki JWT anahtarı **geliştirme ortamı içindir** ve depoda
açık durur. Üretime çıkarken bu değer ortam değişkeni veya gizli anahtar
yöneticisi (secret manager) üzerinden verilmelidir.

---

## 13 · Uçtan uca örnek senaryo

`sample-data/satis-verileri-bozuk.csv` dosyasıyla tam bir akış:

### 13.1 Girdi

```csv
MusteriNo;Ad;Yas;DogumYeri;Sehir;ToplamHarcama;SonAlimTarihi;Aktif
1001;  ahmet yılmaz ;34;Ankara;ANKARA;1.250,50;2025-11-03;evet
1002;AYŞE DEMİR;;İzmir;izmir;3.400,00;2025-10-21;E
1003;mehmet KAYA;67;;Bursa;890,25;2025-12-01;evet
...
```

**Görünen sorunlar:** baştaki/sondaki boşluk, tutarsız harf büyüklüğü, eksik
yaş, boş doğum yeri, metin biçimli para değeri, tutarsız boolean gösterimi.

### 13.2 Adım 1 — Yükleme ve kalite analizi

Kullanıcı dosyayı sürükler. Sistem:

- Ayırıcıyı `;` olarak tespit eder
- 8 kolon, 15 satır okur
- Her kolonun tipini çıkarır: `MusteriNo` → number, `Yas` → number,
  `ToplamHarcama` → number, `SonAlimTarihi` → date, `Ad` → text ...
- Kalite skorunu hesaplar (örnek: **93/100**)
- Uyarıları listeler

### 13.3 Adım 2 — Otomatik öneriler

Kullanıcı "Otomatik" moduna geçer. `RuleSuggester` şunları önerir:

| Öneri | Neden |
| --- | --- |
| Boşlukları kırp: `Ad` | "'Ad' kolonunda 3 hücrede baştaki/sondaki boşluk var." |
| Sayıya çevir: `ToplamHarcama` | "'ToplamHarcama' sayısal değerler karışık biçimde (örn. 1.250,50)." |
| Tarihi standartlaştır: `SonAlimTarihi` | "'SonAlimTarihi' tarih kolonu farklı biçimlerde." |
| Boşsa 'Belirsiz' yaz: `DogumYeri` | "'DogumYeri' kolonunda 4 boş hücre var." |
| Tekrar eden satırları sil | "1 adet birebir tekrar eden satır var." |

Kullanıcı hepsini kabul eder ve kendisi bir kural daha ekler.

### 13.4 Adım 3 — Kural zinciri

| # | Kural | Koşul | Aksiyon |
| --- | --- | --- | --- |
| 1 | Ad alanını kırp | *(koşulsuz — tüm satırlar)* | `trim` → `Ad` |
| 2 | Ad'ı düzgün yaz | *(koşulsuz)* | `toTitleCase` → `Ad` |
| 3 | Harcamayı sayıya çevir | *(koşulsuz)* | `castNumber` → `ToplamHarcama` |
| 4 | Tarihi standartlaştır | *(koşulsuz)* | `castDate` → `SonAlimTarihi` |
| 5 | Doğum yeri boşsa | `DogumYeri isNull` | `fillNull` → `"Belirsiz"` |
| 6 | Yaş > 50 ise | `Yas > 50` | `setValue` → `Segment` = `"X"` |
| 7 | Yaş < 5 ise | `Yas < 5` | `setValue` → `Segment` = `"Y"` |
| 8 | Kalanlar | `Segment isNull` | `setValue` → `Segment` = `"Z"` |
| 9 | Tekrarları sil | *(koşulsuz)* | `deduplicate` |

**Sıranın önemi:** 6, 7 ve 8 numaralı kurallar bu sırada olmak zorundadır.
8. kural, kendisinden önceki iki kuralın **çıktısına** bakar (`Segment isNull`)
— yani "henüz segmentlenmemiş olanlar". Sıra değişse sonuç değişirdi. Bu,
pipeline mimarisinin somut faydasıdır.

### 13.5 Adım 4 — Önizleme (dry-run)

Kullanıcı **Önizle** der. Sonuç kaydedilmez; yürütme raporu görünür:

```
1 · Ad alanını kırp
   15 satır koşula uydu, 3 hücrede 'Baş/son boşlukları kırp' uygulandı.  (1 ms)

2 · Ad'ı düzgün yaz
   15 satır koşula uydu, 12 hücrede 'İlk Harfler Büyük' uygulandı.       (0 ms)

3 · Harcamayı sayıya çevir
   15 satır koşula uydu, 15 hücrede 'Sayıya çevir' uygulandı.            (1 ms)
...
5 · Doğum yeri boşsa
   4 satır koşula uydu, 4 hücrede 'Boşsa doldur' uygulandı.              (0 ms)
...
9 · Tekrarları sil
   1 tekrar eden satır silindi (15 → 14).                                (1 ms)
```

**Toplam:** 15 → 14 satır, 36 hücre değişti, 7 ms.

### 13.6 Adım 5 — Kaydetme ve dışa aktarma

Kullanıcı **Uygula ve kaydet** der:

- `ProcessedDataset` kaydı oluşur (kurallar + log + temiz veri birlikte)
- `AuditLog`'a `PROCESS` kaydı yazılır
- İşlem geçmişi ekranında görünür
- **CSV indir** düğmesiyle UTF-8 BOM'lu, Excel uyumlu dosya alınır

### 13.7 Çıktı

```csv
MusteriNo,Ad,Yas,DogumYeri,Sehir,ToplamHarcama,SonAlimTarihi,Aktif,Segment
1001,Ahmet Yılmaz,34,Ankara,ANKARA,1250.5,2025-11-03,evet,Z
1002,Ayşe Demir,,İzmir,izmir,3400,2025-10-21,E,Z
1003,Mehmet Kaya,67,Belirsiz,Bursa,890.25,2025-12-01,evet,X
...
```

**Ham veri değişmedi.** `UploadedFiles` tablosundaki kayıt hâlâ orijinal
haliyle durur; istenirse aynı dosyaya farklı bir kural zinciri uygulanabilir.

---

## 14 · Test ve doğrulama

### 14.1 Örnek veri setleri

`sample-data/` klasöründe iki grup dosya vardır.

**Küçük gösterim dosyaları** (sunum için, elle incelenebilir boyutta):

| Dosya | Format | Satır | İçerdiği sorunlar |
| --- | --- | --- | --- |
| `satis-verileri-bozuk.csv` | CSV (`;`) | 15 | Boşluk, harf tutarsızlığı, eksik değer, metin sayı, tekrar |
| `calisan-verileri-bozuk.json` | JSON | ~15 | Eksik alan, tip karmaşası, iç içe nesne |

**Büyük gerçekçi setler** (`_generate.py` ile üretilmiş, 500+ satır):

| Dosya | Format | Satır | Alan |
| --- | --- | --- | --- |
| `01-satis-musteri.csv` | CSV | 515 | Satış / müşteri |
| `02-calisan-ik.json` | JSON | ~500 | İnsan kaynakları |
| `03-urun-stok.csv` | CSV | 518 | Ürün / stok |
| `04-siparis-lojistik.csv` | CSV | 514 | Sipariş / lojistik |
| `05-ogrenci-sinav.xlsx` | Excel | ~500 | Eğitim |

Bu setler **bilerek** bozulmuştur: eksik değerler farklı ifadelerle (`-`,
`n/a`, boş), sayılar farklı biçimlerde (`1.250,50`, `1,250.50`, `%12`),
tarihler farklı biçimlerde, satırların bir kısmı tekrarlı.

### 14.2 Doğrulama yöntemi

| Yöntem | Kapsam |
| --- | --- |
| **Swagger UI** | Her ucun tek tek denenmesi; `Authorize` düğmesiyle token girilir |
| **`DataFlow.API.http`** | Hazır istek koleksiyonu (VS Code / Rider ile çalıştırılabilir) |
| **Uçtan uca senaryo** | Beş örnek veri setiyle yükle → analiz et → öner → uygula → indir |
| **Sınır durum kontrolleri** | Boş dosya, desteklenmeyen uzantı, 25 MB üstü, bozuk JSON, tek kolonlu CSV |
| **Sıra bağımlılığı testi** | Segmentasyon kurallarının sırası değiştirildiğinde sonucun değişmesi |

### 14.3 Geliştirme sırasında bulunup düzeltilen hatalar

| Hata | Belirti | Kök neden | Çözüm |
| --- | --- | --- | --- |
| **CS0108 derleme uyarısı** | `ConditionOperators.Equals`, `object.Equals`'i gizliyordu | C# üye adı çakışması | Sabit adı `Equal` yapıldı; dışarıya giden değer (`"eq"`) değişmedi |
| **Windows'ta backend'e bağlanamama** | Frontend 500 dönüyordu | Node fetch `localhost`'u `::1` (IPv6) olarak çözüyor | Varsayılan backend adresi `127.0.0.1` yapıldı |
| **Kirli hücrelerin sayısal koşula uyması** | `Tutar > 500` sorgusu `"?"` hücreli satırları da getiriyordu | Metin sıralamasına düşme (`'?' > '5'`) | `TryCompareOrdered` eklendi: eşik sayısal/tarihselse çevrilemeyen hücre eşleşmez |
| **`cellsModified` sayacının eksik sayması** | Değişen hücreler "değişmedi" sanılıyordu | Karşılaştırma biçimlendirilmiş metin üzerinden yapılıyordu (`17490,550000000003` → `17490,55`) | Karşılaştırma ham değer üzerinden yapılır oldu |
| **Ürün kodlarının sayıya dönmesi** | `"URN-1001"` → `-1001` | Sayı ayrıştırıcı harfleri temizliyordu | Karakter beyaz listesi eklendi; harf içeren değer sayı sayılmaz |
| **`multipart` yüklemenin başarısız olması** | ".NET: file alanı zorunludur" | Vekil `Content-Type` başlığını düşürüyordu, boundary kayboluyordu | Başlık aynen taşınır oldu |

---

## 15 · Kurulum ve çalıştırma

### 15.1 Ön koşullar

| Yazılım | Sürüm | Kontrol |
| --- | --- | --- |
| .NET SDK | 9.0+ | `dotnet --version` |
| Node.js | 20 LTS+ | `node --version` |
| Git | herhangi | `git --version` |

### 15.2 Backend

```bash
cd backend
dotnet restore
dotnet run --project src/DataFlow.API --urls http://localhost:5080
```

İlk çalıştırmada:
- NuGet paketleri iner
- `dataflow.db` **otomatik oluşur** (migration uygulanır)
- Demo kullanıcı ve sistem şablonları yüklenir

Hazır olduğunda: `Now listening on: http://localhost:5080`
Swagger: `http://localhost:5080/swagger`

### 15.3 Frontend

```bash
cd frontend
npm install
npm run build
npm run start
```

Site: `http://localhost:3000`

> **Neden `dev` değil `build + start`?** `npm run dev` (Turbopack) Windows'ta
> ara sıra donabiliyor. Sunum ve günlük kullanım için `build + start` çok daha
> kararlı. Aktif geliştirme yaparken `npm run dev` kullanılabilir.

### 15.4 Demo hesabı

```
Kullanıcı adı : admin
Şifre         : Demo1234!
```

### 15.5 Yapılandırma (`appsettings.json`)

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| `ConnectionStrings:DefaultConnection` | `Data Source=dataflow.db` | Veritabanı yolu |
| `Jwt:Key` | *(geliştirme anahtarı)* | En az 32 karakter olmalı |
| `Jwt:ExpiryMinutes` | `120` | Token ömrü |
| `Cors:AllowedOrigins` | `localhost:3000`, `127.0.0.1:3000` | İzinli origin'ler |
| `Upload:MaxFileSizeMb` | `25` | Dosya boyutu sınırı |
| `Upload:AllowedExtensions` | `.csv .xlsx .xls .json` | İzinli uzantılar |
| `Seed:Enabled` | `true` | Demo veri yükleme |
| `Seed:DemoPassword` | `Demo1234!` | Demo hesap şifresi |

Frontend tarafında `BACKEND_URL` ortam değişkeni backend adresini belirler
(varsayılan `http://127.0.0.1:5080`).

### 15.6 Sık karşılaşılan sorunlar

| Sorun | Çözüm |
| --- | --- |
| Sitede 500 hatası / veri gelmiyor | Backend kapanmıştır; `dotnet run` terminalini kontrol et |
| `dotnet` / `node` komutu bulunamadı | Kurulum sonrası terminali yeniden aç (PATH) |
| "DLL is being used by another process" | Backend zaten açık; Görev Yöneticisi'nden `DataFlow.API` görevini bitir |
| Port 3000/5080 kullanımda | O portu kullanan süreci kapat |
| "Could not find a production build" | Önce `npm run build` çalıştır |

---

## 16 · Tasarım kararları ve ödünler

Bu bölüm, projedeki önemli kararları ve neden öyle yapıldığını kaydeder.

### K-01 · Şemasız veri saklama

| | |
| --- | --- |
| **Bağlam** | Yüklenen dosyaların kolon yapısı önceden bilinemez |
| **Alternatifler** | (a) Dinamik `CREATE TABLE`, (b) EAV (Entity-Attribute-Value), (c) JSON metin |
| **Karar** | JSON metin |
| **Gerekçe** | Dinamik tablo migration disiplinini bozar ve çöp tablo üretir; EAV sorguları karmaşıklaştırır ve bu projede SQL sorgusu gerekmiyor |
| **Ödün** | Kolon bazlı SQL sorgusu yapılamaz; büyük setlerde bellek tüketimi artar (25 MB sınırıyla yönetiliyor) |

### K-02 · Ham veriyi değiştirmeme

| | |
| --- | --- |
| **Karar** | `UploadedFile` asla güncellenmez; her çalıştırma yeni bir `ProcessedDataset` üretir |
| **Gerekçe** | İzlenebilirlik, geri dönebilirlik, aynı veriye farklı kural zincirleri deneyebilme |
| **Ödün** | Depolama alanı tüketimi (aynı veri birden çok kez saklanır) |

### K-03 · Kural kataloğunun uçtan gelmesi

| | |
| --- | --- |
| **Karar** | Arayüz operatör/aksiyon listesini `GET /api/rules/catalog`'dan alır |
| **Gerekçe** | Ekipler arası bağımlılığı kırar; motor yeni aksiyon kazandığında arayüz değişmez |
| **Ödün** | Arayüz açılışında bir ek istek; katalog yüklenmeden sihirbaz çizilemez |

### K-04 · BFF vekil deseni

| | |
| --- | --- |
| **Karar** | Tüm backend istekleri Next.js route handler üzerinden geçer |
| **Gerekçe** | Token HttpOnly çerezde kalır (XSS koruması); backend adresi sızmaz; CORS yüzeyi tek origin'e iner |
| **Ödün** | Ek bir ağ sıçraması (hop); vekil kodunun `Content-Type` ve ikili yanıt gibi detayları doğru taşıması gerekir |

### K-05 · VE'nin VEYA'dan önce bağlaması

| | |
| --- | --- |
| **Bağlam** | Bağlaçlar öğeler arasında ayrı ayrı seçilebiliyor; `a VEYA b VE c` belirsiz |
| **Alternatifler** | (a) Soldan sağa değerlendirme, (b) Matematiksel öncelik, (c) Zorunlu parantez |
| **Karar** | Matematiksel öncelik — VE önce bağlar |
| **Gerekçe** | Kullanıcıların çoğu bu sezgiye sahip (çarpma/toplama analojisi); zorunlu parantez arayüzü ağırlaştırırdı |
| **Risk azaltma** | Arayüz görünmez parantezi hem sol kenar çizgisiyle hem de "anlamı" satırıyla açıkça gösterir |

### K-06 · Kural bazlı hata yalıtımı

| | |
| --- | --- |
| **Karar** | Her kural ayrı `try/catch` içinde çalışır; hata alan kural atlanır ve raporlanır |
| **Gerekçe** | 20 kurallık bir zincirde 13. kuraldaki bir yazım hatası, önceki 12 kuralın işini boşa çıkarmamalı |
| **Ödün** | Kullanıcı hatayı fark etmeyip eksik sonucu kabul edebilir — bu yüzden uyarı raporda **görsel olarak vurgulanır** |

### K-07 · Metin karşılaştırmalarında boşluk yok sayma

| | |
| --- | --- |
| **Karar** | `contains`, `eq` gibi operatörlerde hücrenin baş/son boşluğu yok sayılır |
| **Gerekçe** | Kullanıcı `" Ankara"` ile `"Ankara"` farkını düşünmek zorunda kalmamalı |
| **Önemli ayrım** | Bu yalnızca **karşılaştırma** davranışıdır; saklanan değer değişmez. Kırpma bir dönüşümdür ve kullanıcının açıkça `trim` kuralını seçmesiyle yapılır |

### K-08 · SQLite seçimi

| | |
| --- | --- |
| **Karar** | Geliştirme ve sunum için SQLite |
| **Gerekçe** | Kurulum sürtünmesi sıfır; her geliştirici kendi yerelini migration ile üretir; `.db` dosyası depoya girmez |
| **Geçiş yolu** | PostgreSQL/MSSQL'e geçiş tek satırlık değişiklik: `options.UseSqlite(...)` → `options.UseNpgsql(...)` |

---

## 17 · Bilinen sınırlamalar ve gelecek çalışmalar

### 17.1 Mevcut sınırlamalar

| Sınırlama | Etki | Neden kabul edildi |
| --- | --- | --- |
| **25 MB dosya sınırı** | Çok büyük setler yüklenemez | Tüm veri bellekte işleniyor; sınır olmadan sunucu boğulur |
| **Bellek içi işleme** | Bellek dışı (out-of-core) veri desteklenmiyor | Hedef kullanım senaryosu departman ölçekli dosyalar |
| **Yalnızca ilk Excel sayfası** | Çok sayfalı çalışma kitaplarında diğer sayfalar okunmaz | Kapsam kararı; sayfa seçici arayüz gerektirirdi |
| **Kolon bazlı SQL sorgusu yok** | Veri setleri içinde arama yapılamaz | Şemasız saklamanın doğal ödünü |
| **Otomatik birim testi yok** | Regresyon riski elle testle yönetiliyor | Süre kısıtı; mimari (arayüz tabanlı DI) test yazımına hazır |
| **Detaylı rol yetkilendirmesi yok** | `Role` alanı var ama uçlarda kullanılmıyor | Kapsam dışı bırakıldı |
| **Kural şablonu sürümleme yok** | Şablon güncellenirse eski çalıştırmalar referans kaybeder | Uygulanan kurallar zaten `ProcessedDataset` içinde kopyalanıyor, bu yüzden veri kaybı yok |

### 17.2 Gelecek çalışmalar

**Kısa vadeli (1–2 hafta):**

- `Business` katmanı için birim testleri — özellikle `ValueHelper.TryAsNumber`,
  `ConditionEvaluator.Matches` ve `RuleEngine.Execute` için
- Uçlar için entegrasyon testleri (`WebApplicationFactory`)
- Yükleme sırasında ilerleme göstergesi (büyük dosyalar için)
- Kalite raporunda "öncesi / sonrası" karşılaştırma görünümü

**Orta vadeli (1–2 ay):**

- **Yeni format desteği:** XML ve Parquet — `IFileParser` uygulayıp DI'a
  eklemek yeterli, başka hiçbir kod değişmez
- **Kural şablonu paylaşımı:** kullanıcılar arası şablon paylaşımı
- **Toplu çalıştırma:** bir kural setini birden çok veri setine tek seferde
  uygulama
- **Kolon eşleme (mapping):** farklı isimli ama aynı anlamdaki kolonları
  (`Musteri No` / `MusteriNo` / `customer_id`) tek şemaya bağlama
- **Rol bazlı yetkilendirme:** `Viewer` yalnızca okur, `Analyst` işler,
  `Admin` denetim kayıtlarını görür

**Uzun vadeli:**

- **Akış tabanlı işleme:** veriyi parça parça işleyerek 25 MB sınırını kaldırma
- **PostgreSQL'e geçiş** ve JSONB kolonlarıyla kolon bazlı sorgu
- **Zamanlanmış işler:** bir klasöre düşen dosyaya otomatik kural seti uygulama
- **Veri kaynağı olarak veritabanı:** doğrudan SQL bağlantısından veri çekme
- **Kural etkisi tahmini:** kural yazılırken, çalıştırmadan önce kaç satırın
  etkileneceğini canlı gösterme

---

## 18 · Proje yönetimi

### 18.1 Ekip yapısı

6 kişi, 3 ikili ekip. Her ekibin **kendi dosya alanı** vardır — böylece aynı
dosyada birleştirme çakışması (merge conflict) yaşanmaz.

| Ekip | Dosya alanı | Kişi | Sorumluluk |
| --- | --- | --- | --- |
| **A — Arayüz** | `frontend/src/app/`, `frontend/src/components/` | A1 | Giriş/kayıt, panel düzeni, tasarım sistemi, genel bakış |
| | | A2 | Kural stüdyosu, veri tabloları, yürütme raporu, işlem geçmişi |
| **B — Çekirdek** | `backend/src/DataFlow.API/`, `.../DataFlow.DataAccess/` | B1 | Veritabanı tasarımı, EF Core entity'leri, migration, seed |
| | | B2 | JWT, `AuthService`, Controller'lar, Swagger, hata middleware'i |
| **C — Motor** | `backend/src/DataFlow.Business/` | C1 | Dosya okuyucular, `FileParserFactory`, `ValueHelper`, kalite analizörü |
| | | C2 | `RuleEngine`, `ConditionEvaluator`, `ActionExecutor`, `DataService`, dışa aktarım |

### 18.2 Ekipler arası bağımlılık nasıl kırıldı

Üç ekibin birbirini beklememesi için **önce sözleşme** yazıldı:

1. `docs/API-SOZLESMESI.md` — hangi uç, hangi gövde, hangi yanıt
2. `frontend/src/lib/types.ts` — sözleşmenin TypeScript karşılığı
3. `GET /api/rules/catalog` — arayüz operatör/aksiyon listesini koda gömmez

Bu sayede Ekip A, backend hazır olmadan sahte veriyle (mock) çalışabildi.

### 18.3 Zaman planı

| Hafta | Ekip A (Arayüz) | Ekip B (Çekirdek) | Ekip C (Motor) | Ortak çıktı |
| --- | --- | --- | --- | --- |
| **1** | Figma tasarımları, tasarım sistemi | Veritabanı şeması, entity'ler | Sözleşme tasarımı, örnek veri üretimi | Sunum + API sözleşmesi |
| **2** | Giriş/kayıt, panel düzeni | JWT, login/register, rota koruması | CSV + JSON okuyucular, `ValueHelper` | Uçtan uca giriş çalışıyor |
| **3** | Yükleme ekranı, kalite paneli | Upload uçları, dosya doğrulama | XLSX okuyucu, kalite analizörü | Dosya yükleme çalışıyor |
| **4** | Kural stüdyosu, veri tabloları | `process` ucu, kayıt/geçmiş | Kural motoru, yürütme raporu | **Ana özellik tamam** |
| **5** | İşlem geçmişi, CSV indirme, cilalama | Audit log, Swagger, hata yönetimi | Dışa aktarım, uç birim testleri | Entegrasyon testi |
| **6** | Responsive düzeltmeler | Güvenlik gözden geçirme | Performans ölçümü | **Teslim + final sunum** |

### 18.4 Git dal stratejisi

```
main          ← yalnızca çalışan, sunuma hazır kod
 └─ develop   ← ekiplerin birleştiği ana dal
     ├─ feature/ui-login
     ├─ feature/ui-rule-builder
     ├─ feature/auth-jwt
     ├─ feature/db-schema
     ├─ feature/parsers
     └─ feature/rule-engine
```

**Kurallar:**

1. `main` ve `develop`'a doğrudan push yok — yalnızca Pull Request
2. Her PR en az bir takım arkadaşı tarafından incelenir
3. `*.db` dosyaları asla commit edilmez; herkes kendi yerelini migration ile üretir
4. Çalışmaya başlamadan önce `git pull origin develop`
5. Commit mesajları: `feat(motor): between operatörü eklendi` biçiminde

### 18.5 Günlük ritim

- **Her sabah 10 dk ayakta toplantı:** dün ne yaptım / bugün ne yapacağım /
  neyde takıldım
- **Haftada bir entegrasyon günü:** tüm dallar `develop`'a birleştirilir ve
  uçtan uca senaryo baştan sona denenir
- **30 dakika kuralı:** 30 dakikada çözülemeyen sorun ekibe taşınır

### 18.6 Geliştirme geçmişi (commit özeti)

| Commit | Konu |
| --- | --- |
| `6e62287` | Platform iskeleti — katmanlar, entity'ler, kural motoru çekirdeği |
| `3431146` | CS0108 düzeltmesi — `ConditionOperators.Equals` çakışması |
| `bd90ac4` | Windows IPv6 sorunu — backend adresi varsayılanı `127.0.0.1` |
| `6e77f60` | Sıfırdan kurulum rehberi (`KURULUM.md`) |
| `c9b8522` | 5 farklı alan için 500+ satırlık kirli örnek veri seti |
| `b3d2949` | Otomatik temizlik önerileri (elle + otomatik + tek tek mod) |
| `2e33efe` | 6 UML diyagramı (use-case, mimari, ER, sınıf, sekans) |
| `a18ed18` | Hedef ER şeması, dışa aktarılabilir formatlar |
| `9c24ee0` | DBML şema tanımı |
| `2184f4a` | İç içe koşul ağacı, ara bağlaçlar ve sürükle-bırak |

---

## 19 · Sonuç

DataFlow, "bozuk veriyi elle temizleme" problemini **tekrarlanabilir ve
izlenebilir** bir sürece dönüştürür. Projenin teknik olarak öne çıkan üç
katkısı vardır:

**1. Şemasız veri kabulü ile tip zorlama katmanının birlikte çalışması.**
Sistem, kolon yapısını önceden bilmeden veri kabul eder; ardından
`ValueHelper` katmanı `"1.250,50 TL"` gibi kirli değerleri karşılaştırılabilir
CLR tiplerine indirger. Bu ikisi olmadan kural motoru çalışamazdı.

**2. Kural motorunun pipeline mimarisi.** Kuralların sıralı çalışması ve bir
kuralın çıktısının bir sonrakine girdi olması, "önce boşlukları doldur, sonra
segmentle" gibi bağımlı kurguları mümkün kılar. Her adımın ayrı raporlanması,
sistemin kara kutu olmamasını sağlar.

**3. Bağımlılık kırıcı sözleşmeler.** `GET /api/rules/catalog` ucu ve
`types.ts` dosyası sayesinde arayüz ve motor ekipleri birbirini beklemeden
paralel çalışabildi. Motor yeni bir aksiyon kazandığında arayüzde hiçbir
değişiklik gerekmiyor — bu, mimarinin gerçek bir testidir.

Mimari kararlar (katman ayrımı, Factory ve Strategy kalıpları, arayüz tabanlı
DI) sistemi **genişlemeye açık** bırakmıştır: yeni bir dosya formatı eklemek
tek bir sınıf yazmayı, yeni bir dönüşüm aksiyonu eklemek tek bir `case` bloğu
eklemeyi gerektirir. Her iki durumda da mevcut kodun hiçbir satırı
değiştirilmez.

---

## 20 · Ekler

### Ek A · Dosya envanteri (backend)

| Dosya | Satır | Görevi |
| --- | --- | --- |
| `Concrete/Services/DataService.cs` | 350 | Yükleme, okuma, işleme, dışa aktarım iş akışı |
| `Concrete/Rules/RuleEngine.cs` | 253 | Kural pipeline'ı, yürütme raporu üretimi |
| `Common/ValueHelper.cs` | 251 | Tip zorlama: sayı/tarih/boolean ayrıştırma, karşılaştırma |
| `Dtos/Rules/RuleDtos.cs` | 245 | Kural modeli, operatör ve aksiyon sabitleri, etiketler |
| `Seed/DbSeeder.cs` | 199 | Demo kullanıcılar ve 3 sistem şablonu |
| `Concrete/Rules/ConditionEvaluator.cs` | 186 | Koşul ağacı değerlendirme, bağlaç önceliği |
| `Concrete/Rules/RuleSuggester.cs` | 176 | Otomatik temizlik önerileri (6 sinyal) |
| `Concrete/Rules/ActionExecutor.cs` | 167 | 25 aksiyonun uygulanması |
| `Controllers/DataController.cs` | 142 | Veri uçları |
| `Controllers/RulesController.cs` | 137 | Katalog ve şablon uçları |
| `Common/DataQualityAnalyzer.cs` | 133 | Kalite profili ve skor hesabı |
| `Extensions/ServiceRegistration.cs` | 132 | DI, JWT, CORS, Swagger kayıtları |
| `Concrete/Services/AuthService.cs` | 130 | Giriş, kayıt, JWT üretimi |
| `Concrete/Parsers/CsvFileParser.cs` | 98 | CSV okuma, ayırıcı tespiti, başlık normalizasyonu |
| `Concrete/Parsers/JsonFileParser.cs` | 95 | JSON okuma, düzleştirme |
| `Context/AppDbContext.cs` | 70 | EF Core yapılandırması, indeksler, ilişkiler |
| `Concrete/Parsers/ExcelFileParser.cs` | 66 | XLSX/XLS akış tabanlı okuma |
| `Program.cs` | 65 | Uygulama başlangıcı, middleware sırası |
| `Middleware/ExceptionHandlingMiddleware.cs` | 64 | Merkezi hata yönetimi |
| `Common/DatasetModel.cs` | 58 | Şemasız veri modeli |

### Ek B · Dosya envanteri (frontend)

| Dosya | Satır | Görevi |
| --- | --- | --- |
| `components/RuleBuilder.tsx` | 1.159 | Kural sihirbazı, iç içe gruplar, sürükle-bırak |
| `lib/ruleFormula.ts` | 816 | Formül dili: tokenizer, parser, yazıcı |
| `app/panel/veri-setleri/[id]/Workspace.tsx` | 716 | Kural stüdyosu ana ekranı |
| `app/panel/yukle/UploadPanel.tsx` | 299 | Dosya yükleme + POST ile gönderme |
| `components/ui.tsx` | 254 | Tasarım sistemi bileşenleri |
| `lib/types.ts` | 200 | API sözleşmesinin TypeScript karşılığı |
| `app/panel/Overview.tsx` | 189 | Genel bakış özet kartları |
| `components/SuggestionsPanel.tsx` | 170 | Otomatik öneri listesi |
| `app/panel/gecmis/HistoryList.tsx` | 167 | İşlem geçmişi |
| `app/panel/veri-setleri/DatasetList.tsx` | 155 | Veri seti listesi |
| `components/QualityPanel.tsx` | 126 | Kalite raporu görünümü |
| `components/ExecutionReport.tsx` | 91 | Adım adım yürütme raporu |
| `components/DataTable.tsx` | 86 | Veri tablosu |
| `app/api/backend/[...path]/route.ts` | 72 | BFF vekili |
| `lib/api.ts` | 71 | İstemci API katmanı |
| `proxy.ts` | 38 | Rota koruması |

### Ek C · İlgili dokümanlar

| Doküman | İçerik |
| --- | --- |
| [README.md](../README.md) | Proje tanıtımı ve hızlı başlangıç |
| [KURULUM.md](../KURULUM.md) | Sıfırdan kurulum rehberi (Windows) |
| [docs/MIMARI.md](MIMARI.md) | Sistem mimarisi özeti |
| [docs/API-SOZLESMESI.md](API-SOZLESMESI.md) | API sözleşmesi |
| [docs/UML.md](UML.md) | 6 UML diyagramı (use-case, bileşen, ER, sınıf, sekans) |
| [docs/IS-DAGILIMI.md](IS-DAGILIMI.md) | İş dağılımı ve zaman planı |
| [docs/SUNUM-ICERIGI.md](SUNUM-ICERIGI.md) | 14 slaytlık sunum içeriği |
| [docs/erd.dbml](erd.dbml) | Veritabanı şeması (DBML formatı) |
| [docs/erd-schema.json](erd-schema.json) | Veritabanı şeması (JSON) |

### Ek D · Sözlük

| Terim | Anlamı |
| --- | --- |
| **BFF** | Backend For Frontend — arayüze özel, token ve adres gizleyen vekil katman |
| **Dry-run** | Kuru çalıştırma — sonucu kaydetmeden önizleme |
| **DTO** | Data Transfer Object — katmanlar arası veri taşıyan nesne |
| **EAV** | Entity-Attribute-Value — şemasız verinin ilişkisel alternatifi |
| **IDOR** | Insecure Direct Object Reference — kimlik değiştirerek başkasının verisine erişme açığı |
| **JWT** | JSON Web Token — imzalı, durumsuz kimlik belirteci |
| **Pipeline** | Veri işleme hattı — her adımın çıktısı bir sonrakinin girdisi |
| **ReDoS** | Regular expression Denial of Service — kötü desenle sunucuyu kilitleme |
| **Schema-less** | Şemasız — kolon yapısı önceden tanımlanmayan veri saklama |
| **Timing attack** | Zamanlama saldırısı — yanıt süresinden bilgi çıkarma |

---

*Bu rapor, depodaki kaynak kodun 31 Ağustos 2026 tarihli hali incelenerek
hazırlanmıştır. Kod örnekleri ve satır sayıları o tarihteki gerçek dosyalara
aittir.*
