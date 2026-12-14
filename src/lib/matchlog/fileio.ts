// File I/O for canonical match records (#38 follow-up, Sergey 2026-12-04):
// "Сохранение и загрузка состояния — работа с файлами": a record is saved as a
// `.json` file in the developed `puzzlestow-match` format through the system
// Save As dialog (name and folder chosen by the player), and loaded back from
// any file on disk. No localStorage, no hidden state.
import { parse, serialize } from './core.ts'
import type { MatchRecord } from './types.ts'

export type SaveStatus = 'saved' | 'cancelled'
export type LoadStatus = 'loaded' | 'cancelled'

export interface SaveOutcome {
  status: SaveStatus
  fileName?: string
}

export interface LoadOutcome {
  status: LoadStatus
  record?: MatchRecord
  fileName?: string
}

export interface LoadJsonOutcome {
  status: LoadStatus
  value?: unknown
  fileName?: string
}

export interface LoadTextOutcome {
  status: LoadStatus
  text?: string
  fileName?: string
}

/** `puzzlestow-match-20261204-1257-1a2b3c4d.json` — deterministic, sortable. */
export function suggestedFileName(record: MatchRecord): string {
  const stamp = record.createdAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 13)
  const id = record.id.replace(/[^a-z0-9]/gi, '').slice(0, 8)
  return `puzzlestow-match-${stamp}-${id}.json`
}

interface WritableLike {
  write(data: string): Promise<void>
  close(): Promise<void>
}

interface SaveHandleLike {
  name?: string
  createWritable(): Promise<WritableLike>
}

interface OpenHandleLike {
  name?: string
  getFile(): Promise<File>
}

interface PickerTypes {
  description?: string
  accept: Record<string, string[]>
}

type SavePicker = (options?: { suggestedName?: string; types?: PickerTypes[] }) => Promise<SaveHandleLike>
type OpenPicker = (options?: { multiple?: boolean; types?: PickerTypes[] }) => Promise<OpenHandleLike[]>

const JSON_TYPES: PickerTypes[] = [
  { description: 'PuzzleStow match record', accept: { 'application/json': ['.json'] } },
]

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: string }).name === 'AbortError'
}

function savePicker(): SavePicker | undefined {
  return (globalThis as { showSaveFilePicker?: SavePicker }).showSaveFilePicker
}

function openPicker(): OpenPicker | undefined {
  return (globalThis as { showOpenFilePicker?: OpenPicker }).showOpenFilePicker
}

/** Save As: the player names the file and picks the folder. */
export async function saveRecordToFile(record: MatchRecord): Promise<SaveOutcome> {
  const text = serialize(record)
  const fileName = suggestedFileName(record)
  const picker = savePicker()
  if (picker) {
    try {
      const handle = await picker({ suggestedName: fileName, types: JSON_TYPES })
      const writable = await handle.createWritable()
      await writable.write(text)
      await writable.close()
      return { status: 'saved', fileName: handle.name ?? fileName }
    } catch (error) {
      if (isAbort(error)) return { status: 'cancelled' }
      throw error
    }
  }
  // Browsers without the File System Access API fall back to a regular download;
  // the file still lands on disk with the canonical name and content.
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return { status: 'saved', fileName }
}

function pickFileWithInput(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.style.display = 'none'
    let settled = false
    const finish = (file: File | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
    document.body.appendChild(input)
    input.click()
  })
}

async function pickTextFile(): Promise<{ text: string; fileName?: string } | null> {
  const picker = openPicker()
  if (picker) {
    try {
      const [handle] = await picker({ multiple: false, types: JSON_TYPES })
      if (!handle) return null
      const file = await handle.getFile()
      return { text: await file.text(), fileName: handle.name ?? file.name }
    } catch (error) {
      if (isAbort(error)) return null
      throw error
    }
  }
  const file = await pickFileWithInput()
  if (!file) return null
  return { text: await file.text(), fileName: file.name }
}

/** Read the raw text of a chosen file; review parsers validate the payload themselves. */
export async function loadTextFromFile(): Promise<LoadTextOutcome> {
  const picked = await pickTextFile()
  if (!picked) return { status: 'cancelled' }
  return { status: 'loaded', text: picked.text, fileName: picked.fileName }
}

/** Open a previously saved record from disk and validate it against format v1. */
export async function loadRecordFromFile(): Promise<LoadOutcome> {
  const picked = await pickTextFile()
  if (!picked) return { status: 'cancelled' }
  return { status: 'loaded', record: parse(picked.text), fileName: picked.fileName }
}

/** Save any already-canonical JSON envelope (e.g. a Dev/Test self+opponent bundle). */
export async function saveJsonToFile(value: unknown, suggestedName: string): Promise<SaveOutcome> {
  const text = JSON.stringify(value, null, 2)
  const picker = savePicker()
  if (picker) {
    try {
      const handle = await picker({ suggestedName, types: JSON_TYPES })
      const writable = await handle.createWritable()
      await writable.write(text)
      await writable.close()
      return { status: 'saved', fileName: handle.name ?? suggestedName }
    } catch (error) {
      if (isAbort(error)) return { status: 'cancelled' }
      throw error
    }
  }
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = suggestedName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return { status: 'saved', fileName: suggestedName }
}

/** Load a JSON envelope; callers validate the shape (parse() is for single records). */
export async function loadJsonFromFile(): Promise<LoadJsonOutcome> {
  const picked = await pickTextFile()
  if (!picked) return { status: 'cancelled' }
  return { status: 'loaded', value: JSON.parse(picked.text), fileName: picked.fileName }
}
