/**
 * Home page cards: marks new and recently updated posts, and ends a summary that's too
 * long for its card with "Read more".
 *
 * Runs inline, right after the list (layouts/home.html), so the labels are there from the
 * first paint. It works the marks out in the browser because they depend on today's date,
 * not the date the site was built.
 */
const list = document.querySelector<HTMLElement>('.home-posts')!
const cards = [...list.querySelectorAll<HTMLElement>('.post-card')]

const recentDays = Number(list.dataset.recentDays)
const isRecent = (date?: string) => !!date && Date.now() - Date.parse(date) <= recentDays * 24 * 60 * 60 * 1000

for (const card of cards) {
  const isNew = isRecent(card.querySelector('time')!.dateTime)
  if (!isNew && !isRecent(card.dataset.updated)) {
    continue
  }
  const label = document.createElement('span')
  label.className = 'post-card-label post-card-mark'
  label.textContent = (isNew ? list.dataset.newLabel : list.dataset.updatedLabel)!
  if (isNew) {
    label.insertAdjacentHTML('afterbegin', '<i class="fa-solid fa-star" aria-hidden="true"></i> ')
    card.classList.add('is-new')
  }
  card.querySelector('.post-card-link')!.after(label)
}

/**
 * "Read more" follows the last word of the summary. When the summary is cut off, that spot
 * is hidden, so the link moves to the front, where the stylesheet floats it to the end of
 * the last visible line. (A float has to come before the text that wraps around it.)
 *
 * Safari needs none of this: when cut-off text ends in a link, it puts the link after the
 * "…" itself, so the link is never below the edge.
 */
const summaries = cards.map(card => card.querySelector<HTMLElement>('.content')!)
const links = summaries.map(summary => summary.querySelector('.read-more')!)

function placeLinks() {
  summaries.forEach((summary, i) => {
    summary.classList.remove('is-cut')
    summary.append(links[i])
  })
  // Measure them all before changing any, so the browser lays out the page once.
  const cut = summaries.map((summary, i) =>
    links[i].getBoundingClientRect().bottom > summary.getBoundingClientRect().bottom + 2)
  summaries.forEach((summary, i) => {
    if (cut[i]) {
      summary.classList.add('is-cut')
      summary.prepend(links[i])
    }
  })
}

// Runs before the first paint, and again whenever the list changes size.
new ResizeObserver(placeLinks).observe(list)
