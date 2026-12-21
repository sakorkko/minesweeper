import '@fontsource/jersey-10/latin-400.css'
import '@fontsource-variable/nunito/index.css'
import { advance, bounty, cards, damage, dig, flag, maxRank, newProfile, rank, region, repair, restore, sandboxProfile, scan, startRun, stops, tools, type Card, type Profile, type Tool } from './game.ts'
import { mine } from './board.ts'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const board = get('#board')
const zoom = button('zoom')
const dialog = document.querySelector('dialog')!
const icon = (name: string) => `<img alt="" src="./assets/${name}.png">`
const gems = (n: number) => `<span class="gems">${icon('gem')}${n}</span>`
const key = 'minebound-v1'
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let storage = true
function load(): Profile {
  try {
    const save = localStorage.getItem(key)
    if (save) return restore(JSON.parse(save))
  } catch { storage = false }
  return newProfile(seed())
}
const sandboxKey = 'minebound-sandbox'
type Sandbox = { profile: Profile, showMines: boolean, seed: number }
let sandbox: Sandbox | null = null
try {
  const saved = sessionStorage.getItem(sandboxKey)
  if (saved) sandbox = JSON.parse(saved)
} catch { storage = false }
let campaign = load()
let p = sandbox?.profile ?? campaign
let r = p.run
let flagging = false
let audio: AudioContext | undefined
let messageTimer: number
function notify(text: string) {
  const box = get('#message')
  box.textContent = text
  box.classList.add('visible')
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => box.classList.remove('visible'), 1900)
}

function tone(...notes: number[]) {
  if (p.muted || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  for (const [i, hz] of notes.entries()) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const t = audio.currentTime + i * 0.075
    osc.type = 'triangle'
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.13, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.17)
  }
}

function tile(i: number) {
  const { width } = r
  const state = r.cover[i]
  const n = r.cells[i]
  const cell = document.createElement('button')
  cell.dataset.index = String(i)
  const open = state === 'open'
  const exposed = n === mine && open
  const label = open ? exposed ? 'Spent mine' : n || 'Empty' : { closed: 'Covered', mark: 'Marked mine', flag: 'Flag' }[state]
  cell.ariaLabel = `Row ${Math.floor(i / width) + 1}, column ${i % width + 1}, ${label}`
  cell.className = open ? exposed ? 'exploded' : 'open n' + n : 'rock ' + state
  if (open) cell.innerHTML = exposed ? icon('mine') : n ? String(n) : ''
  else if (state !== 'closed') cell.innerHTML = icon(state)
  else if (sandbox?.showMines && n === mine) {
    cell.innerHTML = icon('mine')
    cell.ariaLabel += ', hidden mine'
    cell.classList.add('peek')
  }
  cell.tabIndex = -1
  return cell
}

let cursor = 0
function drawBoard(fresh: boolean) {
  if (fresh) {
    cursor = Math.max(0, r.cover.findIndex(state => state !== 'open'))
    board.replaceChildren(...r.cells.map((_, i) => tile(i)))
    const opening = r.cells.findIndex((n,i) => n === 0 && r.cover[i] === 'open')
    if (opening >= 0) centerTile(opening)
    updateZoom()
  } else {
    const focus = board.contains(document.activeElement)
    for (const [i, state] of r.cover.entries()) {
      const old = board.children[i]
      if (old.classList.contains(state) || old.classList.contains('exploded')) continue
      const next = tile(i)
      old.replaceWith(next)
      if (state === 'open') next.classList.add('reveal')
    }
    if (focus) (board.children[cursor] as HTMLElement).focus({preventScroll:true})
  }
  const current = board.children[cursor] as HTMLElement
  current.tabIndex = 0
}

function centerTile(index: number) {
  const tile = board.children[index] as HTMLElement
  board.scrollLeft = tile.offsetLeft - (board.clientWidth - tile.offsetWidth) / 2
  board.scrollTop = tile.offsetTop - (board.clientHeight - tile.offsetHeight) / 2
}

zoom.onclick = () => {
  const overview = board.classList.toggle('overview')
  zoom.textContent = overview ? 'Zoom in' : 'Fit board'
  if (!overview) centerTile(cursor)
}
function updateZoom() {
  zoom.hidden = !board.classList.contains('overview') &&
    board.scrollWidth <= board.clientWidth && board.scrollHeight <= board.clientHeight
}
new ResizeObserver(updateZoom).observe(board)

function save() {
  try {
    if (sandbox) sessionStorage.setItem(sandboxKey, JSON.stringify(sandbox))
    else localStorage.setItem(key, JSON.stringify(p))
  } catch { storage = false }
}

function render(fresh = false) {
  save()
  document.body.classList.toggle('sandbox', !!sandbox)
  if (fresh) {
    flagging = false
    board.classList.remove('overview')
    zoom.textContent = 'Fit board'
    get('#message').classList.remove('visible')
  }
  const boss = damage(r) === 2
  document.body.style.setProperty('--tone', ((Math.floor((r.floor - 1) / 20) * 55) % 360) + 'deg')
  document.body.style.setProperty('--cols', String(r.width))
  document.body.classList.toggle('boss', boss)
  document.body.style.setProperty('--rows', String(r.cells.length / r.width))
  get('h1').innerHTML = `<i></i>${boss ? r.floor === 5 ? 'The Crusher' : 'Shaft Guardian' : region(r.floor)}<i></i>`
  button('vault').innerHTML = gems(p.bank + (['lost','won'].includes(r.phase) ? 0 : r.haul))
  button('sound').innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" stroke="none" d="M1 7h4l6-5v16l-6-5H1z"/><path d="${p.muted ? 'M14 7l5 6m0-6-5 6' : 'M14 6q4 4 0 8m2-11q7 7 0 14'}"/></svg>`
  button('sound').ariaLabel = button('sound').title = p.muted ? 'Enable sound' : 'Mute sound'
  let remaining = 0
  for (const [i, n] of r.cells.entries()) {
    if (n === mine && r.cover[i] !== 'open') remaining++
    if (['flag', 'mark'].includes(r.cover[i])) remaining--
  }
  get('.status').innerHTML = `<div class="hearts" aria-label="${r.hp} of ${r.max} hearts" title="${r.hp} of ${r.max} hearts">
    ${r.max > 4 ? icon('heart') + r.hp + '/' + r.max : icon('heart').repeat(r.hp) + '<span>' + icon('heart').repeat(r.max - r.hp) + '</span>'}
    ${icon('shield').repeat(Number(r.floorShield) + Number(r.regionShield))}</div>
    <button id="elevator" title="Mining camp and elevator" aria-label="Elevator · Floor ${r.floor}">
      <svg viewBox="0 0 16 18" aria-hidden="true"><path d="M1 1h14v16H1z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 8l4-5 4 5zm0 2h8l-4 5z" fill="currentColor"/></svg>
      Floor ${r.floor}</button>
    <div class="mines" title="Mines minus flags and spent mines" aria-label="${remaining} mines left">${icon('mine')}${String(remaining).padStart(2,'0')}</div>`
  button('elevator').onclick = () => camp()
  drawBoard(fresh)
  board.classList.toggle('flagging', flagging)
  button('dig').ariaPressed = String(!flagging)
  button('flag').ariaPressed = String(flagging)
  button('scan').innerHTML = `${icon('scan')}Scan <small>${r.scans}</small>`
  button('scan').disabled = !r.scans
  button('build').innerHTML = icon('cards') + (r.owned.length ? `<small>${r.owned.length}</small>` : '')
  const tip = r.floor === 1 && !r.chords && !r.paid
    ? '<span class="chord-hint">Click a number to chord</span>'
    : r.paid ? 'Blast bounty collected' : `Survive a blast for ${gems(bounty(r))}`
  get('#hint').innerHTML = !storage ? 'Storage unavailable · progress is temporary' :
    boss ? `Boss floor · Blasts cost 2 hearts${!r.paid ? ' · Bounty ' + gems(bounty(r)) : ''}` :
    `<span class="controls"><span class="mouse"></span> Dig <span class="mouse right"></span> Flag <b>·</b></span>${tip}`
  if (r.phase !== 'play') result()
}

function act(i: number, asFlag: boolean) {
  if (r.phase !== 'play') return
  const haul = r.haul
  const old = r.cover.join()
  const chords = r.chords
  if (asFlag) flag(r, i)
  const hit = asFlag ? '' : dig(p, i)
  if (old === r.cover.join()) {
    if (!asFlag && r.cover[i] !== 'open') notify('Remove the flag to dig here')
    else if (!asFlag && r.cells[i] > 0) notify('Match the number with nearby flags')
    return
  }
  if (hit) {
    tone(150, 90, 50)
    notify(hit + (r.haul > haul ? ` · +${r.haul - haul} crystals` : ''))
    get('.frame').animate([{transform:'translateX(-4px)'},{transform:'translateX(4px)'},{transform:'none'}],{duration:140})
  } else if (r.chords > chords) {
    tone(340, 510, 680)
    if (r.owned.includes('combo') && r.chords === 2) notify(`Double Tap · +${rank(r, 'combo')} on clear`)
  } else if (asFlag) tone(410, 560)
  else tone(230 + Math.max(0, r.cells[i]) * 60)
  render()
}

function cellIndex(event: Event) {
  const cell = (event.target as Element).closest('button')
  if (!cell) return
  const current = board.children[cursor] as HTMLElement
  current.tabIndex = -1
  cursor = Number(cell.dataset.index)
  cell.tabIndex = 0
  return cursor
}
board.onclick = event => {
  const i = cellIndex(event)
  if (i !== undefined) act(i, flagging && r.cover[i] !== 'open')
}
board.oncontextmenu = event => {
  event.preventDefault()
  const i = cellIndex(event)
  if (i !== undefined) act(i, true)
}
document.onkeydown = event => {
  if (dialog.open || event.altKey || event.ctrlKey || event.metaKey) return
  const key = event.key.toLowerCase()
  if (['d','f','s'].includes(key) && !event.repeat) button(({d:'dig', f:'flag', s:'scan'})[key]!).click()
  if (!board.contains(document.activeElement)) return
  const { width } = r
  const step = ({arrowleft:-1,arrowright:1,arrowup:-width,arrowdown:width})[key]
  if (!step) return
  event.preventDefault()
  const next = board.children[cursor + step] as HTMLElement | undefined
  if (next && (Math.abs(step) === width || Math.floor(cursor / width) === Math.floor((cursor + step) / width))) {
    (board.children[cursor] as HTMLElement).tabIndex = -1
    cursor += step
    next.tabIndex = 0
    next.focus()
  }
}
button('dig').onclick = () => { flagging = false; render() }
button('flag').onclick = () => { flagging = true; render() }
button('scan').onclick = () => {
  const before = [...r.cover]
  if (!scan(p)) return notify('Check your flags for a covered safe tile')
  tone(480, 720, 960)
  render()
  centerTile(r.cover.findIndex((state,i) => state !== before[i]))
}
button('sound').onclick = () => { p.muted = !p.muted; tone(440, 660); render() }

function panel(title: string, content: string, eyebrow = '', dismiss = true) {
  dialog.innerHTML = `${dismiss ? '<button class="close" aria-label="Close">×</button>' : ''}
    <div class="eyebrow">${eyebrow}</div><h2 id="heading">${title}</h2>${content}`
  dialog.oncancel = event => { if (!dismiss) event.preventDefault() }
  if (dismiss) get('.close').onclick = () => dialog.close()
  if (!dismiss && (sandbox || r.phase === 'won' || r.phase === 'lost')) {
    dialog.insertAdjacentHTML('beforeend', '<button id="dev-link">Developer settings</button>')
    button('dev-link').onclick = developerSettings
  }
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}

function cardView(key: Card, pick: boolean) {
  const [family, name, text, image] = cards[key]
  const level = rank(r, key) + Number(pick)
  const tag = pick ? 'button' : 'article'
  return `<${tag} data-card="${key}" class="${family}">${icon(image)}
    <div><small>${family}</small><h3>${name}${level > 1 ? ` ×${level}` : ''}</h3><p>${level > 1 ? 'Per rank · ' : ''}${text}</p></div></${tag}>`
}
function result() {
  const title = `Floor ${r.floor} cleared · +${r.reward} ${icon('gem')}`
  if (r.phase === 'won' || r.phase === 'lost') {
    const won = r.phase === 'won'
    tone(...(won ? [390,490,580,780] : [230,190,115]))
    panel(won ? 'Back at camp' : 'Cave-in!', `
      <img class="portrait" src="./assets/miner.png" alt="">
      <p>Floor ${r.start} → ${r.floor} · Deepest floor ${p.deepest}</p>
      <p>Banked ${gems(r.haul)} · Vault ${gems(p.bank)}</p>
      <button class="primary" id="again">Choose starting floor</button>
      <button class="full" id="shop">Starting tools</button>`, 'Expedition complete', false)
    button('again').onclick = () => camp()
    button('shop').onclick = vault
    return
  }
  tone(440,554,660,880)
  if (r.phase === 'draft' || r.phase === 'lift') {
    const riding = r.phase === 'lift'
    panel(riding ? 'Pack your gear' : 'Choose a power', `
      <div class="draft">${r.offers.map(c => cardView(c,true)).join('')}</div>
      <p>${riding ? `Choose ${r.picks} more before entering ${region(r.floor)}.` : 'Pick one to keep for this run. Duplicate powers stack.'}</p>
      ${riding && r.owned.length ? `<p>${r.owned.map(c => cards[c][1]).join(' · ')}</p>` : ''}`,
      riding ? `Elevator · Floor ${r.start}` : title, false)
    for (const card of r.offers) get(`[data-card="${card}"]`).onclick = () => descend(card)
  } else if (r.phase === 'checkpoint') {
    const stop = stops.find(s => s.floor === r.floor + 1)
    panel('Guardian defeated', `
      ${stop && !p.repaired.includes(stop.floor) ? `<p>The floor ${stop.floor} stop is available. Repair it at camp for ${gems(stop.cost)}. You can keep descending on foot for free.</p>` : ''}
      <p>Haul ${gems(r.haul)} · ${r.hp} / ${r.max} hearts</p>
      <button class="primary" id="next">Continue to floor ${r.floor + 1}</button>
      <button class="full" id="return">Bank haul &amp; return to camp</button>`, title, false)
    button('next').onclick = () => descend('next')
    button('return').onclick = () => descend('return')
  } else if (r.phase === 'camp') {
    panel('Make camp', `<p>Boss ahead · Every unblocked mine costs 2 hearts.</p>
      <p>${r.hp} / ${r.max} hearts · Bounty ${gems(4 + 2 * rank(r,'pay'))}</p>
      <button class="full" id="rest" ${r.hp === r.max ? 'disabled' : ''}>${icon('heart')}${r.hp === r.max ? 'Full health' : 'Rest · Heal 1 heart'}</button>
      <button class="full" id="stash">${icon('gem')}Take 3 crystals</button>`, title, false)
    button('rest').onclick = () => descend('rest')
    button('stash').onclick = () => descend('stash')
  } else {
    panel('Deeper still', `<button class="primary" id="next">Descend to floor ${r.floor + 1}</button>`, title, false)
    button('next').onclick = () => descend('next')
  }
}

function descend(choice: Parameters<typeof advance>[1]) {
  dialog.close()
  advance(p, choice)
  tone(440, 660)
  render(true)
}
function launch(floor: number) {
  if (!startRun(p, floor, seed())) return
  dialog.close()
  r = p.run
  tone(330,440,660)
  render(true)
}

function camp(scroll = 0) {
  const active = r.phase === 'play'
  const stations = [{ floor: 1, cost: 0, picks: 0 }, ...stops]
  const rows = stations.map(({floor, cost, picks}, index) => {
    const ready = floor === 1 || p.repaired.includes(floor)
    const locked = !ready && p.cleared < floor - 1
    const record = p.deepest >= floor && (!stations[index + 1] || p.deepest < floor + 10)
    const label = floor === 1 ? 'Surface' : region(floor)
    return `<div class="station ${ready ? 'lit' : locked ? 'locked' : 'broken'}">
      <div class="rail">${ready ? '<span class="cage"></span>' : '<i></i>'}</div>
      <div class="stop">
        <h3>${floor} · ${label}</h3>
        <p>${locked ? `Beat the floor ${floor - 1} guardian` : picks ? `Choose ${picks} starting cards` : 'Full descent · No starting cards'}</p>
        ${record ? `<small>${icon('miner')} Record · Floor ${p.deepest}</small>` : ''}
      </div>
      ${ready ? `<button data-ride="${floor}">${floor === 1 ? 'Start' : 'Ride'}</button>` :
        locked ? '<span class="lock" aria-label="Locked"></span>' :
        `<button data-repair="${floor}" ${p.bank < cost ? 'disabled' : ''}>Repair ${gems(cost)}</button>`}
    </div>`
  }).join('')
  panel('Mine elevator', `
    <div class="camp-art">${icon('miner')}</div>
    <div class="camp-bar">Vault ${gems(p.bank)}<span>${p.repaired.length} / ${stops.length} repaired</span></div>
    <div class="shaft">${rows}</div>
    <p>Repair once, ride free forever. Skipped floors give no crystals.</p>
    <button class="full" id="camp-back">${active ? 'Resume floor ' + r.floor : 'Tool'} · ${tools[active ? r.tool : p.tool].name}${active ? '' : ' · Change'}</button>`,
    'Mining camp', active)
  const shaft = get('.shaft')
  shaft.scrollTop = scroll
  button('camp-back').onclick = active ? () => dialog.close() : vault
  shaft.onclick = event => {
    const target = (event.target as Element).closest('button')
    if (!target) return
    const y = shaft.scrollTop
    if (target.dataset.repair) {
      if (!repair(p, Number(target.dataset.repair))) return
      tone(330,494,660,988)
      save()
      button('vault').innerHTML = gems(p.bank + (active ? r.haul : 0))
      camp(y)
      get(`[data-ride="${target.dataset.repair}"]`).closest('.station')?.classList.add('repaired')
      return
    }
    const floor = Number(target.dataset.ride)
    if (!active) return launch(floor)
    panel('Leave this run?', `<p>Starting at floor ${floor} gives up your current cards and ${r.haul} unbanked crystals. Your repairs stay unlocked.</p>
      <button class="primary" id="keep">Back to elevator</button>
      <button class="full" id="confirm">Start over at floor ${floor}</button>`)
    button('keep').onclick = () => camp(y)
    button('confirm').onclick = () => launch(floor)
  }
}

function vault() {
  const ended = ['won','lost'].includes(r.phase)
  panel('Starting tools', `
    <p>Bank ${gems(p.bank)} · Best win ${gems(p.best)}</p>
    <p>${ended ? 'Equip one tool for the next expedition.' : `This run holds ${r.haul} crystals. They bank on death or victory. Choose a tool for your next run.`}</p>
    ${(Object.keys(tools) as Tool[]).map(id => {
      const t = tools[id]
      const own = p.unlocked.includes(id)
      return `<button class="tool" data-tool="${id}" ${!own && t.cost > p.bank ? 'disabled' : ''}>
        ${icon(t.icon)}<span><h3>${t.name}</h3><p>${t.text}</p></span>
        ${!own ? gems(t.cost) : p.tool === id ? 'Equipped' : 'Equip'}</button>`
    }).join('')}
    <button class="primary" id="done">${ended ? 'Choose starting floor' : 'Back to run'}</button>`, 'Crystal vault', !ended)
  for (const id of Object.keys(tools) as Tool[]) {
    get(`[data-tool="${id}"]`).onclick = () => {
      if (!p.unlocked.includes(id)) {
        if (p.bank < tools[id].cost) return
        p.bank -= tools[id].cost
        p.unlocked.push(id)
      }
      p.tool = id
      tone(520,780)
      save()
      button('vault').innerHTML = gems(p.bank + (ended ? 0 : r.haul))
      vault()
    }
  }
  button('done').onclick = ended ? () => camp() : () => dialog.close()
}

button('vault').onclick = vault
button('help').onclick = () => panel('How to play', `
  <div class="guide">
    <h3>Dig every safe tile</h3><p>Each number counts mines in the eight surrounding tiles. Your opening is safe and every board can be solved by deduction.</p>
    <h3>Flag and chord</h3><p>Right-click or switch to Flag to mark a mine. Repeat to remove it. Blue flags come from powers. Click a number when adjacent flags and spent mines match it to dig the rest. Wrong flags can cost hearts.</p>
    <h3>Spend a heart?</h3><p>Survive your first unblocked blast each floor for ${gems(bounty(r))}. Blasts cost 1 heart, or 2 on floor 5 and every tenth floor. Spent mines stay on the board.</p>
    <h3>Build your run</h3><p>Draft six times in the first ten floors, then twice per ten floors while three choices remain. Some cards stack up to three times. Scan opens a random unflagged safe tile.</p>
    <h3>Ride the elevator</h3><p>Every tenth floor, defeat the guardian to reach a new stop up to floor 151. Keep descending or return with your haul. Tap the floor number to repair stops with banked crystals. Start from any repaired stop or the surface for free.</p>
    <p>Arrow keys move · Enter digs or flags · D dig mode · F flag mode · S scan</p>
  </div>`)
button('build').onclick = () => panel('Your build', `
  <article>${icon(tools[r.tool].icon)}<div><small>Starting tool</small><h3>${tools[r.tool].name}</h3><p>${tools[r.tool].text}</p></div></article>
  ${[...new Set(r.owned)].map(c => cardView(c,false)).join('') || '<p>Clear floor 1 to choose your first power.</p>'}
  <p>${r.chords} successful chords · ${r.paid ? 'Bounty collected' : 'Blast bounty ' + gems(bounty(r))}</p>
  ${r.owned.includes('insurance') ? `<p>Safety Net ${r.insured ? 'ready' : 'spent'}</p>` : ''}
  ${r.owned.includes('patch') ? `<p>Second Wind · ${r.survived % 3} / 3 blasts</p>` : ''}`)
button('menu').onclick = () => {
  panel('Expedition', `
    <p>Floor ${r.floor} · Haul ${gems(r.haul)}</p>
    <p>${storage ? 'Progress saves automatically in this browser.' : 'Storage unavailable. Progress is temporary.'}</p>
    <button class="primary" id="resume">Resume</button>
    <button class="full" id="gear">Starting tools</button>
    <button class="full" id="camp">Elevator &amp; new expedition</button>
    <button id="dev-link">Developer settings</button>`)
  button('dev-link').onclick = developerSettings
  button('resume').onclick = () => dialog.close()
  button('gear').onclick = vault
  button('camp').onclick = () => camp()
}

function developerSettings() {
  const keys = Object.keys(cards) as Card[]
  const groups = ['Blast', 'Precision', 'Scout'].map(family => `
    <fieldset class="${family}"><legend>${family}</legend>
      ${keys.filter(key => cards[key][0] === family).map(key => {
        const [,name,text,image] = cards[key]
        return `<label title="${text}">${icon(image)}${name}
          <select name="${key}" aria-label="${name}">
            ${Array.from({ length: maxRank(key) + 1 }, (_, level) =>
              `<option value="${level}" ${rank(r,key) === level ? 'selected' : ''}>${level || 'Off'}</option>`).join('')}
          </select></label>`
      }).join('')}
    </fieldset>`).join('')

  panel('Developer settings', `
    <p>Start a fresh test board. Sandbox changes stay in this tab and leave your campaign untouched.</p>
    <form id="settings">
      <div class="parameters">
        <label>Floor<input name="floor" type="number" min="1" max="999999" required value="${r.floor}"></label>
        <label>Board seed<input name="seed" type="number" min="0" max="4294967295" required value="${sandbox?.seed ?? seed()}"></label>
        <label>Starting tool<select name="tool">${(Object.keys(tools) as Tool[]).map(id =>
          `<option value="${id}" ${id === r.tool ? 'selected' : ''}>${tools[id].name}</option>`).join('')}</select></label>
        <label>Health<select name="health"><option value="0">Full</option>
          ${[1,2,3,4,5,6].map(n => `<option value="${n}">${n} / max</option>`).join('')}</select></label>
        <label>Crystals<input name="bank" type="number" min="0" max="99999" required value="${p.bank}"></label>
      </div>
      <div class="options">
        <label><input name="mines" type="checkbox" ${sandbox?.showMines ? 'checked' : ''}>Show mines</label>
        <label><input name="stops" type="checkbox" ${p.repaired.length === stops.length ? 'checked' : ''}>Unlock all stops</label>
        <button id="boss" type="button">Next guardian</button>
        <button id="reroll" type="button">New seed</button>
      </div>
      <div class="ranks">${groups}</div>
      <div class="options">
        <button type="button" id="clear-cards">Clear powers</button>
        <button type="button" id="max-cards">Max powers</button>
      </div>
      <div class="actions">
        ${sandbox ? '<button class="full" type="button" id="exit-dev">Return to campaign</button>' : ''}
        <button class="primary" type="submit">Start test floor</button>
      </div>
    </form>`, 'Sandbox')
  if (r.phase !== 'play') {
    get('.close').onclick = result
    dialog.oncancel = event => { event.preventDefault(); result() }
  }
  const form = document.querySelector<HTMLFormElement>('#settings')!
  const floor = form.querySelector<HTMLInputElement>('[name=floor]')!
  button('boss').onclick = () => { floor.valueAsNumber = (Math.floor((floor.valueAsNumber || 1) / 10) + 1) * 10 }
  button('reroll').onclick = () => { form.querySelector<HTMLInputElement>('[name=seed]')!.valueAsNumber = seed() }
  const selectors = form.querySelectorAll<HTMLSelectElement>('fieldset select')
  const life = form.querySelector<HTMLSelectElement>('[name=life]')!
  const health = form.querySelector<HTMLSelectElement>('[name=health]')!
  function updateHealth() {
    const max = 3 + Number(life.value)
    for (const option of health.options) option.disabled = Number(option.value) > max
    if (Number(health.value) > max) health.value = '0'
    health.options[0].text = `Full (${max})`
  }
  life.onchange = updateHealth
  updateHealth()
  for (const id of ['clear-cards', 'max-cards']) {
    button(id).onclick = () => {
      for (const select of selectors) select.selectedIndex = id === 'clear-cards' ? 0 : select.options.length - 1
      updateHealth()
    }
  }
  if (sandbox) button('exit-dev').onclick = () => {
    try { sessionStorage.removeItem(sandboxKey) } catch { storage = false }
    sandbox = null
    if (storage) campaign = load()
    p = campaign
    r = p.run
    dialog.close()
    render(true)
  }
  form.onsubmit = event => {
    event.preventDefault()
    const data = new FormData(form)
    const settings = {
      floor: floor.valueAsNumber, seed: Number(data.get('seed')), tool: data.get('tool') as Tool,
      health: Number(data.get('health')), bank: Number(data.get('bank')),
      allStops: data.has('stops'),
      owned: keys.flatMap(key => Array<Card>(Number(data.get(key))).fill(key)),
    }
    p = sandboxProfile(campaign, settings)
    sandbox = { profile: p, showMines: data.has('mines'), seed: settings.seed }
    r = p.run
    dialog.close()
    render(true)
  }
}
button('dev-mode').onclick = developerSettings
render(true)
