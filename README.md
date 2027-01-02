# Daily Bread

A King James Bible reading plan that installs to a phone's Home Screen and works offline.
It follows M'Cheyne's one-year calendar, or a plan you build yourself.

- `index.html`, `app.js`: the app
- `data.js`: book names, chapter lengths and the M'Cheyne calendar
- `kjv/`: the Bible text, one file per book (`{}` words of Christ, `[]` translators' added words)
- `tests/`: `python tests/app_test.py` and `node tests/notifier.test.mjs`, run on GitHub with every change
- `sw.js`: saves everything for offline use. Raise the number in `CACHE` whenever any file changes.

Reading progress is stored only on each person's own device.

KJV text: [open-bibles](https://github.com/seven1m/open-bibles). Calendar data: [And Bible](https://github.com/AndBible/and-bible).

The three recorded voices are AI voices made with [Kokoro](https://github.com/hexgrad/kokoro) (Apache 2.0). The recordings are on the `audio` branch; `recorder/` makes them. To record anything missing, change the number in `recorder/run.txt`.
