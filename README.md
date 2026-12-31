<a id="top"></a>

# Memory Palace

**A spatial home for everything you know.**

[![Deploy](https://github.com/IACBI/memory-palace/actions/workflows/deploy.yml/badge.svg)](https://github.com/IACBI/memory-palace/actions/workflows/deploy.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-f0b775)

**[Open the live demo](https://iacbi.github.io/memory-palace/)**

**Read this in:** [English](#english) · [Türkçe](#turkce)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/palace-light.png">
  <img src="docs/images/palace-dark.png" alt="A floor plan of six rooms, each in its own colour, with the objects inside shown as small dots." width="100%">
</picture>

---

<a id="english"></a>

## English

### Overview

Most note apps give you a list. Memory Palace gives you a place. You furnish
rooms with notes, links, ideas and files, put each one where you will remember
it, and draw lines between the ones that belong together.

There is no account and no server. Your palace is stored in your own browser,
saved as you type, and opens without a connection.

### Features

| Screen      | What you do there                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Palace**  | See every room on one floor plan. Choose Arrange to move and resize them.                                                              |
| **Room**    | Place objects anywhere on the canvas and connect them by dragging from one to the next.                                                |
| **Graph**   | See everything you know and how it connects, across all rooms.                                                                         |
| **Library** | Browse, filter and sort every object in one list. Search takes words in any order and still finds a title when you leave out a letter. |

- **Undo covers every change to your rooms and objects**, even deleting a whole room.
- **It works offline**, and can be installed as an app.
- **It works from the keyboard.** Press `?` to see every shortcut.
- **It comes in six themes**, three dark and three light, or follows your system.

<table>
  <tr>
    <td width="50%"><img src="docs/images/room.png" alt="A room with four connected notes laid out on its canvas."></td>
    <td width="50%"><img src="docs/images/graph.png" alt="A graph of every object, coloured by room, with lines between connected ones."></td>
  </tr>
  <tr>
    <td align="center">Inside a room</td>
    <td align="center">The graph</td>
  </tr>
</table>

<img src="docs/images/themes.png" alt="The floor plan in four of the themes: Observatory, Grove, Porcelain and Blossom." width="100%">

<p align="center">Four of the six themes: Observatory, Grove, Porcelain and Blossom</p>

### Requirements

To use the app, a current version of Chrome, Edge, Firefox or Safari. To run it
from source, Node.js 22.13 or later.

### Installation

```bash
git clone https://github.com/IACBI/memory-palace.git
cd memory-palace
npm install
npm run dev
```

Then open <http://localhost:3000>.

### Usage

On your first visit, explore the sample palace or start with an empty one. From
there:

1. On **Palace**, choose **Add room** and give it a name and a colour.
2. Open the room and choose **Add object**.
3. To connect two objects, point at one and drag from the dot on its right edge to the other.
4. Press `Ctrl` + `K` (`⌘` + `K` on a Mac) to find anything again.

Your palace exists only in this browser, and clearing the browser's site data
deletes it. Use **Export JSON** in Settings to keep a backup, or to move to
another device.

The [user guide](docs/guide.md) covers backups, working in several tabs and what
to do when something goes wrong.

### Configuration

The app needs no environment variables. The build has two targets:

```bash
npm run build           # server build, started with npm start
npm run build:export    # static site in ./out, served under /memory-palace
```

The live demo is the static site. Only the server build can send security
headers; [the architecture notes](docs/architecture.md#security) explain what
that changes.

### Contributing

Issues and pull requests are welcome. These explain how the project works:

- [Architecture](docs/architecture.md): how the app is put together, and why
- [Design](docs/design.md): colour, type, motion and the shared components
- [Testing](docs/testing.md): the checks a pull request has to pass, and how to
  run them

### License

[MIT](LICENSE) © 𝓐.𝓒.𝓑

[Back to top](#top)

---

<a id="turkce"></a>

## Türkçe

### Genel Bakış

Not uygulamalarının çoğu size bir liste verir. Memory Palace bir mekân verir.
Odaları notlarla, bağlantılarla, fikirlerle ve dosyalarla döşer, her nesneyi hatırlayacağınız yere koyar, ilgili olanları çizgilerle birleştirirsiniz.

Hesap da sunucu da yok. Hafıza sarayınız kendi tarayıcınızda durur, siz yazdıkça
kaydedilir ve internet olmadan da açılır.

### Özellikler

| Ekran       | Orada ne yaparsınız                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Palace**  | Bütün odaları tek bir kat planında görürsünüz. Yerlerini ve boyutlarını Arrange düğmesiyle değiştirirsiniz.                     |
| **Room**    | Nesneleri tuvalde istediğiniz yere koyar, birinden ötekine sürükleyerek bağlarsınız.                                            |
| **Graph**   | Bütün odalardaki nesneleri ve aralarındaki bağları tek ekranda görürsünüz.                                                      |
| **Library** | Tüm nesneleri tek listede gezer, süzer ve sıralarsınız. Arama kelime sırasına bakmaz, eksik harfle yazılan başlıkları da bulur. |

- **Odalarda ve nesnelerde yaptığınız her değişiklik geri alınabilir**, bütün bir odayı silmek dahil.
- **İnternetsiz çalışır** ve uygulama olarak kurulabilir.
- **Klavyeyle kullanılabilir.** Bütün kısayollar için `?` tuşuna basın.
- **Altı teması var**, üçü koyu, üçü açık. İsterseniz sisteminizin ayarına da uyar.

<table>
  <tr>
    <td width="50%"><img src="docs/images/room.png" alt="Tuvaline birbirine bağlı dört not yerleştirilmiş bir oda."></td>
    <td width="50%"><img src="docs/images/graph.png" alt="Odasına göre renklenen bütün nesneleri ve aralarındaki bağları gösteren graf."></td>
  </tr>
  <tr>
    <td align="center">Bir odanın içi</td>
    <td align="center">Graf</td>
  </tr>
</table>

<img src="docs/images/themes.png" alt="Kat planı dört temada: Observatory, Grove, Porcelain ve Blossom." width="100%">

<p align="center">Altı temadan dördü: Observatory, Grove, Porcelain ve Blossom</p>

### Gereksinimler

Kullanmak için güncel bir Chrome, Edge, Firefox ya da Safari yeterlidir.
Kaynak koddan çalıştırmak için Node.js 22.13 veya üstü gerekir.

### Kurulum

```bash
git clone https://github.com/IACBI/memory-palace.git
cd memory-palace
npm install
npm run dev
```

Ardından <http://localhost:3000> adresini açın.

### Kullanım

İlk açılışta örnek sarayı gezebilir ya da boş bir sarayla başlayabilirsiniz (arayüz İngilizcedir). Ardından:

1. **Palace** ekranında **Add room** düğmesine basın, odaya bir ad ve renk verin.
2. Odayı açıp **Add object** ile ilk nesnenizi ekleyin.
3. İki nesneyi bağlamak için birinin üzerine gelin, sağ kenarında beliren noktadan ötekine sürükleyin.
4. Aradığınızı bulmak için `Ctrl` + `K` (Mac'te `⌘` + `K`) tuşlarına basın.

Sarayınız yalnızca bu tarayıcıda durur; site verilerini temizlerseniz silinir.
Yedek almak ya da başka bir cihaza geçmek için Settings ekranındaki
**Export JSON** düğmesini kullanın.

Yedekleme, birden çok sekmeyle çalışma ve sorun giderme için
[kullanım kılavuzuna](docs/guide.md) (İngilizce) bakabilirsiniz.

### Yapılandırma

Uygulama hiçbir ortam değişkeni gerektirmez. İki ayrı derleme hedefi vardır:

```bash
npm run build           # server build, started with npm start
npm run build:export    # static site in ./out, served under /memory-palace
```

Canlı demo statik sitedir. Güvenlik başlıklarını yalnızca sunucu derlemesi gönderebilir. Bunun neyi değiştirdiği [mimari belgesinde](docs/architecture.md#security) anlatılıyor.

### Katkı

Issue ve pull request'lere açığız. Projenin nasıl işlediğini şu belgeler anlatır
(İngilizce):

- [Architecture](docs/architecture.md): uygulamanın yapısı ve bu yapının nedenleri
- [Design](docs/design.md): renk, yazı, hareket ve ortak bileşenler
- [Testing](docs/testing.md): bir pull request'in geçmesi gereken denetimler ve
  nasıl çalıştırılacakları

### Lisans

[MIT](LICENSE) © 𝓐.𝓒.𝓑

[Başa dön](#top)
