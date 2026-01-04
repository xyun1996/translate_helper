import { useState } from 'react'
import './App.css'

function App() {
  const [srtFiles, setSrtFiles] = useState([])
  const [folderName, setFolderName] = useState('')
  const [error, setError] = useState('')
  const [previewName, setPreviewName] = useState('')
  const [previewPath, setPreviewPath] = useState('')
  const [previewContent, setPreviewContent] = useState('')
  const [previewTransName, setPreviewTransName] = useState('')
  const [previewTransContent, setPreviewTransContent] = useState('')
  const [previewTransHandle, setPreviewTransHandle] = useState(null)
  const [previewTranslated, setPreviewTranslated] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [segmentSize, setSegmentSize] = useState(100)
  const [segmentTranslations, setSegmentTranslations] = useState({})
  const [rootDirHandle, setRootDirHandle] = useState(null)
  const [transDirHandle, setTransDirHandle] = useState(null)

  const getPrefixNumber = (name) => {
    const match = name.match(/^(\d+)./)
    return match ? Number(match[1]) : Number.POSITIVE_INFINITY
  }

  const countSrtEntries = (text) => {
    const lines = text.split(/\r?\n/)
    let count = 0
    let lastNumber = null

    for (const line of lines) {
      const match = line.match(/^\s*(\d+)\b/)
      if (!match) {
        continue
      }

      const current = Number(match[1])
      if (lastNumber === null) {
        count += 1
        lastNumber = current
      } else if (current === lastNumber + 1) {
        count += 1
        lastNumber = current
      }
    }

    return count
  }

  const countTransEntries = (text) => {
    const lines = text.split(/\r?\n/)
    let count = 0
    let lastNumber = null

    for (const line of lines) {
      const match = line.match(/^\s*(\d+)\b/)
      if (!match) {
        continue
      }

      const current = Number(match[1])
      if (lastNumber === null) {
        count += 1
        lastNumber = current
      } else if (current === lastNumber + 1) {
        count += 1
        lastNumber = current
      }
    }

    return count
  }

  const listSrtFiles = async (dirHandle, basePath = '') => {
    const results = []

    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'file') {
        if (name.toLowerCase().endsWith('.srt')) {
          results.push({ name, path: `${basePath}${name}`, handle })
        }
      }
    }

    return results
  }

  const listTransFiles = async (dirHandle) => {
    const results = []

    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'file') {
        results.push({ name, handle })
      }
    }

    return results
  }

  const markTranslated = async (files, transDirHandle) => {
    if (!transDirHandle) {
      return Promise.all(
        files.map(async (file) => {
          try {
            const srtText = await file.handle.getFile().then((blob) => blob.text())
            const srtCount = countSrtEntries(srtText)
            return {
              ...file,
              srtCount,
              translated: false,
              transHandle: null,
              transName: ''
            }
          } catch {
            return {
              ...file,
              translated: false,
              transHandle: null,
              transName: ''
            }
          }
        })
      )
    }

    const transFiles = await listTransFiles(transDirHandle)
    const transMap = new Map()
    transFiles.forEach((file) => {
      const number = getPrefixNumber(file.name)
      if (Number.isFinite(number)) {
        transMap.set(number, { handle: file.handle, name: file.name })
      }
    })
    return Promise.all(
      files.map(async (file) => {
        const number = getPrefixNumber(file.name)
        const transEntry = transMap.get(number)
        if (!Number.isFinite(number) || !transEntry) {
          try {
            const srtText = await file.handle.getFile().then((blob) => blob.text())
            const srtCount = countSrtEntries(srtText)
            return {
              ...file,
              srtCount,
              translated: false,
              transHandle: null,
              transName: ''
            }
          } catch {
            return { ...file, translated: false, transHandle: null, transName: '' }
          }
        }

        try {
          const [srtText, transText] = await Promise.all([
            file.handle.getFile().then((blob) => blob.text()),
            transEntry.handle.getFile().then((blob) => blob.text())
          ])
          const srtCount = countSrtEntries(srtText)
          const transCount = countTransEntries(transText)
          return {
            ...file,
            srtCount,
            transCount,
            translated: srtCount > 0 && srtCount === transCount,
            transHandle: transEntry.handle,
            transName: transEntry.name
          }
        } catch {
          return {
            ...file,
            translated: false,
            transHandle: transEntry.handle,
            transName: transEntry.name
          }
        }
      })
    )
  }

  const handlePickFolder = async () => {
    setError('')

    if (!window.showDirectoryPicker) {
      setError('当前浏览器不支持目录选择，请使用 Chrome 或 Edge。')
      return
    }

    try {
      const dirHandle = await window.showDirectoryPicker()
      setRootDirHandle(dirHandle)
      setFolderName(dirHandle.name || '')
      const files = await listSrtFiles(dirHandle)
      const sorted = files.sort((a, b) => {
        const aNum = getPrefixNumber(a.name)
        const bNum = getPrefixNumber(b.name)
        if (aNum !== bNum) return aNum - bNum
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      })
      let transDirHandle = null
      try {
        transDirHandle = await dirHandle.getDirectoryHandle('trans', {
          create: false
        })
      } catch {
        transDirHandle = null
      }
      setTransDirHandle(transDirHandle)
      const updated = await markTranslated(sorted, transDirHandle)
      setSrtFiles(updated)
      setPreviewName('')
      setPreviewContent('')
      setPreviewTransName('')
      setPreviewTransContent('')
      setPreviewTransHandle(null)
      setSegmentTranslations({})
    } catch (err) {
      if (err?.name === 'AbortError') {
        return
      }
      setError('无法读取文件夹，请重试。')
    }
  }

  const handlePreview = async (file) => {
    setError('')
    setPreviewLoading(true)
    setPreviewName(file.name)
    setPreviewPath(file.path)
    try {
      const srtPromise = file.handle.getFile().then((blob) => blob.text())
      const transPromise = file.transHandle
        ? file.transHandle.getFile().then((blob) => blob.text())
        : Promise.resolve('')
      const [srtText, transText] = await Promise.all([
        srtPromise,
        transPromise
      ])
      const srtCount = countSrtEntries(srtText)
      const transCount = countTransEntries(transText)
      setPreviewContent(srtText)
      setPreviewTransContent(transText)
      setPreviewTransName(file.transName || '')
      setPreviewTransHandle(file.transHandle || null)
      const isTranslated = srtCount > 0 && srtCount === transCount
      setPreviewTranslated(isTranslated)
      if (transText && transCount < srtCount) {
        const srtSegments = getEntrySegments(srtText, segmentSize)
        const transSegments = getTransSegments(transText, segmentSize)
        const nextTranslations = {}
        srtSegments.forEach((segment, index) => {
          const transSegment = transSegments[index] || ''
          if (transSegment.trim()) {
            nextTranslations[segment.startNumber] = transSegment
          }
        })
        setSegmentTranslations(nextTranslations)
      } else {
        setSegmentTranslations({})
      }
    } catch (err) {
      setError('无法读取文件内容，请重试。')
      setPreviewContent('')
      setPreviewTransContent('')
      setPreviewTransName('')
      setPreviewTransHandle(null)
      setPreviewTranslated(false)
      setPreviewPath('')
      setSegmentTranslations({})
    } finally {
      setPreviewLoading(false)
    }
  }

  const getSegmentPlan = (totalEntries, maxPerSegment = 150) => {
    const safeTotal = Math.max(0, totalEntries)
    const safeMax = Math.max(1, maxPerSegment)
    const segments = Math.max(1, Math.ceil(safeTotal / safeMax))
    const base = Math.floor(safeTotal / segments)
    const remainder = safeTotal % segments
    const plan = []
    for (let i = 0; i < segments; i += 1) {
      plan.push(base + (i < remainder ? 1 : 0))
    }
    return plan
  }

  const getEntrySegments = (text, entriesPerSegment = 150) => {
    const lines = text.split(/\r?\n/)
    const totalEntries = countSrtEntries(text)
    const plan = getSegmentPlan(totalEntries, entriesPerSegment)
    const segments = []
    let current = []
    let entryCount = 0
    let segmentIndex = 0
    let segmentStart = null

    for (const line of lines) {
      const isEntryLine = /^\s*\d+\s*$/.test(line)
      if (
        isEntryLine &&
        plan[segmentIndex] > 0 &&
        entryCount === plan[segmentIndex]
      ) {
        segments.push({
          text: current.join('\n'),
          startNumber: segmentStart ?? Number.POSITIVE_INFINITY
        })
        current = []
        entryCount = 0
        segmentIndex = Math.min(segmentIndex + 1, plan.length - 1)
        segmentStart = null
      }
      if (isEntryLine) {
        entryCount += 1
        if (segmentStart === null) {
          segmentStart = Number(line.trim())
        }
      }
      current.push(line)
    }

    if (current.length) {
      segments.push({
        text: current.join('\n'),
        startNumber: segmentStart ?? Number.POSITIVE_INFINITY
      })
    }

    return segments.length ? segments : [{ text: '', startNumber: 0 }]
  }

  const getTransSegments = (text, entriesPerSegment = 150) => {
    const lines = text.split(/\r?\n/)
    const totalEntries = countTransEntries(text)
    const plan = getSegmentPlan(totalEntries, entriesPerSegment)
    const segments = []
    let current = []
    let entryCount = 0
    let segmentIndex = 0

    for (const line of lines) {
      const isEntryLine = /^\s*\d+\b/.test(line)
      if (
        isEntryLine &&
        plan[segmentIndex] > 0 &&
        entryCount === plan[segmentIndex]
      ) {
        segments.push(current.join('\n'))
        current = []
        entryCount = 0
        segmentIndex = Math.min(segmentIndex + 1, plan.length - 1)
      }
      if (isEntryLine) {
        entryCount += 1
      }
      current.push(line)
    }

    if (current.length) {
      segments.push(current.join('\n'))
    }

    return segments.length ? segments : ['']
  }

  const getSegmentRange = (segmentText) => {
    const lines = segmentText.split(/\r?\n/)
    let start = null
    let end = null
    for (const line of lines) {
      const match = line.match(/^\s*(\d+)\s*$/)
      if (!match) continue
      const value = Number(match[1])
      if (start === null) start = value
      end = value
    }
    return { start, end }
  }

  const buildPrompt = (segmentText, rangeStart, rangeEnd) => {
    const safeStart = Number.isFinite(rangeStart) ? rangeStart : ''
    const safeEnd = Number.isFinite(rangeEnd) ? rangeEnd : ''
    return `You are translating English tutorial subtitles for Unreal Engine 5 into fluent Simplified Chinese.
Keep tone natural, professional, and clear—like an experienced UE5 instructor.
Translate precisely and smoothly.

Rules:
- Keep Unreal Engine terms in English (e.g., "Blueprint", "Attribute Menu", "Framed Value", "Data Type").
- Do not add explanations or punctuation not in the source.
- Maintain strict correspondence between the translation and the original subtitles, line by line, Otherwise, it cannot be guaranteed that the Chinese and English subtitles will correspond one-to-one.
- Output only the Chinese translations, numbered ${safeStart}...${safeEnd}. 

English subtitles:
${segmentText}`
  }

  const handleCopySegment = async (segmentText) => {
    try {
      const range = getSegmentRange(segmentText)
      const prompt = buildPrompt(segmentText, range.start, range.end)
      await navigator.clipboard.writeText(prompt)
    } catch {
      setError('复制到剪贴板失败，请手动复制。')
    }
  }

  const combineTranslations = (translationsMap) => {
    const entries = Object.entries(translationsMap)
      .map(([key, value]) => ({ start: Number(key), text: value }))
      .filter((item) => Number.isFinite(item.start))
      .sort((a, b) => a.start - b.start)
      .map((item) => item.text.trimEnd())
    return entries.join('\n\n')
  }

  const saveTranslationContent = async (content) => {
    if (!rootDirHandle) {
      setError('未找到目录句柄，请重新选择文件夹。')
      return
    }

    let transHandle = transDirHandle
    if (!transHandle) {
      try {
        transHandle = await rootDirHandle.getDirectoryHandle('trans', {
          create: true
        })
        setTransDirHandle(transHandle)
      } catch {
        setError('无法创建 trans 文件夹。')
        return
      }
    }

    let fileHandle = previewTransHandle
    let fileName = previewTransName
    if (!fileHandle) {
      const prefix = getPrefixNumber(previewName)
      if (!Number.isFinite(prefix)) {
        setError('无法从文件名解析序号。')
        return
      }
      fileName = fileName || `${prefix}.txt`
      try {
        fileHandle = await transHandle.getFileHandle(fileName, {
          create: true
        })
        setPreviewTransHandle(fileHandle)
        setPreviewTransName(fileName)
      } catch {
        setError('无法创建翻译文件。')
        return
      }
    }

    try {
      const writable = await fileHandle.createWritable()
      await writable.write(content)
      await writable.close()
    } catch {
      setError('写入翻译文件失败。')
    }
  }

  const handlePasteToTranslation = async (segmentStartNumber, segmentText) => {
    try {
      const text = await navigator.clipboard.readText()
      const expectedCount = countSrtEntries(segmentText)
      const actualCount = countTransEntries(text)
      if (expectedCount !== actualCount) {
        setError(
          `字幕条数不一致：原文 ${expectedCount}，译文 ${actualCount}，已取消粘贴。`
        )
        setTimeout(() => setError(''), 1500)
        return
      }
      const next = {
        ...segmentTranslations,
        [segmentStartNumber]: text
      }
      setSegmentTranslations(next)
      const combined = combineTranslations(next)
      setPreviewTransContent(combined)
      const srtCount = countSrtEntries(previewContent)
      const transCount = countTransEntries(combined)
      const translated = srtCount > 0 && srtCount === transCount
      setPreviewTranslated(translated)
      if (previewPath) {
        setSrtFiles((prev) =>
          prev.map((file) =>
            file.path === previewPath
              ? { ...file, transCount, translated }
              : file
          )
        )
      }
      await saveTranslationContent(combined)
    } catch {
      setError('从剪贴板读取失败，请手动粘贴。')
    }
  }

  const handleClearSegment = (segmentStartNumber) => {
    setSegmentTranslations((prev) => {
      const next = { ...prev }
      delete next[segmentStartNumber]
      const combined = combineTranslations(next)
      setPreviewTransContent(combined)
      const srtCount = countSrtEntries(previewContent)
      const transCount = countTransEntries(combined)
      const translated = srtCount > 0 && srtCount === transCount
      setPreviewTranslated(translated)
      if (previewPath) {
        setSrtFiles((files) =>
          files.map((file) =>
            file.path === previewPath
              ? { ...file, transCount, translated }
              : file
          )
        )
      }
      return next
    })
  }

  const getCombinedTranslations = () => {
    return combineTranslations(segmentTranslations)
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">Translate Helper</div>
        <section className="sidebar-list">
          <div className="section-title">SRT 文件列表</div>
          {srtFiles.length === 0 ? (
            <p className="empty">暂无 SRT 文件</p>
          ) : (
            <ul>
              {srtFiles.map((file) => (
                <li key={file.path}>
                  <div className="file-row">
                    <button
                      className="file-name file-button"
                      type="button"
                      onClick={() => handlePreview(file)}
                    >
                      {file.name}
                    </button>
                    {file.translated ? (
                      <span className="tag">已翻译</span>
                    ) : null}
                  </div>
                  <span className="file-path">{file.path}</span>
                  {Number.isFinite(file.srtCount) ||
                  Number.isFinite(file.transCount) ? (
                    <span className="file-path">
                      SRT: {file.srtCount ?? '-'} / Trans:{' '}
                      {file.transCount ?? '-'}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1 className="main-title">字幕工作台</h1>
            <div className="segment-control">
              每段字幕数
              <input
                type="number"
                min="1"
                value={segmentSize}
                onChange={(event) =>
                  setSegmentSize(Number(event.target.value) || 1)
                }
              />
            </div>
          </div>
        </header>

        <section className="picker">
          <div className="picker-label">选择文件夹</div>
          <button
            className="picker-button"
            type="button"
            onClick={handlePickFolder}
          >
            浏览本地文件夹
          </button>
          <p className="picker-note">不会上传任何文件内容。</p>
          <div className="picker-meta">
            <span>文件夹: {folderName || '未选择'}</span>
            <span>SRT 文件数: {srtFiles.length}</span>
          </div>
          {error ? <p className="error">{error}</p> : null}
        </section>

        <div className="content">
          <section className="preview">
            {previewLoading ? (
              <p className="empty">读取中...</p>
            ) : previewContent ? (
              <>
                <div className="preview-header">
                  <div>
                    <div className="preview-title">原文</div>
                    <div className="file-path">{previewName}</div>
                  </div>
                  <div>
                    <div className="preview-title">翻译</div>
                    <div className="file-path">
                      {previewTransName || '未找到对应翻译文件'}
                    </div>
                  </div>
                </div>
                <div className="preview-grid">
                  <pre className="preview-content">{previewContent}</pre>
                  {previewTranslated ? (
                    <pre className="preview-content">
                      {previewTransContent || '暂无翻译内容'}
                    </pre>
                  ) : (
                    <div className="preview-content preview-segments">
                      {getEntrySegments(previewContent, segmentSize).map(
                        (segment, index) => (
                          <div key={index} className="segment-card">
                            <div className="segment-title">
                              第{index + 1}段
                              {segmentTranslations[segment.startNumber] ? (
                                <span className="segment-tag">已翻译</span>
                              ) : null}
                            </div>
                            <div className="segment-actions">
                              <button
                                className="ghost-button"
                                type="button"
                                onClick={() => handleCopySegment(segment.text)}
                              >
                                复制
                              </button>
                              <button
                                className="ghost-button"
                                type="button"
                                onClick={() =>
                                  handlePasteToTranslation(
                                    segment.startNumber,
                                    segment.text
                                  )
                                }
                              >
                                粘贴
                              </button>
                              <button
                                className="ghost-button"
                                type="button"
                                onClick={() =>
                                  handleClearSegment(segment.startNumber)
                                }
                              >
                                清空
                              </button>
                            </div>
                          </div>
                        )
                      )}
                      {!getCombinedTranslations() ? (
                        <div className="translation-box">
                          粘贴翻译内容
                        </div>
                      ) : (
                        <div className="translation-box translation-content">
                          {getCombinedTranslations()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="empty">点击左侧 SRT 文件进行预览</p>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

export default App
