<a id="top"></a>

# 🏛️ Memory Palace

**A spatial home for everything you know.**

[![Deploy demo to GitHub Pages](https://github.com/IACBI/memory-palace/actions/workflows/deploy.yml/badge.svg)](https://github.com/IACBI/memory-palace/actions/workflows/deploy.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-f0b775)

**[▶ Try the live demo →](https://iacbi.github.io/memory-palace/)**

**Read this in:** [English](#english) · [Türkçe](#turkce)

---

<a id="english"></a>

## English

### Overview

Most note apps are lists. Memory Palace is a **place**. Ideas live in rooms you
arrange yourself, objects sit where you put them on a canvas, and the
relationships between them form a graph you can wander.

It is **local-first**: everything is saved in your browser, instantly and
privately. Nothing is uploaded, and the app works with no connection at all.

Visually, it is a room with one light in it — a cool graphite ground lit warm,
or the same room with the shutters open. Set in Syne and Instrument Sans.

### Features

- **Palace** — a floor plan of rooms you lay out yourself.
- **Room canvas** — place objects anywhere; draw connections between them by
  dragging, or with the `L` key.
- **Graph** — a force-directed view of everything and how it connects.
- **Full screen** — press `F` on the palace, a room or the graph to clear the
  sidebar and top bar too; `Esc` brings them back.
- **Library** — every object at once, with search, filters and sorting.
- **Search** — multi-word, order-independent, with a fuzzy fallback.
- **Undo** — `Ctrl/⌘ + Z` for every change, including deleting a room.
- **Offline** — installable, and fully usable with no network.
- **Two themes** — lamplit Palace, or daylit Parchment.

### Requirements

Node.js 22.13 or newer (developed on Node 22).

### Installation

```bash
npm install
npm run dev      # http://localhost:3000
```

### Usage

The app opens with a choice: start empty, explore a sample palace, or import a
backup. Press `?` at any time for the full keyboard reference, and `Ctrl/⌘ + K`
to search or jump anywhere.

**Settings → Export JSON** downloads your whole palace as one file. Import
validates it, repairs what it can, and lists every change before applying it.

### Configuration

`GITHUB_PAGES=true` switches the build to a static export under the
`/memory-palace` base path. A plain `npm run build` keeps Next.js's default,
server-capable output — which is the only one that can send real security
headers, so the hosted demo has no `frame-ancestors` protection. See
[`docs/architecture.md`](docs/architecture.md).

```bash
npm run build           # server build
npm run build:export    # static site in ./out
npm test                # unit tests
npm run test:e2e        # both deploy targets, end to end
```

### Contributing

Read [`docs/architecture.md`](docs/architecture.md) first — it explains why the
unusual parts are the way they are. Every pull request has to pass the same
gates as CI: format, lint, typecheck, unit tests, both builds, the bundle
budget, and the end-to-end suite.

### License

[MIT](LICENSE) © 𝓐.𝓒.𝓑

[⬆ Back to top](#top)

---

<a id="turkce"></a>

## Türkçe

### Genel Bakış

Çoğu not uygulaması bir listedir. Memory Palace ise bir **mekân**dır. Fikirler
kendi düzenlediğiniz odalarda yaşar, nesneler tuvalde koyduğunuz yerde durur ve
aralarındaki ilişkiler dolaşabileceğiniz bir graf oluşturur.

**Yerel önceliklidir**: her şey anında ve gizlice tarayıcınıza kaydedilir.
Hiçbir veri yüklenmez ve uygulama bağlantı olmadan da tam çalışır.

Görsel olarak, içinde tek bir ışık olan bir odadır — sıcak ışıkla aydınlanmış
serin grafit bir zemin ya da aynı odanın kepenkleri açılmış hâli. Syne ve
Instrument Sans ile dizilmiştir.

### Özellikler

- **Palace** — kendi yerleştirdiğiniz odalardan oluşan bir kat planı.
- **Oda tuvali** — nesneleri istediğiniz yere koyun; aralarına sürükleyerek ya
  da `L` tuşuyla bağlantı çizin.
- **Graph** — her şeyin ve bağlantılarının kuvvet tabanlı görünümü.
- **Tam ekran** — Palace, bir oda ya da Graph üzerinde `F` tuşuna basmak kenar
  çubuğunu ve üst çubuğu da gizler; `Esc` onları geri getirir.
- **Library** — tüm nesneler tek yerde; arama, filtre ve sıralama ile.
- **Arama** — çok kelimeli, sıradan bağımsız, bulanık eşleşme desteğiyle.
- **Geri alma** — oda silme dahil her değişiklik için `Ctrl/⌘ + Z`.
- **Çevrimdışı** — kurulabilir ve ağ olmadan tümüyle kullanılabilir.
- **İki tema** — lamba ışığındaki Palace ya da gün ışığındaki Parchment.

### Gereksinimler

Node.js 22.13 veya üzeri (Node 22 ile geliştirildi).

### Kurulum

```bash
npm install
npm run dev      # http://localhost:3000
```

### Kullanım

Uygulama bir seçimle açılır: boş başlayın, örnek sarayı gezin ya da bir yedek
içe aktarın. Tüm klavye kısayolları için istediğiniz an `?`, arama ve hızlı
gezinme için `Ctrl/⌘ + K` tuşlarına basın.

**Settings → Export JSON** tüm sarayınızı tek dosya olarak indirir. İçe aktarma
dosyayı doğrular, onarabildiğini onarır ve uygulamadan önce her değişikliği
listeler.

### Yapılandırma

`GITHUB_PAGES=true` derlemeyi `/memory-palace` temel yolu altında statik bir
dışa aktarmaya çevirir. Düz `npm run build` ise Next.js'in varsayılan, sunucu
yetenekli çıktısını korur — gerçek güvenlik başlıkları gönderebilen tek seçenek
budur, yani yayındaki demoda `frame-ancestors` koruması yoktur. Ayrıntılar:
[`docs/architecture.md`](docs/architecture.md).

```bash
npm run build           # server build
npm run build:export    # static site in ./out
npm test                # unit tests
npm run test:e2e        # both deploy targets, end to end
```

### Katkı

Önce [`docs/architecture.md`](docs/architecture.md) dosyasını okuyun; sıra dışı
kısımların neden öyle olduğunu açıklar. Her pull request, CI ile aynı kapılardan
geçmelidir: biçim, lint, tip denetimi, birim testleri, iki derleme, paket
bütçesi ve uçtan uca test takımı.

### Lisans

[MIT](LICENSE) © 𝓐.𝓒.𝓑

[⬆ Başa Dön](#top)
