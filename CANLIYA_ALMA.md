# Canlıya Alma — Veriler Tüm PC'lerde Görünsün

Veriler artık **sunucuda** saklanıyor. Sayfayı sadece statik olarak (HTML/JS) yayınlarsanız her bilgisayar kendi tarayıcı hafızasını (localStorage) kullanır; başka PC'den bakınca veri görünmez.

**Çözüm:** Uygulamayı **Node sunucusu ile** çalıştırın. Böylece tüm veriler sunucudaki `data.json` dosyasında tutulur ve her cihaz aynı veriyi görür.

## 1. Sunucuyu çalıştırma (kendi bilgisayarınızda / VPS’te)

```bash
cd turizm-acente
node server.js
```

Tarayıcıda: **http://localhost:3000**

- Yolcular, kullanıcılar ve log sunucudaki `data.json` dosyasına yazılır.
- Başka bir PC aynı adrese (örn. http://sunucu-ip:3000) girerse aynı veriyi görür.

## 2. Canlı sunucu (Render, Railway, vb.)

1. Projeyi GitHub’a atın (içinde `server.js`, `package.json`, `index.html`, `app.js` olsun).
2. Render.com veya Railway.app’te **Web Service** oluşturun.
3. **Start command:** `node server.js` veya `npm start`
4. **Root directory:** proje klasörü (turizm-acente).
5. Deploy edin; verilen URL’den (örn. https://xxx.onrender.com) herkes aynı veriyi görür.

## 3. Sadece statik yayın (Netlify / GitHub Pages)

Sadece HTML/JS yüklerseniz (sunucu çalışmaz) veri yine **her cihazda ayrı** kalır (localStorage). Tüm cihazlarda aynı veriyi görmek için mutlaka **Node sunucusunu** (server.js) çalıştırmanız gerekir.

## Özet

| Ortam              | Veri nerede?      | Başka PC görür mü? |
|--------------------|-------------------|---------------------|
| Sadece index.html  | Tarayıcı (local)  | Hayır               |
| `node server.js`   | Sunucu (data.json)| Evet                |
