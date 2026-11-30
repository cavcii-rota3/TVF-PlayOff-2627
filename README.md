# Rota Koleji play-off fikstürü

2026–2027 Uzman Posta Kadınlar 2. Ligi puan durumundan çeyrek final gruplarını ve sonraki etapların senaryolarını oluşturur.

## Yerelde çalıştırma

Node.js 24 veya üzeri gerekir. Proje ek paket kullanmaz.

```powershell
npm.cmd start
```

Tarayıcıda [http://localhost:3000](http://localhost:3000) adresini açın. Çeyrek final gruplarında 1. ve 2. sıra seçimleri yarı finale, yarı final seçimleri finale taşınır. Her grubun altında altı maçın eşleşmesi bulunur. Rota Koleji’nin lig etabını birinci veya ikinci bitirme senaryosunu üst bölümden deneyebilirsiniz.

## Docker ve Coolify

```sh
docker build -t rota-playoff .
docker run --rm -p 3000:3000 -v rota-tvf-cache:/app/.cache rota-playoff
```

### Coolify ayarları

1. Cloudflare DNS panelinde `playoff` için uygulamayı çalıştıracak sunucunun genel IPv4 adresine bir `A` kaydı açın. İlk kurulumda **DNS only** seçin. Sunucuya gelen `80` ve `443` bağlantıları Coolify proxy’sine ulaşmalı.
2. Coolify’da proje ve ortamı açıp **+ New → Public Repository** ile [GitHub deposunu](https://github.com/cavcii-rota3/TVF-PlayOff-2627) seçin.
3. Uygulamayı aşağıdaki değerlerle oluşturup **Deploy** seçeneğine tıklayın.

| Coolify alanı | Değer |
| --- | --- |
| Branch | `main` |
| Build Pack | `Dockerfile` |
| Base Directory | `/` |
| Dockerfile Location | `/Dockerfile` |
| Ports Exposes | `3000` |
| Domain | `playoff.cavexa.com.tr` |
| Protocol | `https` |
| Healthcheck | Dockerfile’daki `GET /health` denetimini kullanın. Paneldeki ek denetimi kapalı bırakın. |

Son başarılı TVF verisini dağıtımlar arasında korumak için `/app/.cache` konumuna kalıcı bir Docker volume bağlayabilirsiniz. Canlı yenileme için uygulamanın `tvf.org.tr` adresine HTTPS erişimi gerekir.

### Yayın kontrolü

```powershell
curl.exe -fsS https://playoff.cavexa.com.tr/health
curl.exe -fsSI https://playoff.cavexa.com.tr/
```

İlk komut `ok`, ikinci komut `200` ve `X-Robots-Tag: noindex` başlığını göstermeli. Uygulama tüm HTTP yanıtlarına bu başlığı ekler. Ana sayfa ayrıca HTML `noindex` etiketi içerir. Robotların etiketi görebilmesi için tarama erişimini açık tutun. Siteye adres üzerinden erişilebilir. [Google noindex kılavuzu](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

## Veri ve statü

- Uygulama [TVF puan durumunu](https://tvf.org.tr/lig/kadinlar-2-ligi?sekme=puan-durumu) okur ve TVF’nin yayımladığı sıralamayı kullanır. İlk açılışta son veri 15 dakikadan eskiyse arka planda yeniler. **Veriyi yenile** düğmesi doğrudan TVF’den veri ister. Erişim hatasında son başarılı veri, alındığı saatle birlikte gösterilir.
- Çeyrek final kontenjanları [lig statüsünün](https://tvf.org.tr/storage/89505/2026-2027_2Lig_Kadinlar_Statusu.pdf) 2.8 maddesi uygulanarak hesaplanır. 1. Lig kulüpleri TVF listeleri üzerinden karşılaştırılır. Bazı sponsorlu ve kısaltılmış adlar `src/eligibility.mjs` içinde TVF takım kimlikleriyle eşlenir.
- Uygulama statünün 16 gruplu lig yapısını kullanır. Grup birleşmesi ve en iyi üçüncü takımla kontenjan doldurulması durumunda TVF’nin yeni grup ve kontenjan dağılımı uygulamaya işlenmelidir. Senaryo seçimleri açık sayfada tutulur.
- Maç tarihleri, salonlar ve saatler TVF’nin fikstür ilanıyla belli olur. Uygulama, maç çiftlerini ve olası grup yerleşimlerini gösterir.
