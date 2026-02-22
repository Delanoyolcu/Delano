# Turizm Acentesi - Yolcu Yönetim Sistemi

Yolcu bilgilerini yönetmek için geliştirilmiş web uygulaması.

## Özellikler

- Yolcu ekleme, düzenleme, silme
- Pasaport ve vize takibi
- Havayolu mil kartı yönetimi
- Firma bazlı filtreleme ve raporlama
- Excel import/export
- Kullanıcı yönetimi ve yetkilendirme
- Değişiklik geçmişi (log)

## Netlify'ye Deploy

1. Projeyi GitHub'a push edin
2. Netlify'de yeni site oluşturun
3. GitHub repository'yi bağlayın
4. Build ayarları:
   - Build command: (boş bırakın)
   - Publish directory: `.` (root)
5. Deploy edin

Site URL'iniz: `https://lighthearted-meringue-bba6d8.netlify.app`

## Yerel Geliştirme

```bash
# Sunucu ile çalıştırma (tüm cihazlar aynı veriyi görür)
node server.js

# Tarayıcıda açın: http://localhost:3000
```

## Notlar

- Netlify'de deploy edildiğinde veriler Netlify Functions üzerinden saklanır
- Yerel geliştirmede `data.json` dosyası kullanılır
- Varsayılan admin kullanıcı: `admin` / `Delano@2026!Dmc#`
