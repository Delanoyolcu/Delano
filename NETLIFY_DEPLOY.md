# Netlify Deploy Rehberi

Bu proje Netlify Blobs Store kullanarak kalıcı veri saklama sağlar.

## Deploy Adımları

### 1. GitHub'a Push
```bash
git add .
git commit -m "Netlify deploy hazırlığı"
git push origin main
```

### 2. Netlify'de Site Oluşturma

1. [Netlify Dashboard](https://app.netlify.com)'a giriş yapın
2. "Add new site" → "Import an existing project"
3. GitHub repository'nizi seçin
4. Build ayarları:
   - **Build command:** `npm install`
   - **Publish directory:** `.` (nokta)
   - **Functions directory:** `netlify/functions` (otomatik algılanır)

### 3. Netlify Blobs Store Aktivasyonu

Netlify Blobs Store otomatik olarak çalışır, ekstra yapılandırma gerekmez!

**Not:** İlk deploy'dan sonra Netlify Blobs Store otomatik olarak aktif olur. Eğer hata alırsanız:

1. Netlify Dashboard → Site Settings → Functions
2. "Blobs" sekmesine gidin
3. Store'un aktif olduğundan emin olun

### 4. Deploy

Netlify otomatik olarak deploy edecek. İlk deploy'dan sonra:

1. Site URL'inizi açın: `https://lighthearted-meringue-bba6d8.netlify.app`
2. `/api/data` endpoint'inin çalıştığını kontrol edin
3. Verilerin kalıcı olarak saklandığını test edin

## Test

Deploy sonrası test etmek için:

1. Site'ı açın ve bir yolcu ekleyin
2. Sayfayı yenileyin - veriler kalıcı olmalı
3. Farklı bir cihazdan/browser'dan açın - aynı veriler görünmeli

## Sorun Giderme

### Veriler kayboluyor
- Environment variables'ın doğru eklendiğinden emin olun
- Netlify Functions loglarını kontrol edin (Site → Functions → Logs)

### API endpoint çalışmıyor
- `netlify.toml` dosyasının doğru olduğundan emin olun
- Redirect'in doğru yapılandırıldığını kontrol edin
- Browser console'da hata var mı bakın

### Build hatası
- `package.json`'da `@netlify/blobs` dependency'sinin olduğundan emin olun
- Node version'un 18+ olduğunu kontrol edin

## Alternatif: Supabase Kullanımı

Eğer Netlify Blobs yerine Supabase kullanmak isterseniz:

1. [Supabase](https://supabase.com)'de ücretsiz hesap oluşturun
2. Yeni bir proje oluşturun
3. `netlify/functions/api-data.js` dosyasını Supabase client ile güncelleyin
4. Environment variables'a Supabase URL ve API key ekleyin

## Notlar

- Netlify Blobs Store ücretsiz tier'da sınırlıdır (aylık 100MB)
- Production için Supabase veya MongoDB Atlas gibi external database önerilir
- Veriler şifrelenmiş olarak saklanır
