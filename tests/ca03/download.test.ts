import { resolveObjectURL, type Blob } from 'node:buffer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadText } from '../../src/utils/ca03/download'

type DownloadLink = { href: string; download: string }

// Observe what the browser could read at click time, using real Blob URLs.
function onDownload(accept: (link: DownloadLink) => void): void {
  vi.stubGlobal('document', {
    createElement(tag: string) {
      expect(tag).toBe('a')
      return {
        href: '',
        download: '',
        click() { accept(this) },
      }
    },
  })
}

function readableFile(url: string) {
  const file = resolveObjectURL(url)
  if (!file) throw new Error('The file was unavailable at click time')
  return file
}

function captureExport(text: string, filename: string, type: string) {
  const clicks = vi.fn((link: DownloadLink) => ({ ...link, file: readableFile(link.href) }))
  onDownload(clicks)
  downloadText(text, filename, type)
  expect(clicks).toHaveBeenCalledTimes(1)
  return clicks.mock.results[0].value
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('downloadText', () => {
  it('lets a blob request started by the click finish after downloadText returns', async () => {
    const csv = 'a;b\n'
    const startRequest = vi.fn((link: DownloadLink) => fetch(link.href))
    onDownload(startRequest)

    downloadText(csv, 'report.csv', 'text/csv')

    expect(startRequest).toHaveBeenCalledTimes(1)
    const response = await startRequest.mock.results[0].value
    expect(response.ok).toBe(true)
    expect(await response.text()).toBe(csv)
  })

  it('downloads a named zero-byte file for an empty export', () => {
    const { file, href, download } = captureExport('', 'empty.txt', 'text/plain')
    expect(download).toBe('empty.txt')
    expect(file.size).toBe(0)
    expect(file.type).toBe('text/plain')
    expect(resolveObjectURL(href)).toBeUndefined()
  })

  it('preserves UTF-8 bytes, line endings in an exported CSV', async () => {
    const csv = '\uFEFFшаг,значение\r\n'
      + '1,до\r\n'
      + '2,после\r\n'
      + '3,🌱\n'
    const filename = 'замеры 2026–2027.csv'
    const { file, download } = captureExport(csv, filename, 'text/csv;charset=utf-8')
    expect(download).toBe(filename)
    expect(file.type).toBe('text/csv;charset=utf-8')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new TextEncoder().encode(csv))
  })

  it('keeps the text downloadable even with an invalid MIME type', async () => {
    const { file } = captureExport('110', 'W110.rule', 'text/plain\nbroken')
    expect(await file.text()).toBe('110')
    expect(file.type).toBe('')
  })

  it('keeps two overlapping downloads of the same filename independent', async () => {
    const files: Blob[] = []
    const urls: string[] = []
    onDownload(({ href, download }) => {
      expect(download).toBe('field.csv')
      urls.push(href)
      if (urls.length === 1) downloadText('second', 'field.csv', 'text/csv')
      // The inner click finishes first. Its cleanup must leave the outer file readable.
      files.push(readableFile(href))
    })

    downloadText('first', 'field.csv', 'text/csv')
    expect(await Promise.all(files.map(file => file.text()))).toEqual(['second', 'first'])
    for (const url of urls) expect(resolveObjectURL(url)).toBeUndefined()
  })

  it('releases the file URL if starting the download fails', () => {
    const failure = new Error('Download blocked')
    let url = ''
    onDownload(({ href }) => {
      url = href
      throw failure
    })

    try {
      expect(() => downloadText('110', 'W110.rule', 'text/plain')).toThrow(failure)
      expect(resolveObjectURL(url)).toBeUndefined()
    } finally {
      URL.revokeObjectURL(url)
    }
  })
})
