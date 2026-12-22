import type { Profile } from './game.ts'

const tracks = {
  arcade: { title: 'Minebound Arcade', level: 1 },
  lantern2: { title: 'Lanterns Below II', level: 0.48 },
  cave: { title: 'Echoing Cavern', level: 4 },
}
type Track = keyof typeof tracks
export type Effect = 'dig' | 'flag' | 'blast' | 'rumble' | 'card' | 'scan' | 'reward'

export function createAudio(onTrackChange: () => void) {
  // Use media volume on iOS, even when the ringer is silent.
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
  if (audioSession) audioSession.type = 'playback'

  const ctx = new AudioContext()
  const background = ctx.createGain()
  const effects = ctx.createGain()
  background.connect(ctx.destination)
  effects.connect(ctx.destination)
  const load = (name: Track | Effect) => fetch(`./assets/audio/${name}.mp3`)
    .then(response => response.arrayBuffer())
    .then(data => ctx.decodeAudioData(data))
    .catch(() => undefined)
  const clips = new Map<Effect, ReturnType<typeof load>>()
  let playing: { source: AudioBufferSourceNode, gain: GainNode } | undefined
  let track: Track = 'arcade'
  let mode: Profile['audio']['mode'] | undefined
  let pending: ReturnType<typeof load> | undefined
  let audible = false
  let failed = false

  function fadeOut() {
    if (!playing) return
    const now = ctx.currentTime
    const level = playing.gain.gain
    const volume = level.value
    level.cancelScheduledValues(now)
    level.setValueAtTime(volume, now)
    level.linearRampToValueAtTime(0, now + 0.25)
    playing.source.stop(now + 0.25)
    playing = undefined
  }

  async function play() {
    fadeOut()
    failed = false
    pending = undefined
    onTrackChange()
    if (!audible) return
    const request = load(track)
    pending = request
    const buffer = await request
    if (pending !== request) return
    pending = undefined
    if (!buffer) {
      failed = true
      onTrackChange()
      return
    }
    const now = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const gain = ctx.createGain()
    source.connect(gain).connect(background)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(tracks[track].level, now + 0.25)
    playing = { source, gain }
    source.start()
  }

  function mix(settings: Profile['audio']) {
    const now = ctx.currentTime
    background.gain.setTargetAtTime(document.hidden ? 0 : settings.background / 100, now, .02)
    effects.gain.setTargetAtTime(document.hidden ? 0 : settings.effects / 100, now, .02)
    audible = !!settings.background && !document.hidden
    if (mode === settings.mode) {
      if (audible && !playing && !pending && !failed) void play()
      return
    }
    mode = settings.mode
    track = mode === 'ambience' ? 'cave' : mode
    void play()
  }

  async function sound(clip: Effect, rate = 1, volume = 1) {
    if (!clips.has(clip)) clips.set(clip, load(clip))
    const buffer = await clips.get(clip)
    if (!buffer || document.hidden) return
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const level = ctx.createGain()
    level.gain.value = volume
    source.connect(level).connect(effects)
    source.start()
  }
  return {
    ctx, mix, sound,
    get title() { return failed ? 'Track unavailable' : tracks[track].title },
  }
}
