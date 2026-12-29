# Daily puzzle reminder (APP-2225)

One opt-in daily reminder for the daily Sudoku, scheduled on the phone.

- **Place.** Profile → Notifications, under the push switches. It shows for guests
  and on Android, where the push switches stay hidden (pushes are iOS only until
  Firebase lands). Screens: `APP-2225/reminder-on.png`, `reminder-time.png`.
- **Stored on the device.** `{on, hour, minute}` in the local store, default off
  at 08:00. No account field and no server job: a guest gets it too, and a phone
  reminds only its own player.
- **Permission.** Turning it on asks for notification permission. Denied keeps
  the switch off, shows the existing Open Settings notice, and play stays open.
  Permission revoked later in the phone's Settings turns the choice off the next
  time the app opens or comes back to the foreground.
- **Exactly one.** The reminder uses a fixed identifier and carries a stamp of
  hour, minute, time zone and copy. Each sync lists what is scheduled: it keeps a
  single matching reminder, otherwise cancels every reminder it finds (by id or
  by its data kind) and schedules one. Syncs run one at a time. Other
  notifications are never touched.
- **Time zones and DST.** The trigger is a daily local-time trigger, so the
  phone keeps the wall-clock time across DST. A changed time zone changes the
  stamp, so the next foreground rebuilds it once.
- **Tap.** Opens `/sudoku?open=today`; the daily card opens today's board, or
  today's result when it is solved (`APP-2225/reminder-tap.png`).
- **Android.** The reminder has its own channel, named after the setting, so a
  player can silence it in Android's settings without touching other sounds.
