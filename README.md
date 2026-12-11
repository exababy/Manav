# YNS TARIM – Manav Satış & Fiş Uygulaması

Her gün işletmelere (lokanta, market, otel…) sebze/meyve satan manav için web tabanlı,
**iOS ve Android'de uygulama gibi çalışan (PWA)** satış, müşteri, tahsilat ve fiş programı.

## Özellikler

- **Şifre ile giriş** – telefon kilit ekranı gibi rakam tuş takımı (varsayılan şifre: `1234`)
- **Müşteri seçimi** – en üstte müşteri adıyla arama/seçim, bakiye anında görünür
- **Satış** – ürünler resimli kare kutular halinde; ürüne dokununca
  **KG / KASA / ADET** seçimi, miktar ve **o müşteriye en son satılan fiyat otomatik** gelir
  (yoksa son satış fiyatı, o da yoksa ürün kartındaki fiyat). Fiyat değiştirilebilir.
  Kaydet → sonraki ürün → en sonda **Satışı Kaydet** ile tutar müşteri bakiyesine eklenir.
- **Fiş tarihi** – sepette Not'un altındaki Tarih alanıyla geçmiş tarihli fiş girilebilir
  (varsayılan bugün; saat kayıt anının saati olur).
- **Ödeme** – satış anında Veresiye / Nakit / Havale (kısmi ödeme desteklenir),
  ayrıca **Tahsilat** ekranı: Nakit / Havale-EFT
- **Fiş** – örnek fiş tasarımında (firma, BelgeNo/Tarih/Saat kutusu, kalemler, Tutar,
  İskonto, Gen. Toplam, "Yalnız … TL … Krş", "Mali Değeri Yoktur", önceki/yeni bakiye)
  - **PDF** (58 / 80 mm termal görünüm, Türkçe karakterli)
  - **ESC POS** – Android'de **RawBT** uygulamasına doğrudan gönderim
  - **Yazdır** – sistem yazdırma (Android "ESC POS Print Service", iPhone AirPrint)
  - **Bluetooth** – Android Chrome'dan BLE termal yazıcıya doğrudan ESC/POS
  - **Paylaş** – PDF'i WhatsApp / yazıcı uygulamasına gönderme
- **Fiş düzenleme** – kayıtlı satış fişinde "Düzenle": her ürün ayrı satırda
  **Birim / Miktar / Fiyat** olarak değiştirilir, ürün eklenip çıkarılabilir; iskonto, ödeme
  şekli, not ve tarih güncellenir. Belge no ve müşteri korunur, bakiye otomatik düzelir.
  (Yönetici yetkisi gerekir)
- **Tahsilat şekilleri** – Nakit, Havale/EFT, **Kredi Kartı** ve **Çek**. Çekte vade tarihi (zorunlu),
  çek no, banka, şube ve keşideci kaydedilir; makbuzda yazdırılır.
- **Çek takibi** – Ana sayfa → Çekler: portföydeki, vadesi geçen, 7 gün içinde vadesi gelen, tahsil edilen,
  ciro edilen ve karşılıksız çekler. Durum değiştirme (tahsil edildi / ciro et (kime) / karşılıksız / portföye
  geri al). **Karşılıksız** işaretlenen çekin tutarı müşteri borcuna geri eklenir; geri alınırsa tekrar düşülür.
  Vadesi geçen / yaklaşan çekler için ana sayfada uyarı çıkar.
- **Rapor yazdırma** – Raporlar sayfasındaki özet (satış, tahsilat dağılımı, ürün ve müşteri bazında) ve
  müşteri bazında satış raporu fiş görünümünde yazdırılır / PDF olarak paylaşılır.
- **Ürünler** – resim (kamera/galeri), emoji, kategori, KG/KASA/ADET fiyatları, KDV
- **Toplu ürün ekleme** – 70+ hazır sebze/meyve listesinden "Tümünü Seç → Ekle"
  veya `Ad; Birim; Fiyat` formatında liste yapıştırma
- **Müşteri ekstre**, **günlük fişler** (tekrar yazdırma, iptal), **raporlar**
  (ürün/müşteri bazında satış, nakit/havale tahsilat, toplam alacak); müşteri bazındaki satış
  raporu da fiş gibi yazdırılıp paylaşılabilir
- **Kullanıcılar** – Yönetici / Personel (personel iptal ve ayar değiştiremez)
- **Veritabanı** – varsayılan **SQLite**, `.env` ile **MySQL**'e geçilebilir
- **Hız testi** – *Ayarlar* ekranında sunucu ve veritabanı yanıt süresini ölçer

## Teknolojiler

- Sunucu: Node.js, Express, `better-sqlite3` / `mysql2`, `pdfkit` (PDF fiş), kendi ESC/POS üreticisi
- Arayüz: derleme gerektirmeyen ES modülleri (`public/js`), service worker, Web Bluetooth
- Demo derlemesi: `esbuild` (yalnızca GitHub Pages sürümü için)

## Kurulum

Gereksinim: Node.js 18+

```bash
npm install
cp .env.example .env   # isteğe bağlı
npm start              # http://localhost:3000
```

İlk açılışta şifre **1234**'tür; *Ayarlar → Şifremi Değiştir* bölümünden değiştirin.
Firma adı (YNS TARIM), şube, telefon ve fiş ayarları *Ayarlar* ekranındadır.

### MySQL kullanmak

`.env` dosyasında:

```
DB_CLIENT=mysql
MYSQL_HOST=127.0.0.1
MYSQL_USER=root
MYSQL_PASSWORD=...
MYSQL_DATABASE=yns_tarim
```

Veritabanı ve tablolar ilk çalıştırmada otomatik oluşturulur.

### Ortam değişkenleri

`.env` dosyası `server/config.js` tarafından okunur; hepsi isteğe bağlıdır.

| Değişken | Açıklama | Varsayılan |
|---|---|---|
| `PORT` | Sunucu portu | `3000` |
| `TZ` | Fiş tarih/saatinde kullanılan saat dilimi | `Europe/Istanbul` |
| `DB_CLIENT` | `sqlite` veya `mysql` | `sqlite` |
| `SQLITE_FILE` | SQLite dosya yolu | `./data/manav.db` |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | MySQL bağlantısı | — |
| `APP_SECRET` | Oturum anahtarı; boşsa otomatik üretilip veritabanına kaydedilir | boş |

Veriler `data/` (SQLite) ve `uploads/` (ürün resimleri) klasörlerinde tutulur; ikisi de git'e girmez,
yedek alırken bu klasörleri kopyalayın.

## GitHub Pages demo

GitHub Pages sadece statik dosya sunduğu için Pages'te **sunucusuz demo** çalışır:
aynı arayüz, veriler tarayıcıda (localStorage) saklanır, PDF ve ESC/POS fişler
tarayıcıda üretilir. Demo şifresi **1234**. Gerçek kullanımda (ortak veri, birden fazla
telefon) uygulama Node.js sunucusunda çalıştırılmalıdır.

- Yerel derleme: `npm run build:pages` → `dist/`
- Otomatik yayın: `.github/workflows/pages.yml` (her push'ta testleri çalıştırır, derler ve yayınlar)
- İlk sefer: GitHub → **Settings → Pages → Source: GitHub Actions**

## Telefona yükleme

Uygulamayı bir sunucuda **HTTPS** ile yayınlayın (ör. VPS + nginx, Render, Railway).

- **Android (Chrome):** menü ⋮ → *Uygulamayı yükle / Ana ekrana ekle*
- **iPhone (Safari):** Paylaş → *Ana Ekrana Ekle*

Mağaza (Play Store / App Store) uygulaması gerekirse `capacitor.config.json` hazırdır:

```bash
npm i -D @capacitor/cli @capacitor/core @capacitor/android @capacitor/ios
# capacitor.config.json içindeki server.url'yi kendi adresinizle değiştirin
npx cap add android && npx cap open android
npx cap add ios && npx cap open ios
```

## Termal yazıcı ipuçları

| Cihaz | Yöntem |
|---|---|
| Android + Bluetooth yazıcı | **RawBT** uygulamasını kurun, yazıcıyı RawBT'de seçin → fişte "ESC POS (RawBT)" |
| Android + ESC POS Print Service | Fişte "Yazdır" → yazıcıyı seçin |
| Android Chrome + BLE yazıcı | Fişte "Bluetooth" (ilk seferde cihaz seçilir) |
| iPhone + BLE (Bluetooth 4.0) yazıcı | App Store'dan ücretsiz **Bluefy** uygulamasını kurun → fişte **"Bluefy ile Yazdır"**. Bluefy sadece o fişin yazdırma sayfasıyla açılır; ilk seferde yazıcı seçilir, sonra hatırlanır |
| iPhone + AirPrint/Wi-Fi yazıcı | "Yazdır" (AirPrint) veya "Paylaş" ile PDF'i yazıcı uygulamasına gönderin |

> iPhone, sadece Klasik Bluetooth (SPP) kullanan yazıcılara hiçbir uygulamayla bağlanamaz (Apple kısıtlaması).
> Yazıcının BLE destekleyip desteklemediğini iPhone'da "nRF Connect" / "LightBlue" uygulamasıyla tarayarak görebilirsiniz.

Türkçe karakterler bozuk çıkarsa *Ayarlar → Yazıcı* bölümünden kod sayfasını değiştirin
(13 → 12 / 36 / 61) veya "Sadeleştir (ş→s)" seçin. Kağıt genişliği 58/80 mm seçilebilir.

## Geliştirme

```bash
npm run dev   # dosya değişince yeniden başlar
npm test      # API, bakiye ve fiş çıktısı testleri
```

```
server/            Express API
  db/              SQLite/MySQL katmanı, şema, ilk veriler
  lib/             fiş modeli, PDF, ESC/POS, tutarı yazıya çevirme
  routes/api.js    tüm uç noktalar
  index.js         uygulama girişi, statik dosyalar ve dosya sürümleme (?v=)
  config.js        .env okuma ve ayarlar
public/            PWA arayüz (derleme gerektirmez)
demo/backend.js    GitHub Pages demosu için tarayıcıda çalışan API (localStorage)
scripts/           build-pages.js: demo sürümünü dist/ klasörüne derler
fonts/             PDF için DejaVu fontları (Türkçe karakter)
test/              node:test ile API testleri
```
