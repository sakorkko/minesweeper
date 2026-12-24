import { attack, bigChord, blocked, buyGear, buyProtection, buyUpgrade, capacity, coreFloors, gates, hazardAt, hazards, instruments, instrumentsAt, isBoss, oxygenCost, payout, progression, depthOf, strikeDelay, upgradeKeys, upgrades, type Upgrade } from './progression.ts'
import '@fontsource/jersey-10/latin-400.css'
import '@fontsource-variable/nunito/index.css'
import { engine, haptic, type PresetName } from 'vibration'
import { advance, audioModes, bounty, cards, damage, dig, flag, maxRank, newProfile, rank, region, repair, reroll, restore, sandboxProfile, charges, hiddenClues, reading, restoreClue, scan, startRun, stash, stops, tools, type Card, type Profile, type Tool } from './game.ts'
import { around, layout, mine } from './board.ts'
import { createAudio, type Effect } from './audio.ts'
import { createCave } from './cave.ts'
import { createEffects } from './effects.ts'
import { readSaveCode, saveCode } from './transfer.ts'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const board = get('#board')
const field = get('#field')
const dialog = document.querySelector('dialog')!
const base = get('#base')
const cave = createCave(document.querySelector<HTMLCanvasElement>('#cave')!)
const effects = createEffects(document.querySelector<HTMLCanvasElement>('#overlay')!)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const icon = (name: string) => `<img alt="" src="./assets/${name}.png">`
const gems = (n: number) => `<span class="gems">${icon('gem')}${n}</span>`
const key = 'minebound-v2'
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let storage = true
const hearts = (n: number) => n + (n === 1 ? ' heart' : ' hearts')
function load(): Profile {
  try {
    const save = localStorage.getItem(key)
    if (save) {
      const profile: Profile = JSON.parse(save)
      if (profile.meta && profile.audio && profile.run.cells) return restore(profile)
    }
  } catch {
    // A corrupt save starts over. Saving reports storage that is unavailable.
  }
  const profile = newProfile(seed())
  profile.run.phase = 'idle'
  return profile
}
const sandboxKey = 'minebound-sandbox-v2'
type Sandbox = { profile: Profile, showMines: boolean, seed: number }
let sandbox: Sandbox | null = null
try {
  const saved = sessionStorage.getItem(sandboxKey)
  if (saved) {
    const stored: Sandbox = JSON.parse(saved)
    restore(stored.profile)
    if (stored.profile.run.cells) sandbox = stored
  }
} catch {
  // Same as above: fall back to the campaign.
}
let campaign = load()
let p = sandbox?.profile ?? campaign
let r = p.run
let flagging = false
let audio: ReturnType<typeof createAudio> | undefined
let messageTimer: number
function notify(text: string) {
  const box = get('#message')
  box.textContent = text
  box.classList.add('visible')
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => box.classList.remove('visible'), 1900)
}

const standalone = matchMedia('(display-mode: standalone)').matches ||
  ('standalone' in navigator && navigator.standalone === true)
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const offerInstall = ios && !standalone
let offlineStatus = 'Offline play unavailable'
function setOfflineStatus(text: string) {
  offlineStatus = text
  for (const element of document.querySelectorAll('.offline-status')) element.textContent = text
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  setOfflineStatus('Preparing offline play…')
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !registration.active) setOfflineStatus('Reconnect and reopen to finish setup')
    })
    return navigator.serviceWorker.ready
  }).then(() => setOfflineStatus('Ready to play offline'))
    .catch(() => setOfflineStatus('Offline play unavailable'))
}

const fullscreen = button('fullscreen')
fullscreen.hidden = !document.fullscreenEnabled && !offerInstall
if (offerInstall && !document.fullscreenEnabled) {
  fullscreen.ariaLabel = fullscreen.title = 'Install as app'
  fullscreen.setAttribute('aria-haspopup', 'dialog')
  fullscreen.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M7 8H3v10h14V8h-4M10 13V2M6 6l4-4 4 4"/>
  </svg>`
}
document.onfullscreenchange = () => {
  const active = !!document.fullscreenElement
  fullscreen.ariaPressed = String(active)
  fullscreen.title = fullscreen.ariaLabel = active ? 'Exit fullscreen' : 'Enter fullscreen'
}
fullscreen.onclick = async () => {
  if (!document.fullscreenEnabled) return installGuide()
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen({navigationUI:'hide'})
  } catch {
    panel('Fullscreen unavailable', '<p>This browser blocked fullscreen mode. Try opening the game in its own tab.</p>')
  }
}

function installGuide() {
  const openSafari = location.protocol === 'https:'
    ? `<a href="x-safari-${new URL('./', location.href)}">Open in Safari</a>. If the link is blocked, copy this page’s address and paste it into Safari.`
    : 'Open this page in Safari.'
  panel('Install as app', `
    <img class="app-icon" src="./assets/icon-180.png" alt="">
    <ol class="install-steps">
      <li>${openSafari}</li>
      <li>In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>.</li>
      <li>Leave <b>Open as Web App</b> on if shown, then tap <b>Add</b>.</li>
      <li>Launch Minebound from your Home Screen while online. Wait for <b>Ready to play offline</b> at camp.</li>
    </ol>
    ${sandbox ? '' : `<p>The app may start with a separate save. Copy your progress here, then use Transfer save at camp in the app.</p>
    <button class="full" id="install-transfer">Transfer save</button>`}`)
  if (!sandbox) button('install-transfer').onclick = transferSave
}

function transferSave() {
  panel('Transfer save', `
    <p>Copy your campaign here, then paste the code in the other app or browser. The two saves stay separate.</p>
    <button id="copy-save" class="full">Copy save code</button>
    <textarea id="save-code" aria-label="Save code" placeholder="Paste a save code here" autocapitalize="off" spellcheck="false"></textarea>
    <p role="status" id="save-status"></p>
    <button id="review-save" class="primary">Review save</button>`)
  const field = dialog.querySelector('textarea')!
  const status = get('#save-status')
  button('copy-save').onclick = async () => {
    const code = saveCode(campaign)
    try {
      await navigator.clipboard.writeText(code)
      status.textContent = 'Save code copied.'
    } catch {
      field.value = code
      field.focus()
      field.select()
      status.textContent = 'Select and copy the code above.'
    }
  }
  button('review-save').onclick = () => {
    let incoming: Profile
    try {
      incoming = readSaveCode(field.value.trim())
    } catch {
      status.textContent = 'Invalid code. Copy the full save and try again.'
      return
    }
    panel('Replace save?', `
      <p>Current · Floor ${campaign.deepest} reached · ${gems(campaign.bank)}</p>
      <p>Incoming · Floor ${incoming.deepest} reached · ${gems(incoming.bank)}</p>
      <p>This replaces your campaign and any active run on this device.</p>
      <button id="import-save" class="primary">Replace save</button>
      <button id="cancel-save" class="full">Cancel</button>
      <p role="status" id="save-status"></p>`)
    button('cancel-save').onclick = () => dialog.close()
    button('import-save').onclick = () => {
      try {
        localStorage.setItem(key, JSON.stringify(incoming))
      } catch {
        get('#save-status').textContent = 'Storage unavailable. Your save was not replaced.'
        return
      }
      campaign = p = incoming
      r = p.run
      render(true)
      if (r.phase === 'play') home()
    }
  }
}

function showTrack() {
  const title = document.getElementById('track-title')
  if (title) title.textContent = audio?.title ?? 'Audio unavailable'
}
// iOS 17 and later; missing from TypeScript's DOM types.
declare global { interface Navigator { audioSession?: { type: 'playback' | 'ambient' } } }
function updateSound() {
  const { background, effects } = p.audio
  const silent = !background && !effects
  button('sound').classList.toggle('silent', silent)
  // Playback sounds even with the iPhone's silent switch on, but pauses other apps' music, so hold it only while needed.
  if (navigator.audioSession) navigator.audioSession.type = silent || document.hidden ? 'ambient' : 'playback'
  audio?.mix(p.audio)
}
document.addEventListener('click', () => {
  if (!window.AudioContext) return
  if (!audio) {
    audio = createAudio(showTrack)
    updateSound()
  }
  if (audio.ctx.state !== 'running') void audio.ctx.resume().catch(() => {
    // Retry on the next gesture if the audio device is unavailable.
  })
}, {capture:true})

function sound(clip: Effect, rate = 1, volume = 1) {
  if (p.audio.effects && !document.hidden) void audio?.sound(clip, rate, volume)
}

// The engine also reports support on computers and iPads, which have no haptics. An iPhone can claim to be a Mac, so tell
// it from an iPad by size.
const canFeel = engine === 'vibrate' ? /Android/.test(navigator.userAgent)
  : engine !== 'none' && Math.min(screen.width, screen.height) < 600
// Call this while handling the tap. From iOS 26.5 an iPhone plays one light tick per tap whatever the preset, and none
// for a hold.
function feel(preset: PresetName) {
  if (canFeel && p.audio.haptics) haptic(preset)
}

const sees = { plus: 'sees two tiles up, down, left and right', cross: 'sees two tiles along each diagonal' }

function tile(i: number) {
  const { width } = r
  const state = r.cover[i]
  const n = r.cells[i]
  const cell = document.createElement('button')
  cell.dataset.index = String(i)
  const open = state === 'open'
  const exposed = n === mine && open
  const clue = reading(p,i)
  const shape = open ? r.shapes[i] : undefined
  const label = clue ? clue.label + (charges(p,clue.tool) ? ', tap to restore' : ', no charges') : open ? exposed ? 'Spent mine' : shape ? `${n}, ${sees[shape]}` : n || 'Empty' : { closed: 'Covered', mark: 'Marked mine', flag: 'Flag' }[state]
  cell.ariaLabel = `Row ${Math.floor(i / width) + 1}, column ${i % width + 1}, ${label}`
  cell.className = open ? exposed ? 'exploded' : `open n${n} ${shape ?? ''}` : 'rock ' + state
  if (clue) {
    cell.className = 'open partial tool' + clue.tool
    cell.textContent = clue.text
    cell.title = clue.label
  } else if (open) cell.innerHTML = exposed ? icon('burst') : n ? String(n) : ''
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
  const column = (i: number) => i % r.width
  const row = (i: number) => Math.floor(i / r.width)
  if (fresh) {
    cursor = Math.max(0, r.cover.findIndex(state => state !== 'open'))
    board.replaceChildren(...r.cells.map((_, i) => tile(i)))
  } else {
    const focus = board.contains(document.activeElement)
    const big = r.cover.filter((state, i) => state === 'open' && board.children[i].classList.contains('rock')).length >= bigChord
    for (const [i, state] of r.cover.entries()) {
      const old = board.children[i]
      if (old.classList.contains('exploded')) continue
      if (old.classList.contains(state) && (!old.classList.contains('partial') || reading(p,i))) continue
      const next = tile(i)
      old.replaceWith(next)
      if (state === 'open') next.classList.add(big ? 'crumble' : 'reveal')
      if (big) next.style.animationDelay = Math.hypot(column(i) - column(cursor), row(i) - row(cursor)) * 26 + 'ms'
    }
    if (focus) (board.children[cursor] as HTMLElement).focus({preventScroll:true})
  }
  const current = board.children[cursor] as HTMLElement
  current.tabIndex = 0
}

function save() {
  try {
    if (sandbox) sessionStorage.setItem(sandboxKey, JSON.stringify(sandbox))
    else localStorage.setItem(key, JSON.stringify(p))
  } catch { storage = false }
}

document.onvisibilitychange = updateSound

// A double press or held key must not act on the screen that replaces the current one.
let ignoreUntil = 0
const ignorePresses = (time = 350) => { ignoreUntil = performance.now() + time }
document.addEventListener('click', event => {
  if (performance.now() > ignoreUntil) return
  event.preventDefault()
  event.stopImmediatePropagation()
}, {capture:true})
// Captured after the filter above and before the button's own handler, which may disable or redraw it.
// Tiles are left to `act`, which knows whether the press did anything.
document.addEventListener('click', event => {
  // A scripted click comes from a press that was already felt.
  if (event.isTrusted && (event.target as Element).closest('button:enabled:not([data-index])')) feel('selection')
}, {capture:true})
document.addEventListener('keydown', event => {
  if (event.repeat && event.key === 'Enter') event.preventDefault()
}, {capture:true})

// Unbanked haul stays apart: only the vault can be spent.
function showVault() {
  const running = base.hidden && !['idle','won','lost'].includes(r.phase)
  button('vault').innerHTML = gems(p.bank) + (running ? `<small title="Haul">+${r.haul}</small>` : '')
}

// `wait` holds the result back while an effect plays over the finished board.
function render(fresh = false, wait = 0) {
  base.hidden = true
  base.replaceChildren()
  save()
  document.body.classList.toggle('sandbox', !!sandbox)
  if (fresh) {
    ignorePresses()
    flagging = false
    setZoom(1)
    get('#message').classList.remove('visible')
  }
  const boss = isBoss(r.floor)
  const strike = attack(p)
  cave.show(region(r.floor).index, true, boss ? strike ? Math.max(0, 4 - r.strikeIn) : 0 : undefined)
  document.body.style.setProperty('--cols', String(r.width))
  document.body.classList.toggle('boss', boss)
  document.body.classList.toggle('guardian', !!strike)
  document.body.style.setProperty('--rows', String(r.cells.length / r.width))
  get('h1').innerHTML = `<i></i>${strike ? 'Shaft Guardian' : boss ? 'The Crusher' : region(r.floor).name}<i></i>`
  showVault()
  updateSound()
  let remaining = 0
  for (const [i, n] of r.cells.entries()) {
    if (n === mine && r.cover[i] !== 'open') remaining++
    if (['flag', 'mark'].includes(r.cover[i])) remaining--
  }
  const shields = Number(r.floorShield) + Number(r.regionShield)
  get('.status').innerHTML = `<div class="hearts" aria-label="${r.hp} of ${r.max} hearts" title="${r.hp} of ${r.max} hearts">
    ${r.max + shields > 3 ? icon('heart') + r.hp + '/' + r.max : icon('heart').repeat(r.hp) + '<span>' + icon('heart').repeat(r.max - r.hp) + '</span>'}
    ${icon('shield').repeat(shields)}</div>
    <button id="elevator" title="Mining camp and elevator" aria-label="Elevator · Floor ${r.floor}">
      <svg viewBox="0 0 16 18" aria-hidden="true"><path d="M1 1h14v16H1z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 8l4-5 4 5zm0 2h8l-4 5z" fill="currentColor"/></svg>
      Floor ${r.floor}</button>
    <div class="mines" title="Mines minus flags and spent mines" aria-label="${remaining} mines left">${icon('mine')}${String(remaining).padStart(2,'0')}</div>`
  button('elevator').onclick = () => camp()
  const air = capacity(p.meta)
  const low = r.air <= 5
  const cost = oxygenCost(p)
  const hazard = hazardAt(p.meta, r.floor)
  const blast = damage(r.floor)
  const warnings = [
    r.air < cost ? 'Next dig costs 1 heart' : hazard?.extraAirEvery ? `Thin air · Next dig costs ${cost} oxygen` : '',
    hazard?.hit ? `${hazard.name} · −1 HP on clear` : '',
    blast > 1 ? `Mines −${blast} HP` : '',
  ].filter(Boolean)
  get('#air').innerHTML = `<span class="${low ? 'low' : ''}">Oxygen ${r.air}/${air}</span>
    <progress max="${air}" value="${r.air}" aria-label="Oxygen"></progress>
    <button id="workshop">Upgrades</button>`
  button('workshop').onclick = () => workshop()
  const meter = get('#strike')
  meter.hidden = !strike
  if (strike) {
    const sonar = !r.strikes && r.owned.includes('pulse')
    // Once the floor is over the countdown stops at nothing.
    const left = r.phase === 'play' || r.phase === 'lost' && r.strikeIn < strike.interval ? r.strikeIn : 0
    const beaten = r.phase !== 'play' && r.phase !== 'lost'
    meter.classList.toggle('low', r.strikeIn <= 3)
    meter.innerHTML = `<span>${beaten ? 'Defeated' : `Strike in <b>${left}</b>`}</span>
      <div class="pips" aria-hidden="true">${Array.from({ length: strike.interval }, (_, i) => `<i ${i < left ? 'class="on"' : ''}></i>`).join('')}</div>
      <span class="harm">${beaten ? '' : sonar ? icon('scan') + 'Blocked' : `−${strike.damage}${icon('heart')}`}</span>`
    meter.ariaLabel = `Guardian strikes in ${r.strikeIn} ${r.strikeIn === 1 ? 'dig' : 'digs'}. ${sonar ? 'Sonar blocks it' : `Costs ${hearts(strike.damage)}`}`
  }
  const active = instrumentsAt(r.floor).filter(t => p.meta.gear[t.floor] !== 3)
  get('#readings').innerHTML = `<span>Depth ${depthOf(r.floor)} · ${(r.floor - 1) % 5 + 1}/5</span>` +
    active.map(t => `<button class="tool${t.floor}" title="${t.hint} · ${t.gear}" aria-label="${t.gear}, ${charges(p,t.floor)} charges, open workshop">${t.symbol} ${active.length === 1 ? `<span>${t.gear}</span>` : ''} ×${charges(p,t.floor)}</button>`).join('')
  get('#readings').onclick = event => {
    if ((event.target as Element).closest('button')) workshop('Gates')
  }
  drawBoard(fresh)
  board.classList.toggle('flagging', flagging)
  button('dig').ariaPressed = String(!flagging)
  button('flag').ariaPressed = String(flagging)
  button('scan').innerHTML = `${icon('scan')}Scan <small>${r.scans}</small>`
  button('scan').disabled = !r.scans
  button('build').innerHTML = icon('cards') + (r.owned.length ? `<small>${r.owned.length}</small>` : '')
  const tip = r.floor === 1 && !r.chords && !r.paid
    ? r.cover.includes('flag') ? 'Mines flagged? Press their number to dig the rest'
    : `<span class="chord-hint">Click a number to chord</span><span class="hold-hint">Tap to ${flagging ? 'flag · Hold to dig' : 'dig · Hold to flag'}</span>`
    : r.paid ? 'Blast bounty collected' : `Survive a blast for ${gems(bounty(r))}`
  const newShapes = layout(r.floor).shapes && !layout(r.floor - 5).shapes
  get('#hint').innerHTML = !storage ? 'Storage unavailable · progress is temporary' :
    newShapes && !r.actions ? 'Marked numbers see further · Hold one to look' :
    warnings.length ? (boss ? `<span class="foe">${strike ? 'Shaft Guardian' : 'The Crusher'} ·</span>` : '') + warnings.join(' · ') :
    `<span class="controls"><span class="mouse"></span> Dig <span class="mouse right"></span> Flag <b>·</b></span>${tip}`
  if (r.phase === 'idle') home()
  else if (r.phase === 'play') return
  else if (!wait || calm.matches) result()
  else {
    ignorePresses(wait + 350)
    setTimeout(result, wait)
  }
}

// Draw a turn that may have ended the floor. `lead` leaves time for a strike to land first.
function finish(lead = 0) {
  if (r.phase === 'play') return render()
  setZoom(1)
  const lost = r.phase === 'lost'
  const beaten = !lost && isBoss(r.floor)
  render(false, lead + (lost ? 1100 : beaten ? 1900 : 900))
  if (lost) {
    cave.miner('fall')
    return effects.collapse(lead + 1100)
  }
  const mines = r.cells.flatMap((n, i) => n === mine && r.cover[i] !== 'open' ? [board.children[i]] : [])
  const haul = get('#vault small')
  effects.clear(mines, button('vault'), r.reward, share => haul.textContent = `+${r.haul - Math.round(r.reward * (1 - share))}`, lead + (beaten ? 900 : 0))
  cave.miner('cheer')
  if (beaten) {
    cave.crumble()
    effects.rubble(get('.frame'))
    notify(attack(p) ? 'Guardian defeated' : 'The Crusher falls')
  }
}

function act(i: number, asFlag: boolean) {
  if (r.phase !== 'play') return
  const clue = reading(p,i)
  if (clue && !asFlag) {
    const tool = instruments.find(t => t.floor === clue.tool)!
    if (!restoreClue(p,i)) {
      notify(p.meta.gear[clue.tool] ? `${tool.gear} out of charges` : `Needs ${tool.gear} · See Upgrades`)
      return
    }
    feel('light')
    sound('scan',1.25,0.65)
    render()
    return
  }
  const before = [...r.cover]
  const { chords, strikes, strikeIn, hp, haul } = r
  if (asFlag) flag(r, i)
  const hit = asFlag ? '' : dig(p, i)
  if (!hit && before.join() === r.cover.join()) {
    if (!asFlag && r.cover[i] !== 'open') notify('Remove the flag to dig here')
    else if (!asFlag && r.cells[i] > 0) notify('Match the number with nearby flags')
    return
  }
  feel('light')
  const opened = r.cover.flatMap((state, j) => state === 'open' && before[j] !== 'open' ? [j] : [])
  const spent = opened.find(j => r.cells[j] === mine)
  const struck = r.strikes > strikes
  const over = r.phase !== 'play'
  // Every dig lowers the countdown by one. Anything above that was pushed back by a big chord.
  const pushed = attack(p) && !struck && !over && !asFlag ? r.strikeIn - strikeIn + 1 : 0
  if (struck) {
    save()
    ignorePresses(effects.impact)
    effects.strike(field, get('.frame'), hit === 'Sonar blocked the strike', cave.strike())
    setTimeout(show, effects.impact)
  } else show()

  function show() {
    if (hit) {
      // Too late for the iPhone's one tick per tap: it would play on the next tap instead.
      if (engine !== 'ios-relay') feel('error')
      if (hit === 'Sonar blocked the strike') sound('scan')
      else if (hit === 'Blast blocked') sound('blast',1.3,0.45)
      else sound(hit === 'Mine hit' ? 'blast' : 'rumble')
      const gain = over ? 0 : r.haul - haul
      notify([hit, r.hp < hp && `−${over && struck ? attack(p)!.damage : hp - r.hp} HP`, gain && `+${gain} ${gain === 1 ? 'crystal' : 'crystals'}`].filter(Boolean).join(' · '))
    } else if (over) sound('reward')
    else if (r.chords > chords) {
      sound('dig',0.79)
      sound('flag',1.18,0.65)
      if (pushed) {
        sound('scan',0.8,0.7)
        notify(`Big chord · Strike pushed back ${pushed}`)
      } else if (r.owned.includes('combo') && r.chords === 2) notify(`Double Tap · +${rank(r, 'combo')} on clear`)
    } else if (asFlag) sound('flag',r.cover[i] === 'flag' ? 1 : 0.78)
    else sound('dig',0.91 + Math.random() * 0.18)

    finish(struck ? 500 : 0)
    if (spent !== undefined) {
      if (r.hp === hp) effects.shield(board.children[spent])
      else {
        effects.blast(board.children[spent], get('.frame'))
        effects.cost(board.children[spent], `−${damage(r.floor)}${icon('heart')}`)
      }
    }
    if (r.hp < hp) {
      effects.lose(get('.hearts'))
      if (!over) cave.miner('flinch')
    }
    if (pushed) {
      const count = get('#strike b')
      const start = r.strikeIn - pushed
      count.textContent = String(start)
      effects.pushBack(board.children[i], [...document.querySelectorAll('.pips i')].slice(start, r.strikeIn), landed => {
        count.textContent = String(start + landed)
        if (landed === pushed) cave.recoil()
      })
    } else if (opened.length >= 18) {
      effects.bats(board.children[i])
      cave.flare()
    }
  }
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
  if (looked) looked = false
  else if (i !== undefined) act(i, flagging && r.cover[i] !== 'open')
}

// Holding a number lights up the tiles it counts. Letting go does not chord.
let looked = false
let lookTimer: number
board.onpointerdown = event => {
  clearTimeout(lookTimer)
  looked = false
  const cell = (event.target as Element).closest('button')
  const i = Number(cell?.dataset.index)
  if (!cell || event.button || r.cover[i] !== 'open' || r.cells[i] <= 0) return
  lookTimer = window.setTimeout(() => {
    looked = true
    board.classList.add('looking')
    for (const j of [i, ...around(r,i)]) board.children[j].classList.add('seen')
  }, 250)
}
document.onpointerup = document.onpointercancel = stopLooking
function stopLooking() {
  clearTimeout(lookTimer)
  board.classList.remove('looking')
  for (const cell of board.querySelectorAll('.seen')) cell.classList.remove('seen')
}
let touching = false
let pressTimer: number
board.ontouchstart = event => {
  clearTimeout(pressTimer)
  if (event.touches.length !== 1) return
  const i = cellIndex(event)
  if (i === undefined) return
  const origin = event.touches[0]
  const cell = board.children[i] as HTMLElement
  touching = true
  let held = false
  cell.ontouchmove = event => {
    const t = event.touches[0]
    if (Math.hypot(t.clientX - origin.clientX, t.clientY - origin.clientY) > 10) clearTimeout(pressTimer)
  }
  // The press replaces the tile. Its touchend no longer bubbles to the board.
  cell.ontouchend = cell.ontouchcancel = event => {
    clearTimeout(pressTimer)
    touching = false
    if (held && event.cancelable) event.preventDefault()
  }
  if (r.cover[i] !== 'open') pressTimer = window.setTimeout(() => {
    held = true
    act(i, !flagging)
  }, 420)
}

// Pinching zooms the board inside its field, so the HUD stays in place. One finger scrolls the field.
let zoom = 1
function setZoom(value: number) {
  zoom = value
  field.style.setProperty('--zoom', String(zoom))
}
function measure(touches: TouchList) {
  const [a, b] = [touches[0], touches[1]]
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
}
// The spot on the board between the fingers, as a share of its size, stays between them.
let pinch: { zoom: number, gap: number, x: number, y: number } | undefined
// One of the fingers may land on the HUD, so the whole page listens.
document.addEventListener('touchstart', event => {
  pinch = undefined
  if (event.touches.length < 2) return
  clearTimeout(pressTimer)
  stopLooking()
  if (event.touches.length > 2 || r.phase !== 'play' || document.body.classList.contains('magnified')) return
  if (![event.touches[0], event.touches[1]].some(touch => field.contains(touch.target as Element))) return
  const { x, y, gap } = measure(event.touches)
  const box = board.getBoundingClientRect()
  pinch = { zoom, gap, x: (x - box.left) / box.width, y: (y - box.top) / box.height }
})
document.addEventListener('touchmove', event => {
  if (!pinch || event.touches.length !== 2) return
  if (event.cancelable) event.preventDefault()
  const { x, y, gap } = measure(event.touches)
  setZoom(Math.min(2, Math.max(1, pinch.zoom * gap / pinch.gap)))
  const box = board.getBoundingClientRect()
  field.scrollBy(box.left + pinch.x * box.width - x, box.top + pinch.y * box.height - y)
}, {passive:false})
for (const type of ['touchend', 'touchcancel']) document.addEventListener(type, () => {
  if (zoom < 1.1) setZoom(1)
  pinch = undefined
})
// The page itself can still be zoomed from a dialog. The game must then let a pinch zoom it back out.
function checkPageZoom() {
  document.body.classList.toggle('magnified', !!visualViewport && visualViewport.scale > 1.01)
}
visualViewport?.addEventListener('resize', checkPageZoom)
// A reload can restore the page's zoom without a resize.
addEventListener('pageshow', checkPageZoom)
board.oncontextmenu = event => {
  event.preventDefault()
  if (touching || event.pointerType === 'touch') return
  const i = cellIndex(event)
  if (i !== undefined) act(i, true)
}
document.onkeydown = event => {
  if (!base.hidden || dialog.open || event.altKey || event.ctrlKey || event.metaKey) return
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
  const { hp } = r
  if (!scan(p)) return notify('Check your flags for a covered safe tile')
  if (r.hp < hp) feel('error')
  sound(r.phase === 'play' ? 'scan' : r.phase === 'lost' ? 'rumble' : 'reward')
  finish()
  const revealed = r.cover.findIndex((state,i) => state !== before[i])
  if (!dialog.open) board.children[revealed]?.scrollIntoView({block:'nearest'})
}
button('sound').onclick = () => {
  const settings = p.audio
  panel('Audio', `
    <div class="tabs tracks" aria-label="Background audio" role="group">
      <button id="arcade">Arcade</button><button id="lantern2">Lanterns Below II</button>
      <button id="ambience">Ambience</button>
    </div>
    <div class="player"><small>On loop</small><h3 id="track-title" aria-live="polite"></h3></div>
    <div class="mixer">
      <label for="background" id="background-label"></label><output for="background"></output>
      <input id="background" type="range">
      <label for="effects">Sound effects</label><output for="effects"></output>
      <input id="effects" type="range">
      ${canFeel ? `<label for="haptics" data-vibration-ignore>Haptics</label>
      <input id="haptics" type="checkbox" switch ${settings.haptics ? 'checked' : ''}>` : ''}
    </div>`)
  dialog.querySelector('#haptics')?.addEventListener('change', () => {
    settings.haptics = !settings.haptics
    // An iPhone ticks for its native switch by itself.
    if (engine === 'vibrate') feel('selection')
    save()
  })
  function refresh() {
    for (const mode of audioModes) button(mode).ariaPressed = String(settings.mode === mode)
    get('#background-label').textContent = settings.mode === 'ambience' ? 'Ambience volume' : 'Music volume'
    showTrack()
  }
  for (const mode of audioModes) button(mode).onclick = () => {
    settings.mode = mode
    updateSound()
    refresh()
    save()
  }
  for (const key of ['background','effects'] as const) {
    const input = dialog.querySelector<HTMLInputElement>('#' + key)!
    const output = get(`output[for="${key}"]`)
    input.value = String(settings[key])
    output.textContent = input.value + '%'
    input.oninput = () => {
      settings[key] = input.valueAsNumber
      output.textContent = input.value + '%'
      updateSound()
    }
    input.onchange = () => {
      if (key === 'effects') sound('flag')
      save()
    }
  }
  refresh()
}

function panel(title: string, content: string, eyebrow = '', dismiss = true) {
  dialog.innerHTML = `${dismiss ? '<button class="close" aria-label="Close">×</button>' : ''}
    <div class="eyebrow">${eyebrow}</div><h2 id="heading">${title}</h2>${content}`
  dialog.oncancel = event => { if (!dismiss) event.preventDefault() }
  if (dismiss) get('.close').onclick = () => dialog.close()
  if (base.hidden && !dismiss && (sandbox || r.phase === 'won' || r.phase === 'lost')) {
    dialog.insertAdjacentHTML('beforeend', '<button id="dev-link">Developer settings</button>')
    button('dev-link').onclick = developerSettings
  }
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}

// What a hazard does at a protection rank, matching hazardAt.
function hazardEffect(h: typeof hazards[number], level: number) {
  if (level === 2) return 'Immune'
  const every = (h.interval || 2) * (level + 1)
  if (!h.interval) return `1 extra oxygen every ${every} digs`
  return `−1 heart after every ${every === 1 ? 'floor' : every + ' floors'}`
}

function cardView(key: Card, pick: boolean) {
  const [family, name, text, image] = cards[key]
  const level = rank(r, key) + Number(pick)
  const tag = pick ? 'button' : 'article'
  return `<${tag} data-card="${key}" class="${family}">${icon(image)}
    <div><small>${family}</small><h3>${name}${level > 1 ? ` ×${level}` : ''}</h3><p>${level > 1 ? 'Per rank · ' : ''}${text}</p></div></${tag}>`
}
function result() {
  ignorePresses()
  const title = `<span>${attack(p) ? 'Guardian defeated' : `Floor ${r.floor} cleared`} · +${r.reward} ${icon('gem')}</span>${hazardAt(p.meta,r.floor)?.hit ? `<span>${r.notice} · −1 ${icon('heart')}</span>` : ''}`
  if (r.phase === 'won' || r.phase === 'lost') {
    const won = r.phase === 'won'
    panel(won ? 'Back at camp' : 'Cave-in!', `
      <img class="portrait ${won ? '' : 'fallen'}" src="./assets/miner.png" alt="">
      <p>Floor ${r.start} → ${r.floor} · Deepest floor ${p.deepest}</p>
      ${!won && r.notice ? `<p>Last hit · ${r.notice}</p>` : ''}
      ${won ? `<p>Banked ${gems(r.banked)}</p>` :
        `<p>Kept ${gems(r.banked)} of your haul</p><p>Banking at a checkpoint would have paid ${gems(payout(p,'won'))}</p>`}
      <p>Vault ${gems(p.bank)}</p>
      <button class="primary" id="again">Mining camp</button>
      <button class="full" id="upgrade">Permanent upgrades</button>
      <button class="full" id="shop">Starting tools</button>`, won ? 'Expedition complete' : 'Expedition over', false)
    button('again').onclick = home
    button('shop').onclick = vault
    button('upgrade').onclick = () => workshop()
    return
  }
  if (r.phase === 'draft' || r.phase === 'lift') {
    const riding = r.phase === 'lift'
    panel(riding ? 'Pack your gear' : 'Choose a power', `
      <div class="draft">${r.offers.map(c => cardView(c,true)).join('')}</div>
      <p>${riding ? `Choose ${r.picks} more before entering ${region(r.floor).name}.` : 'Pick one to keep for this run. Duplicate powers stack.'}</p>
      ${r.rerolls ? `<button class="full" id="reroll">Reroll · ${r.rerolls} left</button>` : ''}
      ${riding && r.owned.length ? `<p>${r.owned.map(c => cards[c][1]).join(' · ')}</p>` : ''}`,
      riding ? `Starting gear · Floor ${r.start}` : title, false)
    if (r.rerolls) button('reroll').onclick = () => {
      const remaining = r.rerolls
      reroll(r)
      if (remaining === r.rerolls) { button('reroll').textContent = 'No other powers left'; return }
      save()
      result()
    }
    for (const card of r.offers) get(`[data-card="${card}"]`).onclick = () => descend(card)
  } else if (r.phase === 'checkpoint') {
    const destination = r.floor + 1
    const stop = stops.find(s => s.floor === destination)
    const gate = blocked(p.meta, destination)
    const upcoming = instrumentsAt(destination)
    const boss = destination + 4
    const needed = hiddenClues(boss)
    const short = upcoming.filter(t => (p.meta.gear[t.floor] ?? 0) * 3 < needed)
    const hazard = hazards.find(h => destination >= h.from && destination <= h.until)
    const strike = attack(p, boss)
    panel(r.floor === gates.at(-1)!.floor ? 'You beat the Core' : 'Bank or risk it?', `
      <p>Haul ${gems(r.haul)} · ${r.hp} / ${r.max} hearts${coreFloors.includes(r.floor) ? ` · Cores ${p.meta.cores.length} / ${coreFloors.length}` : ''}</p>
      <div class="wager">
        <button id="return"><h3>Bank it</h3>${gems(payout(p,'won'))}<p>Haul ×3. The run ends.</p></button>
        ${gate ? `<button id="gate"><h3>${gate.name}</h3><span>${gate.gear}${gate.prices.length ? ' ' + gems(gate.prices[0]) : ''}</span><p>Needed for floor ${destination}. View gate equipment.</p></button>` :
        `<button class="primary" id="next"><h3>Risk floor ${destination}</h3><span class="left">${icon('heart')}${r.hp} left</span><p>If you die, you keep ${gems(payout(p,'lost'))} (×1).</p></button>`}
      </div>
      <div class="ahead">
        <h3>Depth ${depthOf(destination)} · ${region(destination).name}</h3>
        ${stops.some(s => s.floor === destination) ? '' : '<p>The mine has no bottom from here. Go as deep as you dare.</p>'}
        ${hazard ? `<p><b>${hazard.name}</b> ${hazardEffect(hazard, p.meta.protection[hazard.from] ?? 0)}.</p>` : ''}
        ${upcoming.length ? `<p><b>${upcoming.map(t => t.name).join(', ')}</b> ${upcoming.length === 1 ? `${upcoming[0].symbol} · ${upcoming[0].hint}. Tap to restore with the ${upcoming[0].gear}.` : 'Both clue effects mix.'}</p>` : ''}
        ${strike ? `<p><b>Guardian</b> Floor ${boss}. Strikes for ${hearts(strike.damage)} every ${strike.interval} digs.</p>` : ''}
        <p><b>Mines</b> Cost ${hearts(damage(destination))}, ${damage(boss)} on the boss floor.</p>
        ${layout(destination).shapes && !layout(r.floor).shapes ? `<p><b>Long numbers</b> Marked at the sides, a number ${sees.plus}. Marked at the corners, it ${sees.cross}. Hold any number to see its area.</p>` : ''}
        ${layout(destination).pairs && !layout(r.floor).pairs ? '<p><b>Pairs</b> Boards now need two clues read together. See the field guide.</p>' : ''}
      </div>
      ${short.length ? `<p class="risk">You may have to guess some clues.<br>${short.map(t => `${t.gear} restores ${(p.meta.gear[t.floor] ?? 0) * 3} of ${needed} · ${gems(t.prices[p.meta.gear[t.floor] ?? 0])}`).join('<br>')}</p>` : ''}
      ${gate ? '' : short.length ? '<button class="full" id="gate">View instruments</button>' : ''}
      ${!gate && stop && !p.repaired.includes(stop.floor) ? `<p>Elevator stop ${stop.floor} · Repair at camp ${gems(stop.cost)}</p>` : ''}`, title, false)
    if (gate || short.length) button('gate').onclick = () => workshop('Gates')
    if (!gate) button('next').onclick = () => descend('next')
    button('return').onclick = () => descend('return')
  } else if (r.phase === 'camp') {
    const boss = r.floor + 1
    const strike = attack(p, boss)
    panel('Make camp', `<p>Boss on floor ${boss} · Clear every safe tile. Unblocked mines cost ${damage(boss)} hearts each.</p>
      ${strike ? `<p>The guardian strikes for ${hearts(strike.damage)} every ${strike.interval} digs. A chord that opens ${bigChord} or more tiles pushes the strike back by ${strikeDelay}.</p>` : ''}
      <p>${r.hp} / ${r.max} hearts · Bounty ${gems(bounty(r))}</p>
      <button class="full" id="rest" ${r.hp === r.max ? 'disabled' : ''}>${icon('heart')}${r.hp === r.max ? 'Full health' : 'Rest · Heal 1 heart'}</button>
      <button class="full" id="stash">${icon('gem')}Take ${stash(r.floor)} crystals</button>`, title, false)
    button('rest').onclick = () => descend('rest')
    button('stash').onclick = () => descend('stash')
  } else {
    panel('Deeper still', `<button class="primary" id="next">Descend to floor ${r.floor + 1}</button>`, title, false)
    button('next').onclick = () => descend('next')
  }
}

function descend(choice: Parameters<typeof advance>[1]) {
  dialog.close()
  const { floor } = r
  advance(p, choice)
  if (r.floor > floor) cave.descend()
  if (choice === 'return' || choice === 'stash') sound('reward')
  else if (choice === 'next') sound('rumble',1.1,0.45)
  else sound('card')
  render(true)
}
function launch(floor: number) {
  if (!startRun(p, floor, seed())) return
  dialog.close()
  r = p.run
  sound('card',0.88)
  render(true)
}

function home() {
  ignorePresses()
  dialog.close()
  if (r.phase === 'won' || r.phase === 'lost') {
    r.phase = 'idle'
    save()
  }
  base.hidden = false
  updateSound()
  const resume = r.phase === 'play'
  const gate = blocked(p.meta, Infinity)
  document.body.classList.remove('boss','guardian')
  cave.show(0, false)
  showVault()
  base.innerHTML = `
    <h1><i></i>Mining Camp<i></i></h1>
    <div class="frame">
      <img class="landscape" src="./assets/camp.png" alt="A miner warming up by a fire beside the mine elevator">
      <div class="camp-stats"><span>Deepest · ${p.deepest}</span><span>${icon('heart')}${3 + (p.meta.levels.health ?? 0)}</span>
        <span>Oxygen ${capacity(p.meta)}</span><span>${icon('shield')}${p.meta.levels.armour ?? 0}</span></div>
      <button class="primary" id="start">${icon('pick')}${resume ? 'Resume floor ' + r.floor : 'Start expedition'}</button>
      <div class="depth-info">5 boards per depth · Banking pays ×3, dying ×1</div>
      <div class="camp-grid">
        <button id="base-upgrade">${icon('gem')}Upgrades</button>
        <button id="base-lift">${icon('mark')}Elevator</button>
        <button id="base-tool">${icon(tools[p.tool].icon)}${tools[p.tool].name}</button>
        <button id="base-guide">${icon('cards')}Field guide</button>
      </div>
      <button id="goal">${gate ? `<span>Gate · Floor ${gate.floor}</span>${gate.gear} ${gate.prices.length ? gems(gate.prices[0]) : `${p.meta.cores.length}/${coreFloors.length}`}` : 'All gates open · Endless descent'}</button>
    </div>
    ${standalone ? `<div class="depth-info offline-status" role="status">${offlineStatus}</div>` : ''}
    <div class="camp-links">
      ${offerInstall ? '<button id="install">Install as app</button>' : ''}
      ${sandbox ? '' : '<button id="transfer">Transfer save</button>'}
      <button id="dev-link">Developer settings</button>
    </div>`
  if (offerInstall) button('install').onclick = installGuide
  if (!sandbox) button('transfer').onclick = transferSave
  button('start').onclick = () => {
    if (!resume) return launch(1)
    base.hidden = true
    render(true)
  }
  button('base-upgrade').onclick = () => workshop()
  button('base-lift').onclick = () => camp()
  button('base-tool').onclick = vault
  button('base-guide').onclick = () => button('help').click()
  button('goal').onclick = () => workshop('Gates')
  button('dev-link').onclick = developerSettings
}

function workshop(tab: 'Upgrades' | 'Protection' | 'Gates' = 'Upgrades', scroll = 0) {
  function row(name: string, text: string, image: string, cost: number, done: boolean, action: string) {
    return `<div class="stock">
      ${icon(image)}<div><h3>${name}</h3><p>${text}</p></div>
      ${done ? '<small>Ready</small>' : cost ? `<button data-buy="${action}" aria-label="Buy ${name} for ${cost} crystals" ${cost > p.bank ? 'disabled' : ''}>${gems(cost)}</button>` : `<small>${p.meta.cores.length}/${coreFloors.length}</small>`}
    </div>`
  }
  let rows: string[]
  if (tab === 'Upgrades') rows = upgradeKeys.map(key => {
    const item = upgrades[key]
    const level = p.meta.levels[key] ?? 0
    return row(`${item.name} · ${level}/${item.max}`,item.effect,item.icon,item.price * (level + 1),level === item.max,key)
  })
  else if (tab === 'Protection') rows = hazards.map(h => {
    const level = p.meta.protection[h.from] ?? 0
    return row(`${h.gear} · ${level}/2`, `${h.from}${h.until === Infinity ? '+' : '–' + h.until} · ${h.name}. ${hazardEffect(h,level)}.`,'shield',h.cost * (level + 1),level === 2,String(h.from))
  })
  else rows = gates.map(g => {
    const level = p.meta.gear[g.floor] ?? 0
    const cost = g.prices[level]
    if ('symbol' in g) {
      const effect = level === 3 ? 'Always exact' : 'Next · ' + ['3 restores per board','6 restores per board','Always exact'][level]
      return row(`${g.gear} · ${level}/3`, `${g.symbol} ${g.name} · ${g.hint}. ${effect}. Gate ${g.floor}.`, 'scan',cost,!cost,String(g.floor))
    }
    const missing = coreFloors.filter(f => !p.meta.cores.includes(f))
    const ready = g.prices.length ? !!level : !missing.length
    const detail = g.prices.length || ready ? g.name : 'Beat guardians on ' + missing.join(', ')
    return row(g.gear, `After floor ${g.floor} · ${detail}`,g.prices.length ? 'pick' : 'gem',cost,ready,String(g.floor))
  })
  const tabs = ['Upgrades','Protection','Gates'] as const
  panel('Workshop', `
    <div class="tabs">${tabs.map(name => `<button aria-pressed="${tab === name}" id="tab-${name}">${name}</button>`).join('')}</div>
    <p>${tab === 'Gates' ? 'One charge reveals one clue. Rank 1 opens the gate. Rank 2 covers mixed boards up to their guardian. Rank 3 reveals every clue automatically.' : tab === 'Protection' ? 'First rank halves the frequency. Second rank grants immunity.' : 'Permanent improvements. Starting cards apply on your next expedition.'}</p>
    <div class="stock-list">${rows.join('')}</div>
    <button class="full" id="back">Back</button>`, `Bank ${gems(p.bank)}`)
  function back() {
    dialog.close()
    if (!base.hidden) home()
    else render()
  }
  button('back').onclick = back
  get('.close').onclick = back
  dialog.oncancel = event => { event.preventDefault(); back() }
  for (const name of tabs) button('tab-' + name).onclick = () => workshop(name)
  const list = get('.stock-list')
  list.scrollTop = scroll
  list.onclick = event => {
    const key = (event.target as Element).closest('button')?.dataset.buy
    if (!key) return
    const bought = tab === 'Upgrades' ? buyUpgrade(p, key as Upgrade)
      : tab === 'Protection' ? buyProtection(p, Number(key)) : buyGear(p, Number(key))
    if (bought) {
      sound('reward',1.14)
      save()
      workshop(tab,list.scrollTop)
    }
  }
}

function camp(scroll = 0) {
  const active = r.phase === 'play'
  const stations = [{ floor: 1, cost: 0, picks: 0 }, ...stops]
  const rows = stations.map(({floor, cost, picks}, index) => {
    picks += p.meta.levels.start ?? 0
    const gate = blocked(p.meta, floor)
    const ready = floor === 1 || (!gate && p.repaired.includes(floor))
    const beaten = p.cleared >= floor - 1
    const locked = !ready && (gate || !beaten)
    const record = p.deepest >= floor && (!stations[index + 1] || p.deepest < stations[index + 1].floor)
    const label = floor === 1 ? 'Surface' : region(floor).name
    return `<div class="station ${ready ? 'lit' : locked ? 'locked' : 'broken'}">
      <div class="rail">${ready ? '<span class="cage"></span>' : '<i></i>'}</div>
      <div class="stop">
        <h3>${floor} · ${label}</h3>
        <p>${gate && beaten ? 'Requires ' + gate.gear : locked ? `Beat the floor ${floor - 1} boss` : picks ? `Choose ${picks} starting cards` : 'Full descent · No starting cards'}</p>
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
    <p>Repair a stop once, ride free forever.</p>
    <button class="full" id="camp-gear">Gate equipment</button>
    <button class="full" id="camp-back">${!base.hidden ? 'Back to camp' : active ? 'Resume floor ' + r.floor : 'Tool'} · ${tools[active ? r.tool : p.tool].name}${active ? '' : ' · Change'}</button>`,
    'Mining camp', active || !base.hidden)
  const shaft = get('.shaft')
  shaft.scrollTop = scroll
  button('camp-gear').onclick = () => workshop('Gates')
  button('camp-back').onclick = !base.hidden ? home : active ? () => dialog.close() : vault
  shaft.onclick = event => {
    const target = (event.target as Element).closest('button')
    if (!target) return
    const y = shaft.scrollTop
    if (target.dataset.repair) {
      if (!repair(p, Number(target.dataset.repair))) return
      sound('reward',0.85)
      save()
      showVault()
      camp(y)
      get(`[data-ride="${target.dataset.repair}"]`).closest('.station')?.classList.add('repaired')
      return
    }
    const floor = Number(target.dataset.ride)
    if (!active) return launch(floor)
    panel('Leave this run?', `<p>Your ${r.floor > r.start ? 'progress and ' : ''}cards are lost, as if you had died here. Your haul pays ${gems(payout(p,'lost'))} (×1) instead of ${gems(payout(p,'won'))} at a checkpoint. Repairs stay unlocked.</p>
      <button class="primary" id="keep">Back to elevator</button>
      <button class="full" id="confirm">Take ${gems(payout(p,'lost'))} &amp; start at floor ${floor}</button>`)
    button('keep').onclick = () => camp(y)
    button('confirm').onclick = () => launch(floor)
  }
}

function vault() {
  const ended = ['won','lost','idle'].includes(r.phase)
  panel('Starting tools', `
    <p>Bank ${gems(p.bank)} · Best win ${gems(p.best)}</p>
    <p>${ended ? 'Equip one tool for the next expedition.' : `This run holds ${r.haul} crystals. They pay ×3 at a checkpoint or ×1 if you die. Choose a tool for your next run.`}</p>
    ${(Object.keys(tools) as Tool[]).map(id => {
      const t = tools[id]
      const own = p.unlocked.includes(id)
      return `<button class="tool" data-tool="${id}" ${!own && t.cost > p.bank ? 'disabled' : ''}>
        ${icon(t.icon)}<span><h3>${t.name}</h3><p>${t.text}</p></span>
        ${!own ? gems(t.cost) : p.tool === id ? 'Equipped' : 'Equip'}</button>`
    }).join('')}
    <button class="primary" id="done">${!base.hidden ? 'Back to camp' : ended ? 'Mining camp' : 'Back to run'}</button>`, 'Crystal vault', !ended && !!base.hidden)
  for (const id of Object.keys(tools) as Tool[]) {
    get(`[data-tool="${id}"]`).onclick = () => {
      if (!p.unlocked.includes(id)) {
        if (p.bank < tools[id].cost) return
        p.bank -= tools[id].cost
        p.unlocked.push(id)
      }
      p.tool = id
      sound('card')
      save()
      showVault()
      vault()
    }
  }
  button('done').onclick = ended || !base.hidden ? home : () => dialog.close()
}

button('vault').onclick = vault
button('help').onclick = () => {
  const floors = Array.from({ length: stops.at(-1)!.floor }, (_, i) => i + 1)
  const pairs = floors.find(floor => layout(floor).pairs)!
  const shaped = floors.find(floor => layout(floor).shapes)!
  const partial = floors.find(floor => instrumentsAt(floor).length)!
  const guardian = floors.find(floor => attack(p, floor))!
  panel('How to play', `
  <div class="guide">
    <h3>Dig every safe tile</h3><p>A number counts the mines in the eight tiles around it. The opening is safe, and every board can be solved without guessing if you can read its clues.</p>
    <h3>Flag and chord</h3><p>Right-click to flag a mine. On a phone, hold a tile, and pinch to zoom the board. When the flags around a number match it, click the number to dig the rest. That is a chord. Spent mines count as flags. A wrong flag can cost hearts.</p>
    <h3>Combine two clues</h3><p>From depth ${depthOf(pairs)}, one number is not always enough. Compare two neighbours.</p>
    <div class="sample" role="img" aria-label="Three covered tiles A, B and C above the numbers 1, 2 and 1">
      <span class="rock">A</span><span class="rock">B</span><span class="rock">C</span>
      <span class="n1">1</span><span class="n2">2</span><span class="n1">1</span>
    </div>
    <p>The left 1 touches A and B, so they hold one mine. The 2 touches A, B and C, so its second mine must be C. The right 1 touches B and C. C is its mine, so B is safe and A is the other mine.</p>
    <h3>Watch your oxygen</h3><p>Each dig or chord uses one oxygen. Flags and scans are free. When you run out, a heart buys five more. Every board starts with a full tank.</p>
    <h3>Bank or risk it</h3><p>Each depth has five boards and ends with a boss. After the boss, bank your haul at ×3 and end the run, or go deeper. If you die or start over, you keep the haul at only ×1.</p>
    <h3>Mines hurt</h3><p>A blast costs 1 heart at first and more the deeper you go, plus 1 on boss floors. The first one you survive on a floor pays a small bounty. Clearing deeper floors pays far more.</p>
    <h3>Face the guardians</h3><p>From floor ${guardian}, bosses strike when their countdown runs out. Each dig or chord lowers it by 1. A chord that opens ${bigChord} or more tiles pushes it back by ${strikeDelay}. They hit harder and faster the deeper you go. The last dig counts too. Armour softens strikes but never stops them.</p>
    <h3>Read long numbers</h3><p>From floor ${shaped}, some numbers see eight tiles in a longer shape. Hold any number to light up what it sees.</p>
    <div class="legend"><span class="sample"><span class="n2 plus">2</span></span><p>Marked at the sides, it ${sees.plus}.</p></div>
    <div class="legend"><span class="sample"><span class="n1 cross">1</span></span><p>Marked at the corners, it ${sees.cross}.</p></div>
    <h3>Read partial clues</h3><p>From floor ${partial}, some numbers are damaged.</p>
    <p>${instruments.map(t => `${t.symbol} ${t.name} · ${t.hint}`).join('<br>')}</p>
    <p>Tap one to restore it with the right instrument. Charges refill on every board. Buy instruments under Upgrades.</p>
    <h3>Build your run</h3><p>Pick powers as you descend. Some stack up to three times. Scan opens a random safe tile.</p>
    <h3>Upgrade between runs</h3><p>Spend banked crystals on permanent upgrades, protection from hazards, and the gear that opens gates. Beat a boss to repair the elevator stop below it, then start there for free.</p>
    <p>Music includes “Lanterns Below II” made with Suno. Sound effects and ambience by <a href="https://elevenlabs.io/" target="_blank" rel="noopener">ElevenLabs</a>.</p>
    <p>Arrow keys move · Enter digs or flags · D dig mode · F flag mode · S scan</p>
  </div>`)
}
button('build').onclick = () => panel('Your build', `
  <article>${icon(tools[r.tool].icon)}<div><small>Starting tool</small><h3>${tools[r.tool].name}</h3><p>${tools[r.tool].text}</p></div></article>
  ${[...new Set(r.owned)].map(c => cardView(c,false)).join('') || '<p>Clear floor 1 to choose your first power.</p>'}
  <p>${r.revives} revives · ${r.rerolls} rerolls</p>
  <p>${r.chords} successful chords · ${r.paid ? 'Bounty collected' : 'Blast bounty ' + gems(bounty(r))}</p>
  ${r.owned.includes('insurance') ? `<p>Safety Net ${r.insured ? 'ready' : 'spent'}</p>` : ''}
  ${r.owned.includes('patch') ? `<p>Second Wind · ${r.survived % 3} / 3 blasts</p>` : ''}`)
button('menu').onclick = () => {
  panel('Expedition', `
    <p>Floor ${r.floor} · Haul ${gems(r.haul)} · Revives ${r.revives}</p>
    <p>${storage ? 'Progress saves automatically in this browser.' : 'Storage unavailable. Progress is temporary.'}</p>
    <button class="primary" id="resume">Resume</button>
    <button class="full" id="upgrade">Permanent upgrades</button>
    <button class="full" id="gear">Starting tools</button>
    <button class="full" id="camp">Mining camp</button>
    <button id="dev-link">Developer settings</button>`)
  button('dev-link').onclick = developerSettings
  button('resume').onclick = () => dialog.close()
  button('upgrade').onclick = () => workshop()
  button('gear').onclick = vault
  button('camp').onclick = home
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
    <p>Changes stay in this tab. Auto grants prior gates, cores and rank 1 instruments. Set ranks below to override.</p>
    <form id="settings">
      <div class="parameters">
        <label>Floor<input name="floor" type="number" min="1" max="999999" required value="${r.floor}"></label>
        <label>Board seed<input name="seed" type="number" min="0" max="4294967295" required value="${sandbox?.seed ?? seed()}"></label>
        <label>Starting tool<select name="tool">${(Object.keys(tools) as Tool[]).map(id =>
          `<option value="${id}" ${id === r.tool ? 'selected' : ''}>${tools[id].name}</option>`).join('')}</select></label>
        <label>Health<select name="health"><option value="0">Full</option>
          ${Array.from({ length: 3 + upgrades.health.max + maxRank('life') }, (_,i) => i+1).map(n => `<option value="${n}">${n} / max</option>`).join('')}</select></label>
        <label>Crystals<input name="bank" type="number" min="0" max="99999" required value="${p.bank}"></label>
      </div>
      <div class="options">
        <label><input name="mines" type="checkbox" ${sandbox?.showMines ? 'checked' : ''}>Show mines</label>
        <label><input name="stops" type="checkbox" ${p.repaired.length === stops.length ? 'checked' : ''}>Repair all stops</label>
        <button id="boss" type="button">Next boss</button>
        <button id="reroll" type="button">New seed</button>
      </div>
      <details class="meta-test"><summary>Permanent upgrades &amp; hazards</summary>
        <div class="parameters">
          ${upgradeKeys.map(key => `<label>${upgrades[key].name}<input type="number" required name="level-${key}" min="0" max="${upgrades[key].max}" value="${p.meta.levels[key] ?? 0}"></label>`).join('')}
          ${instruments.map(t => `<label>${t.gear}<select name="tool-${t.floor}"><option value="">Auto</option>${[0,1,2,3].map(n => `<option>${n}</option>`).join('')}</select></label>`).join('')}
          <label>Oxygen<input type="number" min="0" max="200" name="air" placeholder="Full"></label>
          <label>Protection<select name="protection"><option value="">Current</option><option value="0">None</option><option value="1">Partial</option><option value="2">Immune</option></select></label>
        </div>
        <div class="options">
          <label><input type="checkbox" name="gates">Open all gates</label>
          <button type="button" id="max-meta">Max upgrades</button>
          <button type="button" id="reset-meta">Reset upgrades</button>
        </div>
      </details>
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
  if (base.hidden && r.phase !== 'play') {
    get('.close').onclick = result
    dialog.oncancel = event => { event.preventDefault(); result() }
  }
  const form = document.querySelector<HTMLFormElement>('#settings')!
  const floor = form.querySelector<HTMLInputElement>('[name=floor]')!
  button('boss').onclick = () => { floor.valueAsNumber = (Math.floor((floor.valueAsNumber || 1) / 5) + 1) * 5 }
  button('reroll').onclick = () => { form.querySelector<HTMLInputElement>('[name=seed]')!.valueAsNumber = seed() }
  const selectors = form.querySelectorAll<HTMLSelectElement>('.ranks select')
  const life = form.querySelector<HTMLSelectElement>('[name=life]')!
  const health = form.querySelector<HTMLSelectElement>('[name=health]')!
  const vitality = form.querySelector<HTMLInputElement>('[name=level-health]')!
  const protection = form.querySelector<HTMLSelectElement>('[name=protection]')!
  const openGates = form.querySelector<HTMLInputElement>('[name=gates]')!
  vitality.oninput = updateHealth
  for (const id of ['max-meta','reset-meta']) {
    button(id).onclick = () => {
      const max = id === 'max-meta'
      for (const input of form.querySelectorAll<HTMLInputElement>('[name^=level-]')) input.value = max ? input.max : '0'
      for (const select of form.querySelectorAll<HTMLSelectElement>('[name^=tool-]')) select.value = max ? '3' : '0'
      protection.value = max ? '2' : '0'
      openGates.checked = max
      updateHealth()
    }
  }
  function updateHealth() {
    const max = 3 + Number(life.value) + Number(vitality.value)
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
    const meta = progression(openGates.checked ? Infinity : floor.valueAsNumber)
    for (const t of instruments) {
      const rank = data.get('tool-' + t.floor)
      if (rank !== '') meta.gear[t.floor] = Number(rank)
      else if (!openGates.checked && meta.gear[t.floor]) meta.gear[t.floor] = 1
    }
    for (const key of upgradeKeys) meta.levels[key] = Number(data.get('level-' + key))
    for (const h of hazards) meta.protection[h.from] = protection.value === '' ? p.meta.protection[h.from] : Number(protection.value)
    const settings = {
      meta, air: data.get('air') === '' ? undefined : Number(data.get('air')),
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
if (!sandbox && r.phase === 'play') home()
