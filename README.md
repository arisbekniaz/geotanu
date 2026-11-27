# GEO tanu — географиядан ҰБТ-ға дайындық

Таза HTML/CSS/JS, фреймворксіз. Кез келген статикалық хостингте (GitHub Pages) жұмыс істейді.
Прогресс оқушының браузерінде сақталады (`localStorage`, кілт `geotanu_v1`); аккаунттар — 2-кезең.

## Бөлімдер
| Бөлім | Маршрут | Дерек файлы |
|---|---|---|
| Тақырыптық тесттер | `#/topics` → `#/topic/<id>` | `js/data/topics.js` |
| ҰБТ сынамасы (таймер 30/60/80 мин немесе уақытсыз) | `#/mocks` → `#/start/<id>` | `js/data/mocks.js` |
| Мини тапсырмалар | `#/mini` → `#/mini/<тақырып>` → `#/test/mini/<id>` | `js/data/mini.js` |
| Картамен жұмыс | `#/maps` → `#/map/<id>` | `js/data/maps.js` + `img/maps/` |
| Қатемен жұмыс | `#/mistakes` | қате сұрақтар автоматты жиналады |
| Нәтижелер тарихы | `#/progress` | — |

## Сұрақ форматы
```js
{ type: "single" | "multi" | "context" | "match",
  q: "Сұрақ мәтіні (HTML рұқсат)",
  options: ["A", "B", "C", "D"], correct: [1],       // индекстер 0-ден
  context: "…", contextTitle: "…",                    // context түрі
  items: [{ text: "Африка", answer: 0 }],             // match түрі: answer — options индексі
  tf: true,                                           // match + options ["Шындық","Жалған"] → шындық/жалған
  img: "img/tests/<testId>/q5.png" }                   // міндетті емес
```
`id` автоматты: `<testId>-q<N>`. Шығарылған тесттің сұрақ ретін өзгертпе — қатемен жұмыс id арқылы байланысқан.

## Балл (ҰБТ ережесі)
- single, context — 1 балл
- multi — 2 балл: қатесіз 2, бір қате немесе бір жетіспеу 1, әйтпесе 0
- match — әр жұпқа 1 балл
- Толық ҰБТ нұсқасы: 40 тапсырма / 50 балл (25 single, 5 context, 5 match, 5 multi)

## Карта қосу
Карта суреті + маркерлер `zones: [{ x, y, answer }]` (пайызбен). Тең аралықты проекциядағы карталар үшін
`ll(lon, lat)`. Әлем картасы: `python3 -I tools/maps/make_world.py <ne_110m_admin_0_countries.geojson> img/maps/world-continents.svg`
(Natural Earth, public domain).

## Тексеру
```bash
python3 -m http.server 8766          # бір терминалда
node tools/e2e.js /tmp/shots         # екіншісінде → "ALL OK"
```
Барлық тест, сынама және картаны дұрыс жауаппен тапсырып толық балл шыққанын, қатемен жұмыс циклін,
JS қателері мен 404-ті тексереді; скриншоттар (компьютер + iPhone 13) көрсетілген папкаға түседі.

## Жариялау
GitHub-та жаңа репо → push → Settings → Pages → Branch `main` / root.
Файлдарды өзгерткенде `index.html`-дегі `?v=` нөмірін көтер (браузер кэші).
