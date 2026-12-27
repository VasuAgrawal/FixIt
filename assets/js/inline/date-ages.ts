/**
 * Adds how long ago each date under a post's title was, like "2022-10-22 (4 years ago)".
 *
 * Runs in the reader's browser, because the site is only rebuilt when something changes. The
 * script is inlined right after the dates (layouts/posts/single.html).
 */
const now = new Date()
const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())

document.currentScript!.parentElement!.querySelectorAll('time').forEach((time) => {
  const [year, month, day] = time.dateTime.split('-').map(Number)
  const months = (now.getFullYear() - year) * 12 + now.getMonth() + 1 - month - (now.getDate() < day ? 1 : 0)
  // A reader west of the author can be a day behind the date
  const days = Math.max(0, Math.round((today - Date.UTC(year, month - 1, day)) / 86400000))
  const [count, unit]: [number, Intl.RelativeTimeFormatUnit] = months >= 12
    ? [Math.floor(months / 12), 'year']
    : months >= 1 ? [months, 'month'] : [days, 'day']
  // "today" for 0, but "1 day ago" rather than "yesterday"
  const format = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', { numeric: count ? 'always' : 'auto' })
  time.after(` (${format.format(-count, unit)})`)
})
