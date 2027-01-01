# Daily Bread notifier

Sends the daily reminder for the Daily Bread app. It runs on Cloudflare Workers' free plan.

It stores, for each phone that turns reminders on: the phone's push address and keys, the chosen time and the time zone.
It never receives names, plans, progress or highlights. The app on the phone fills in the day's reading itself.
Its signing key is made on first use and never leaves Cloudflare.
