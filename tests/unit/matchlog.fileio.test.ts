// File I/O for canonical records (Sandbox Save As / Open): the record leaves the
// browser as a `.json` file in the `puzzlestow-match` format and comes back verified.
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMatch, loadRecordFromFile, saveRecordToFile, suggestedFileName } from '../../src/lib/matchlog'

const record = createMatch({ mode: 'sandbox' })

function clearPickers() {
  delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker
  delete (globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker
}

afterEach(() => { clearPickers(); vi.restoreAllMocks() })

describe('matchlog file I/O', () => {
  it('suggests a deterministic, sortable file name', () => {
    const name = suggestedFileName(record)
    expect(name).toMatch(/^puzzlestow-match-\d{8}-\d{4}-[a-z0-9]+\.json$/)
    expect(name.startsWith('puzzlestow-match-')).toBe(true)
    expect(suggestedFileName(record)).toBe(name)
  })

  it('writes the canonical record through Save As and reports the chosen name', async () => {
    let written = ''
    const picker = vi.fn(async () => ({
      name: 'match-42.json',
      createWritable: async () => ({
        write: async (data: string) => { written = data },
        close: async () => undefined,
      }),
    }))
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = picker

    const result = await saveRecordToFile(record)
    expect(result).toEqual({ status: 'saved', fileName: 'match-42.json' })
    expect(written).toContain('"format": "puzzlestow-match"')
    expect(JSON.parse(written).checksum).toBe(record.checksum)
    const options = (picker.mock.calls[0] as unknown as [{ suggestedName: string }])[0]
    expect(options.suggestedName).toBe(suggestedFileName(record))
  })

  it('treats a dismissed Save As dialog as cancelled, not as an error', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi.fn(async () => { throw abort })
    await expect(saveRecordToFile(record)).resolves.toEqual({ status: 'cancelled' })
  })

  it('falls back to a download when the browser has no file picker', async () => {
    const createObjectURL = vi.fn(() => 'blob:match')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const result = await saveRecordToFile(record)
    expect(result.status).toBe('saved')
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toBe(suggestedFileName(record))
    vi.unstubAllGlobals()
  })

  it('loads a record from the picked file and verifies it', async () => {
    const text = JSON.stringify(record, null, 2)
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [{
      name: 'saved.json',
      getFile: async () => ({ name: 'saved.json', text: async () => text }) as unknown as File,
    }])

    const result = await loadRecordFromFile()
    expect(result.status).toBe('loaded')
    expect(result.fileName).toBe('saved.json')
    expect(result.record?.checksum).toBe(record.checksum)
  })

  it('rejects a file that is not a canonical record', async () => {
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [{
      name: 'notes.json',
      getFile: async () => ({ name: 'notes.json', text: async () => '{"hello":"world"}' }) as unknown as File,
    }])
    await expect(loadRecordFromFile()).rejects.toThrow(/invalid record/)
  })
})
