# Daily Bread

A King James Bible reading plan that installs to a phone's Home Screen and works offline.
It follows M'Cheyne's one-year calendar, or a plan you build yourself.

- `index.html`, `app.js`: the app
- `data.js`: book names, chapter lengths and the M'Cheyne calendar
- `kjv/`: the Bible text, one file per book (`{}` words of Christ, `[]` translators' added words)
- `sw.js`: saves everything for offline use. Raise the number in `CACHE` whenever any file changes.

Reading progress is stored only on each person's own device.

KJV text: [open-bibles](https://github.com/seven1m/open-bibles). Calendar data: [And Bible](https://github.com/AndBible/and-bible).
