/**
 * Lets readers tick the boxes in a post's task lists, like a recipe's ingredients.
 *
 * Loaded on pages with task lists when `clickable_tasks` is on.
 *
 * Responsibilities:
 * - Turn `[ ]` and `[x]` items into checkboxes that work by mouse, touch and keyboard.
 * - Remember a reader's changes in their browser (localStorage), separately for each page.
 * - Add a button above the first list that puts every box back the way the post has it.
 */
import { eventBus } from '../core/event-bus'

interface Task {
  item: HTMLElement
  icon: HTMLElement
  /** The item's text, which finds it again after the list around it was edited. */
  key: string
  /** Whether the box is ticked in the post itself. */
  authored: boolean
}

const STORAGE_KEY = `task-list:${window.location.pathname}`
let tasks: Task[] = []
let resetButton: HTMLButtonElement | null = null

const isTicked = ({ item }: Task) => item.dataset.task === 'x'

/** The boxes this reader changed. Storage can be unavailable, e.g. when cookies are blocked. */
function loadChanges(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}
  }
  catch {
    return {}
  }
}

function saveChanges() {
  const changed = tasks.filter(task => isTicked(task) !== task.authored)
  try {
    if (changed.length)
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(changed.map(task => [task.key, isTicked(task)]))))
    else
      window.localStorage.removeItem(STORAGE_KEY)
  }
  catch {
    // The boxes still work, but only until the page closes.
  }
}

function setTicked({ item, icon }: Task, ticked: boolean) {
  item.dataset.task = ticked ? 'x' : ' '
  icon.classList.toggle('fa-check-square', ticked)
  icon.classList.toggle('fa-square', !ticked)
  icon.setAttribute('aria-checked', String(ticked))
}

/** The button stays focusable when there's nothing to reset, so using it doesn't lose focus. */
function syncResetButton() {
  resetButton?.setAttribute('aria-disabled', String(tasks.every(task => isTicked(task) === task.authored)))
}

function applyChanges() {
  const changes = loadChanges()
  tasks.forEach(task => setTicked(task, Object.hasOwn(changes, task.key) ? changes[task.key] === true : task.authored))
  syncResetButton()
}

function toggle(task: Task) {
  setTicked(task, !isTicked(task))
  saveChanges()
  syncResetButton()
}

function initTask(item: HTMLElement) {
  // In a list with blank lines between the items, they're inside a paragraph.
  const icon = item.querySelector<HTMLElement>(':scope > i, :scope > p > i')
  const label = item.querySelector<HTMLElement>(':scope > span, :scope > p > span')
  const text = label?.textContent!.trim().replace(/\s+/g, ' ')
  if (!icon || !label || !text)
    return

  // Number repeated items, so that each has its own key.
  const repeats = tasks.filter(task => task.key === text || task.key.startsWith(`${text}\n`)).length
  const task = { item, icon, key: repeats ? `${text}\n${repeats}` : text, authored: item.dataset.task === 'x' }
  tasks.push(task)

  item.classList.add('is-clickable')
  label.id ||= `task-${tasks.length}-label`
  icon.removeAttribute('aria-hidden')
  icon.setAttribute('role', 'checkbox')
  icon.setAttribute('aria-labelledby', label.id)
  icon.tabIndex = 0
  icon.addEventListener('click', () => toggle(task))
  icon.addEventListener('keydown', (event) => {
    if (event.key !== ' ')
      return
    event.preventDefault()
    toggle(task)
  })
  label.addEventListener('click', (event) => {
    // Leave links alone, and text that someone is selecting to copy.
    if ((event.target as Element).closest('a, button') || !window.getSelection()?.isCollapsed)
      return
    toggle(task)
  })
}

function addResetButton() {
  let list = tasks[0].item.parentElement!
  for (let outer = list.parentElement!.closest<HTMLElement>('ul, ol'); outer; outer = outer.parentElement!.closest<HTMLElement>('ul, ol'))
    list = outer

  resetButton = document.createElement('button')
  resetButton.type = 'button'
  resetButton.className = 'task-list-reset'
  resetButton.textContent = window.config.taskList!.reset
  resetButton.addEventListener('click', () => {
    tasks.forEach(task => setTicked(task, task.authored))
    saveChanges()
    syncResetButton()
  })
  list.before(resetButton)
}

function initTaskLists(target: Element | Document = document) {
  // Locking an encrypted post again removes its lists, and unlocking it adds new ones.
  tasks = tasks.filter(({ item }) => item.isConnected)
  target.querySelectorAll<HTMLElement>('.content li:is([data-task=" "], [data-task="x"]):not(.is-clickable)').forEach(initTask)
  if (!tasks.length)
    return
  if (!resetButton?.isConnected)
    addResetButton()
  applyChanges()
}

document.addEventListener('DOMContentLoaded', () => {
  initTaskLists()
  eventBus.on('fixit:content-decrypted', ({ detail }) => initTaskLists(detail.target))
  // Keep up with the same page in another tab.
  window.addEventListener('storage', ({ key }) => {
    if (key === STORAGE_KEY || key === null)
      applyChanges()
  })
}, false)
