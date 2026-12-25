import type { Food } from '../shared/types'
import { send } from './core'

export type AiFoodItem = {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

export type AiUsageInfo = {
  used: number
  remaining: number
  limit: number
}

export type AiFoodLookupResponse = {
  food: Food
  matches: Food[]
  cached: boolean
  usage?: AiUsageInfo
}

export type AiFoodItemsResponse = {
  items: AiFoodItem[]
  usage?: AiUsageInfo
}

export type AiWorkoutVoiceResponse = {
  exerciseQuery: string
  sets: Array<{
    weightKg: number
    reps: number
    setType: 'warmup' | 'working' | 'drop' | 'failure'
  }>
  usage?: AiUsageInfo
}

export type AiMachinePhotoResponse = {
  machineName: string
  targetMuscles: string[]
  keywords: string[]
  usage?: AiUsageInfo
}

/**
 * Resize any phone camera photo to max 800px on its longest side at 0.75 JPEG
 * quality so uploads stay under ~150 KB and analyze in ~1-1.5s on 4G/5G.
 */
export function compressImageToJpeg(
  file: File,
  maxDim = 800,
  quality = 0.75,
): Promise<{ imageBase64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the selected photo.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Could not decode the selected photo.'))
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas compression unavailable on this device.'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1]! : dataUrl
        resolve({ imageBase64: base64, mimeType: 'image/jpeg' })
      }
      img.src = String(reader.result ?? '')
    }
    reader.readAsDataURL(file)
  })
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read audio clip.'))
    reader.onload = () => {
      const str = String(reader.result ?? '')
      resolve(str.includes(',') ? str.split(',')[1]! : str)
    }
    reader.readAsDataURL(blob)
  })
}

export const EXERCISE_ID_RE = /^[A-Za-z0-9_-]{1,120}$/

export type SpeechHandle = { stop: () => void }

type SpeechRec = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
}

/** Shared Web Speech API wrapper (en-IN / Hinglish default) with graceful fallback. */
export function startSpeechRecognition(opts: {
  lang?: string
  onResult: (transcript: string) => void
  onError: (message: string) => void
  onEnd: () => void
}): SpeechHandle | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRec
    webkitSpeechRecognition?: new () => SpeechRec
  }
  const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition
  if (!Rec) return null
  const rec = new Rec()
  rec.lang = opts.lang ?? 'en-IN'
  rec.interimResults = false
  rec.maxAlternatives = 1
  rec.onresult = (event) => {
    const said = event.results?.[0]?.[0]?.transcript?.trim() ?? ''
    if (said) opts.onResult(said)
  }
  rec.onerror = () => opts.onError('Could not hear that. Try again or type it below.')
  rec.onend = opts.onEnd
  try {
    rec.start()
    return { stop: () => rec.stop() }
  } catch {
    opts.onEnd()
    return null
  }
}

export function aiLookupFood(query: string): Promise<AiFoodLookupResponse> {
  return send<AiFoodLookupResponse>('/api/ai/food-lookup', 'POST', { query })
}

export async function aiAnalyzeFoodPhotoFile(file: File): Promise<AiFoodItemsResponse> {
  const { imageBase64, mimeType } = await compressImageToJpeg(file, 800, 0.75)
  return send<AiFoodItemsResponse>('/api/ai/food-photo', 'POST', { imageBase64, mimeType })
}

export function aiParseFoodVoice(input: {
  transcript?: string
  audioBase64?: string
  mimeType?: string
}): Promise<AiFoodItemsResponse> {
  return send<AiFoodItemsResponse>('/api/ai/food-voice', 'POST', input)
}

export function aiParseWorkoutVoice(input: {
  transcript?: string
  audioBase64?: string
  mimeType?: string
}): Promise<AiWorkoutVoiceResponse> {
  return send<AiWorkoutVoiceResponse>('/api/ai/workout-voice', 'POST', input)
}

export async function aiIdentifyMachineFile(file: File): Promise<AiMachinePhotoResponse> {
  const { imageBase64, mimeType } = await compressImageToJpeg(file, 800, 0.75)
  return send<AiMachinePhotoResponse>('/api/ai/machine-photo', 'POST', { imageBase64, mimeType })
}
