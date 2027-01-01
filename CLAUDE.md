# CLAUDE.md — checkyourwrite

> Bu dosya Claude Code'un projeyi doğru anlaması için hazırlandı. Kodun **gerçek hali** her zaman
> bu dosyadan önceliklidir — burada bir çelişki görürsen kodu esas al ve bu dosyayı güncelle.
> Bu dosya "neden böyle yapıldı" ve "nelere dikkat" bilgisini taşır; kod ise "ne var"ı gösterir.

---

## 1. Proje nedir

**checkyourwrite.com** — Türk kullanıcılara yönelik, Almanca öğrenme ve yazı düzeltme platformu.
Arayüz dili Türkçe; içerik/çıktılar Almanca. Ana bileşenler:

- **Metin düzeltici** (ana sayfa): Kullanıcı Almanca metin yazar; AI gramer, yazım, noktalama,
  büyük/küçük harf hatalarını bulur, düzeltir, puan verir, eşanlamlı önerir (Premium).
- **Çeviri Oyunu** (`/game`): Türkçe cümle çıkar, kullanıcı Almancaya çevirir (yazarak veya
  mikrofonla konuşarak); kelime kelime karşılaştırma, puan, seri, hata defteri, story görseli paylaşımı.
- **Hesabım / Dashboard** (`/dashboard.html`): Profil, abonelik yönetimi, geçmiş, Pro özellikleri
  (ilerleme grafiği, flashcard, kelime listesi PDF).
- **Kaynaklar**: Çok sayıda Almanya rehberi PDF'i (vize, üniversite, YKS, Ausbildung, Sperrkonto,
  ev bulma, sağlık sigortası vb.) — ücretsiz indirilebilir.
- **Mündlich Pratik**: Girişli TÜM kullanıcılara açık (admin-only DEĞİL). AI değerlendirme kotası: günde 2 (free) / 100 (premium) / sınırsız (pro) — `oralQuota.js` (`pro: null` = sınırsız). Kapı yalnızca JWT (login) + kota; backend'de admin allowlist yok. **Ses→yazı:** konuşurken ücretsiz tarayıcı tanıması (canlı önizleme); kayıt durunca ses `api/transcribe.js` → **Whisper** ile doğru metne çevrilir (aksanlı Almanca için). `OPENAI_API_KEY` yoksa otomatik tarayıcı metnine düşer.

Sahibi: Yusuf. YouTube (`@deutschlandyusuf`) ve Instagram (`@deutschlandyusuf`) üzerinden içerik üretiyor.

---

## 2. Teknik yığın

- **Hosting / Deploy:** Vercel. `git push` → otomatik deploy. (Ayrı bir deploy komutu yok.)
- **Veritabanı:** MongoDB (Mongoose). Bağlantı `MONGODB_URI` env'i, `api/_lib/db.js` içinden `connectDB()`.
- **Auth:** **Kendi sistemimiz** — e-posta ile 6 haneli doğrulama kodu → kendi JWT'miz.
  **SUPABASE KULLANILMIYOR.** (Aşağıda kritik not var, mutlaka oku.)
- **Ödeme:** Stripe (Payment Links + Customer Portal + Webhook).
- **Frontend:** Vanilla HTML/CSS/JS. Framework yok (React/Next yok). Her sayfa tek bir `.html` dosyası,
  CSS `<style>` içinde, JS `<script>` içinde gömülü. Google Fonts dış kaynak.
- **Mail:** Nodemailer + Gmail (`EMAIL_USER` / `EMAIL_PASS`). Hoş geldin maili için.

---

## 3. Dosya yapısı (repo kökü)

```
/
├── index.html          → Ana sayfa (düzeltici + Premium modal + email login modal). Nav "📚 Kaynaklar" artık /kaynaklar'a gider.
├── dashboard.html      → Hesabım/Profil (abonelik yönetimi, Pro özellikleri). Girişten sonra index'teki "👤 Profilim" butonu buraya götürür.
├── kuendigen.html      → §312k BGB "Kündigungsbutton": GİRİŞSİZ iptal formu (Almanya yasal zorunluluğu)
├── about.html, privacy.html, muendlich.html
├── muendlich-levels.js → Mündlich pratik seviye/konu tanımları (frontend kullanır)
├── game/
│   └── index.html      → Çeviri Oyunu (temiz URL: /game)
├── kaynaklar/
│   └── index.html      → Kaynaklar (temiz URL: /kaynaklar): PDF rehberleri, canlı arama + kategori filtresi + JSON-LD SEO. (Eskiden index.html içinde #resources-page JS-toggle'dı; 2026-12-31'de ayrı sayfaya taşındı.)
├── api/                → Vercel serverless functions (PRODUCTION backend — gerçekte çalışan bu)
│   ├── _lib/
│   │   ├── db.js        → connectDB()  (MongoDB bağlantısı)
│   │   ├── models.js    → Mongoose: User, Subscription, Correction, OralSession, CancellationRequest, RateLimit
│   │   ├── auth.js      → verifyAuth(req)  → JWT doğrular, { userId, email } döner
│   │   ├── rateLimit.js → hit()/clientIp()/hashKey() — Mongo TTL tabanlı hız sınırı (spam koruması)
│   │   └── oralQuota.js → Mündlich günlük AI değerlendirme kotası
│   ├── auth/
│   │   ├── send-verification.js  → e-postaya 6 haneli kod gönderir
│   │   └── verify-code.js        → kodu doğrular, JWT üretir
│   ├── user/
│   │   ├── profile.js       → kullanıcı profili (plan dahil) döner
│   │   ├── corrections.js   → düzeltme geçmişi
│   │   └── mistakes.js      → hata defteri (oyun için; cihazlar arası senkron, timestamp-merge)
│   ├── stripe/
│   │   ├── portal.js        → Stripe Customer Portal (GİRİŞLİ iptal/plan değiştir)
│   │   ├── kuendigung.js    → GİRİŞSİZ iptal (kuendigen.html'den): Stripe cancel_at_period_end + CancellationRequest + Textform mail
│   │   └── webhook.js       → Stripe olaylarını dinler, Mongo'yu günceller (TEK doğruluk kaynağı)
│   ├── analyze.js           → metin düzeltme (AI çağrısı)  ✅ konum: api/analyze.js (kökte)
│   ├── oral-sessions.js     → Mündlich pratik oturumları (girişli tüm kullanıcılar; GET/POST — admin-only DEĞİL)
│   ├── oral-feedback.js     → Mündlich pratik AI geri bildirimi (ANTHROPIC_API_KEY, kota düşer)
│   └── transcribe.js        → Ses→yazı (Whisper, OPENAI_API_KEY); girişli; günlük abuse limiti 80; key yoksa 503→tarayıcıya düşer
├── backend/            → ⚠️ ESKİ / KULLANILMAYAN standalone Express sunucusu (aşağıdaki nota bak)
└── *.pdf               → Almanya rehberleri
```

> **Reconciliation (kodla karşılaştırıldı, güncel):**
> - `mistakes.js` → **`api/user/mistakes.js`** (2026-10-07'de kökten taşındı: kökteyken `../_lib` importları kırıktı
>   ve oyunun çağırdığı `/api/user/mistakes` 404 veriyordu).
> - `backend/` Vercel deploy'undan `.vercelignore` ile hariç tutuluyor (içindeki `.env` canlı sitede açıktaydı).
> - CLAUDE.md'de eksik olan iki endpoint eklendi: **`api/oral-sessions.js`** ve **`api/oral-feedback.js`**
>   (Mündlich pratik). **DÜZELTME (2026-12-31):** Bunlar admin-only DEĞİL — her ikisi de sadece
>   `verifyAuth` (login) + kota ister; kodda `ADMIN_EMAILS`/admin allowlist yok. Mündlich girişli
>   tüm kullanıcılara açık (kota: 3/10/50).
> - `analyze.js` konumu doğrulandı: **`api/analyze.js`**.
> - `auth.js` `verifyAuth` aslında `{ userId, email }` döner (sadece `userId` değil).
>
> **Denetim (2026-12-31): İKİ İPTAL AKIŞI — tutarlı, çelişki yok.**
> - `dashboard.html` → `portalAc('cancel')` → `portal.js` → Stripe Customer Portal (girişli).
> - `kuendigen.html` → `kuendigung.js` → `stripe.subscriptions.update({cancel_at_period_end:true})` (girişsiz, §312k BGB).
> - İKİSİ DE Mongo'yu doğrudan DEĞİL, aynı `customer.subscription.updated` webhook'u üzerinden günceller
>   → webhook tek doğruluk kaynağı, çifte yazma yok. `kuendigung.js` ek olarak `CancellationRequest`
>   (yasal ispat) yazar ve Textform onay maili atar. `models.js` `CancellationRequest` + `RateLimit`'i ihraç eder (import sağlam).
> - Küçük not: `kuendigung.js` önce Stripe'ı iptal eder, sonra kayıt/mail yapar; sonraki adım patlarsa
>   kullanıcı 500 görür ama iptal gerçekleşmiştir (nadir; sağlamlaştırılabilir).
> - Bölüm 6 şemaları bu denetimde güncellendi (yeni User alanları + CancellationRequest + RateLimit eklendi).
>
> **⚠️ `backend/` klasörü hakkında (ÖNEMLİ):** Bu klasör, `api/` serverless fonksiyonlarından **ayrı**,
> eski bir **standalone Express sunucusudur** (`server.js` → `PORT 5000`, CommonJS `require`, kendi
> `models/` [bcrypt'li `User.js`], `routes/auth|user|stripe`, `middleware/auth.js`). Vercel bunu
> **deploy etmez** — production tamamen `api/` altındaki serverless fonksiyonlarla çalışır. `backend/`
> muhtemelen ilk mimariden kalma; **değişiklikleri `api/` altında yap**, `backend/`'i canlı sanma.
> (İki ayrı auth/model kopyası olması kafa karıştırır; ileride `backend/` silinebilir/arşivlenebilir.)

---

## 4. ⚠️ KRİTİK KURALLAR VE TUZAKLAR

Bunlar geçmişte gerçekten sorun çıkardı. Yeni kod yazarken mutlaka uy:

### 4.1 Auth — Supabase DEĞİL, kendi JWT + Mongo
- Yeni bir korumalı endpoint yazarken **`import { verifyAuth } from '../_lib/auth.js'`** kullan.
- Kalıp (bkz. `api/user/profile.js`):
  ```js
  const auth = verifyAuth(req);
  if (!auth) return res.status(401).json({ ... });
  const user = await User.findById(auth.userId)...;
  ```
- Frontend'de token: **`localStorage.getItem('checkyourwrite_jwt_token')`**, header'a `Authorization: Bearer <token>`.
- **Geçmiş hata:** `portal.js` ilk hali Supabase (`@supabase/supabase-js`) ile yazılmıştı → paket
  yüklü olmadığı için `ERR_MODULE_NOT_FOUND` verdi + zaten yanlış auth sistemiydi. Supabase'e ait
  hiçbir şey (client, token doğrulama) bu projede KULLANILMAZ.

### 4.2 Stripe API sürümü: `2026-04-22.dahlia` — iptal tespiti değişti
- Bu yeni sürümde "dönem sonunda iptal" yapınca **`cancel_at_period_end` artık `true` OLMUYOR**;
  bunun yerine **`cancel_at`** alanına iptal tarihi (unix timestamp) yazılıyor.
- Doğru iptal tespiti (webhook `customer.subscription.updated` içinde):
  ```js
  const cancelScheduled =
    !!subscription.cancel_at_period_end || subscription.cancel_at != null;
  ```
- **Geçmiş hata:** Sadece `cancel_at_period_end`'e bakıldığında Mongo'ya yanlışlıkla `false` yazıldı.
  Yukarıdaki iki-yönlü kontrol hem yeni hem eski API sürümünde çalışır.

### 4.3 Vercel env değişkenleri
- Env eklendiğinde/değiştiğinde **otomatik uygulanmaz — yeniden deploy (Redeploy) gerekir.**
- `NEXT_PUBLIC_SITE_URL` = `https://www.checkyourwrite.com`
  - **Başında `https://` olmalı**, **sonunda `/` OLMAMALI.**
  - **Geçmiş hata:** Bu env tanımsızken `return_url` `undefined/dashboard.html` oldu →
    Stripe "Invalid URL: An explicit scheme (such as https) must be provided" (500) verdi.
- Diğer env'ler (Projects seviyesinde): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `MONGODB_URI`, `JWT_SECRET`, `EMAIL_USER`, `EMAIL_PASS`, `ANTHROPIC_API_KEY` (analyze + oral-feedback),
  `OPENAI_API_KEY` (Whisper ses→yazı, `api/transcribe.js`; yoksa Mündlich sadece tarayıcı tanımasına düşer).
- Env'ler test/live ayrımı Stripe tarafında ayrıdır; portal ayarları ve webhook her iki modda da kurulu olmalı.

### 4.4 Temiz URL'ler (Vercel klasör yöntemi)
- `.html` uzantısını gizlemek için `sayfa/index.html` klasör yapısı kullanılıyor
  (örn. `game/index.html` → `/game`, `kaynaklar/index.html` → `/kaynaklar`). Vercel bunu otomatik bağlar.
- Klasöre taşınan dosyada iç linkler **kök-göreli** olmalı (`/game`, `/api/...`, `/dashboard.html`)
  ki konum değişince bozulmasın.
- Eski `game.html` silindi; tüm linkler `/game`'e güncellendi.

### 4.5 Webhook 500 dönmemeli
- `webhook.js` beklenmedik hatada bile **200** döner (kritik işlemler kendi try/catch'inde).
  Sebep: 500 dönersek Stripe saatlerce retry yapar ve endpoint'i kapatabilir.
- İmza doğrulaması için **raw body** gerekli → `export const config = { api: { bodyParser: false } }`.

---

## 5. Stripe entegrasyonu (tam akış)

### Planlar
- **Premium** — €2.99/ay — price ID: `price_1U3k5JJ2CzqeTfs9MLJuUfZj`
- **Pro** — €5.99/ay — price ID: `price_1U3k5hJ2CzqeTfs9bLaXtA47`
- Fiyat/plan → `webhook.js` içindeki `PRICE_TO_PLAN` map'i. Fiyat değişirse **hem** ödeme linki/price ID
  **hem** bu map **hem** `index.html`'deki `PLAN_LINKS` güncellenmeli.

### Ödeme (yeni abonelik)
- `index.html` → `selectPlan(planId)` → Stripe Payment Link'e yönlendirir (`PLAN_LINKS`).
- Ödeme öncesi giriş zorunlu (email + JWT). Email Stripe'a `prefilled_email` ile geçirilir ki
  ödeme doğru hesaba eşleşsin.
- Public key: `pk_live_...` (canlı). `index.html` içinde.

### Abonelik yönetimi (iptal / plan değiştir)
> **İKİ iptal yolu var, ikisi de tutarlı** (webhook tek doğruluk kaynağı — bkz. bölüm 3 denetim notu):
> 1. **Girişli:** `dashboard.html` → portal (aşağıda).
> 2. **Girişsiz (§312k BGB zorunlu):** `kuendigen.html` → `POST /api/stripe/kuendigung` → Stripe'ta
>    `cancel_at_period_end:true` + `CancellationRequest` kaydı + Textform onay maili. İkisi de aynı
>    `customer.subscription.updated` webhook'uyla Mongo'yu güncelletir.
- `dashboard.html` → "İptal Et" → `portalAc('cancel')` → `POST /api/stripe/portal { flow:'cancel' }`
  → dönen `url`'e yönlendir. "Plan Yükselt" ise şu an `/index.html?plans=1`'e gidiyor (portal update
  akışı değil — çünkü Stripe portal'da "Switch plans" kapalı; açılırsa `portalAc('update')`'e bağlanabilir).
- `portal.js`:
  - `verifyAuth` ile kullanıcıyı doğrular, Mongo'dan email + `stripe_customer_id` alır.
  - Stripe customer'ı önce `stripe_customer_id` ile, yoksa email ile bulur.
  - `flow_data` ile doğrudan iptal/güncelleme ekranını açar.
  - `return_url` = `${NEXT_PUBLIC_SITE_URL}/dashboard.html`.

### Webhook (`/api/stripe/webhook`) — dinlenen 4 olay
1. `checkout.session.completed` → yeni abonelik: planı Mongo'ya yaz, hoş geldin maili (ilk kez).
2. `invoice.payment_succeeded` (+ `invoice.paid`) → yenileme: planı tazele.
3. `customer.subscription.updated` → iptal planlandı: `cancel_at_period_end` bayrağını işle
   (bkz. 4.2 — `cancel_at` kontrolü).
4. `customer.subscription.deleted` → dönem bitti: planı `free` yap, aboneliği `canceled` işaretle.

### İptal davranışı
- İptal "dönem sonunda" (at end of billing period). İptal edilince kullanıcı **dönem sonuna kadar
  Premium kalır** (bu doğru davranış; hemen `free`'ye düşmez).
- Dönem bitince Stripe `customer.subscription.deleted` gönderir → o zaman plan `free` olur.

---

## 6. Mongo şemaları (özet — kaynak: `api/_lib/models.js`)

- **User:** `email`, `password_hash`, `created_at`, `subscription_plan` (`free|premium|pro`),
  `stripe_customer_id`, `is_verified`, `verification_token(+expires)`, **`verification_attempts`** (brute-force),
  `last_login`, `usage_date`/`usage_count` (free düzeltici limiti),
  **`oral_usage_date`/`oral_usage_count`** (Mündlich günlük AI kotası, bkz. `oralQuota.js`).
  → **Not:** `User`'da `cancel_at_period_end` YOK; iptal bayrağı `Subscription`'da tutuluyor.
- **Subscription:** `user_id`, `stripe_subscription_id`, `stripe_customer_id`, `plan` (`premium|pro`),
  `status` (`active|canceled|past_due`), `current_period_start/end`, **`cancel_at_period_end`** (Boolean),
  `created_at`.
- **Correction:** `user_id`, `original_text`, `corrected_text`, `mistakes[]` (`original/suggested/rule/position`),
  `created_at`, `language`.
- **OralSession:** Mündlich pratik oturumları (mode, ai_score, kriterler, self_ratings vb.).
- **CancellationRequest:** `name`, `email`, `kind` (`ordentlich|ausserordentlich`), `reason`,
  `requested_date`, `received_at`, `matched` (abonelik bulundu mu), `subscriptions[]`, `ip`.
  → §312k BGB iptal beyanlarının yasal ispat kaydı (`kuendigung.js` yazar).
- **RateLimit:** `_id` (`"<anahtar>:<pencere>"`), `count`, `expiresAt` (Mongo TTL ile otomatik silinir).
  → Sabit pencereli hız sınırı (`rateLimit.js`).
- Serverless "OverwriteModelError" önlemi: `mongoose.models.X || mongoose.model('X', schema)`.

---

## 7. Kullanım limitleri / planlar

- Ücretsiz plan: **günde 5 hak** (metin düzeltme ve oyun için ayrı ayrı; localStorage tabanlı
  frontend sayacı + sunucu tarafında `usage_date`/`usage_count`).
- Premium/Pro: sınırsız + ekstra özellikler (eşanlamlı, telaffuz/dinle, hata geçmişi;
  Pro'da ayrıca ilerleme grafiği, flashcard, kelime listesi PDF, hata defteri cihazlar arası senkron).

---

## 8. Yapılan işler / durum

- ✅ `/game` temiz URL geçişi (klasör/index.html) + ana sayfa linkleri `/game`'e güncellendi.
- ✅ Dashboard "İptal Et" → `portalAc('cancel')` → `/api/stripe/portal`'a bağlandı (placeholder kaldırıldı).
- ✅ `portal.js` Supabase'den arındırılıp `verifyAuth` + Mongo'ya uyarlandı.
- ✅ `webhook.js`'e `customer.subscription.updated` işleme eklendi + `dahlia` API'sine göre `cancel_at` tespiti.
- ✅ `NEXT_PUBLIC_SITE_URL` env'i eklendi.
- ✅ Uçtan uca canlı test edildi: ödeme → portal → iptal → webhook 200 → Mongo `cancel_at_period_end: true`.
- ✅ **(2026-12-31) Koyu emerald bold tema:** tüm sayfalarda (index, game, dashboard, kuendigen, muendlich)
  turuncu (#FFB224) vurgu → emerald (#34D399/#10B981), Plus Jakarta Sans fontlar. Sadece CSS; JS/markup/ID aynı.
- ✅ **(2026-12-31) `/kaynaklar` sayfası:** PDF rehberleri ayrı temiz-URL sayfaya taşındı (canlı arama +
  kategori + JSON-LD SEO + sitemap). index.html'den eski `#resources-page` bloğu kaldırıldı.

### Ertelenen / açık işler
- ⏸ **Pause (aboneliği duraklatma):** Stripe portal bunu sunmuyor; ayrı custom buton + `pause_collection`
  gerektirir. Şimdilik ertelendi.
- 🔲 **Dashboard iptal rozeti (opsiyonel):** `cancel_at_period_end: true` olduğunda "Aboneliğin
  X tarihinde sona erecek" rozeti göstermek. Veri hazır (Subscription'da), sadece profile endpoint'ine
  eklenip dashboard'da gösterilmesi kalıyor.
- 🔲 **"Plan Yükselt" portal update akışı:** Stripe portal'da "Switch plans" açılırsa
  `upgradePlan()` → `portalAc('update')`'e bağlanabilir.

---

## 9. Çalışma prensipleri (Claude Code için)

- **Deploy:** `git push` yeter, Vercel otomatik alır. Ayrı deploy komutu arama.
- **Değişiklik onayı:** Kullanıcı her dosya değişikliği/komut için onay bekliyor — açıkça göster,
  onaysız push yapma.
- **Panel işleri kullanıcıda:** Vercel env, Stripe ayarları/refund, Mongo veri kontrolü ve tarayıcı
  testleri Claude Code'un doğrudan erişimi dışında — bunları kullanıcıya net adımlarla söyle.
- **Gizli bilgi:** Kod içine asla gerçek secret (Stripe secret key, Mongo URI, JWT secret) yazma;
  hep env'den oku. `pk_live` public key frontend'de olması normaldir (public'tir).
- **Kod gerçeği > bu dosya:** Bir çelişki görürsen kodu esas al, sonra bu CLAUDE.md'yi güncelle.

---

## 10. İlk oturumda yapılacak (öneri)

Claude Code'a ilk iş olarak şunu yaptır:
> "Repo'yu baştan sona tara. Bu CLAUDE.md'deki dosya yapısını, endpoint isimlerini ve şemaları
> gerçek kodla karşılaştır; yanlış/eksik olanları düzelt. Özellikle `api/` altındaki tüm endpoint'leri,
> `backend/` klasörünün içeriğini ve `analyze.js`'in gerçek konumunu doğrula."

Böylece bu dosya kodun gerçeğiyle %100 hizalanır.
