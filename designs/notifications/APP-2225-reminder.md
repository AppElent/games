# Daily Sudoku reminder (APP-2225)

One opt-in daily reminder for the daily Sudoku, scheduled on the phone.

- **Place.** Profile → Notifications, under the push switches. It shows for guests
  and on Android, where the push switches stay hidden (pushes are iOS only until
  Firebase lands). The row, its notification title and the Android blocked notice
  name Sudoku (APP-2337). Screens: `APP-2225/reminder-on.png`, `reminder-time.png`,
  Dutch `APP-2337/reminder-nl.png`.
- **Stored on the device.** `{on, hour, minute}` in the local store, default off
  at 08:00. No account field and no server job: a guest gets it too, and a phone
  reminds only its own player.
- **Permission.** Turning it on asks for notification permission. Denied keeps
  the switch off, shows the existing Open Settings notice, and play stays open.
  Permission revoked later in the phone's Settings turns the choice off the next
  time the app opens or comes back to the foreground.
- **Exactly one a day.** Each reminder carries a stamp of hour, minute, time
  zone and copy. Each sync lists what is scheduled, keeps the reminders it wants
  whose stamp matches, cancels every other reminder (by id prefix or data kind)
  and schedules what is missing. Syncs run one at a time. Other notifications
  are never touched.
- **Dated, on both platforms (APP-2336).** A repeating trigger can't skip a
  day. On iOS a time picked after today's reminder went off fired again the
  same day; Expo's repeating daily trigger on Android is an absolute alarm that,
  after a trip west, fires at the old zone's time and then again at the new
  zone's. So both get one dated, non-repeating reminder per day for the next 60
  days (`<id>-YYYY-MM-DD`; iOS keeps at most 64 pending, and this is the app's
  only local notification), topped up on every sync. The phone remembers when
  each came due, and a day (as the current time zone counts it) that already
  had one gets no other: after a trip west the day's reminder comes once, at the
  old zone's time, and a new time picked after today's went off starts
  tomorrow. Travel without opening the app keeps the old zone's times until the
  next launch rebuilds them. The repeating iOS reminder from before is replaced
  on the first sync; if its time has passed today, today counts as had.
  A reminder that came due but is still waiting (Android may hold an inexact
  alarm back a few minutes) is kept, and its day counts as had. A reminder whose
  alarm failed to set is cancelled, or replaced on the next sync if even that
  fails. The record drops a reminder as soon as it is cancelled, and a record
  the phone cannot store stays in memory and fails the sync, so it shows. A
  player who doesn't open the app for 60 days stops being reminded: a nudge, not
  a nag, and no background task needed.
- **Failures.** A choice the phone cannot store stays as it was, so a restart
  never brings back what was turned off, and the section says "Your choice
  wasn't saved." A sync the phone refuses is reported, shows the same notice and
  retries on the next foreground.
- **Tap.** Opens `/sudoku?open=today`; the daily card opens today's board, or
  today's result when it is solved (`APP-2225/reminder-tap.png`).
- **Android channel.** The reminder has its own channel, named after the
  setting, so a player can silence it alone. A silenced channel reads off, with
  a notice and Open Settings; the stored choice stays, so turning the channel
  back on brings it back.
- **Time picker.** Shows the stored time on a fixed reference date, so 02:30
  still reads 02:30 on a spring-forward day; Android's dialog and label follow
  the phone's 12/24-hour clock.
- **Tap, signed in.** The daily card waits for the server's history (or its
  offline timeout) before following the tap, so a puzzle solved on the web since
  opens its result, not a fresh board.
