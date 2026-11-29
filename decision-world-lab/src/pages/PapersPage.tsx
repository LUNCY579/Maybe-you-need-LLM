import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  papers,
  bandShortLabels,
  combined,
  labTitles,
  noteFor,
  categoryMeta,
  type CategoryId,
  type Paper,
} from '../data/papers'
import '../content'
import { clamp } from '../components/chart'

type SortKey = 'combined' | 'decision' | 'world' | 'band' | 'title'

export default function PapersPage() {
  const [query, setQuery] = useState('')
  const [band, setBand] = useState<number | 'all'>('all')
  const [sort, setSort] = useState<SortKey>('combined')
  const [onlyVerified, setOnlyVerified] = useState(false)
  const [onlyWithLab, setOnlyWithLab] = useState(false)
  const [category, setCategory] = useState<CategoryId | 'all'>('all')

  const rows = useMemo(() => {
    let list = [...papers]
    if (query.trim()) {
      const q = query.toLowerCase()
      list = list.filter(
        (p) => p.title.toLowerCase().includes(q) || p.contribution.toLowerCase().includes(q),
      )
    }
    if (band !== 'all') list = list.filter((p) => p.band === band)
    if (onlyVerified) list = list.filter((p) => !p.unverified)
    if (onlyWithLab) list = list.filter((p) => (noteFor(p.slug)?.lab ?? 'none') !== 'none')
    if (category !== 'all') list = list.filter((p) => noteFor(p.slug)?.category === category)
    list.sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title)
      if (sort === 'band') return a.band - b.band || combined(b) - combined(a)
      return (sort === 'combined' ? combined(b) : b[sort]) - (sort === 'combined' ? combined(a) : a[sort])
    })
    return list
  }, [query, band, sort, onlyVerified, onlyWithLab, category])

  return (
    <main className="page">
      <h1>All 100 papers</h1>
      <p className="lede">
        Every paper in the iceberg catalog with its evaluation-sheet scores,
        evidence status, assigned interactive lab, and a link to the full
        explanation. ⚠ marks titles the sheet could not confirm in targeted
        searches.
      </p>

      <div className="filter-bar">
        <input
          type="text"
          placeholder="Search title or contribution…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={band} onChange={(e) => setBand(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">All bands</option>
          {[1, 2, 3, 4, 5, 6, 7].map((b) => (
            <option key={b} value={b}>
              {bandShortLabels[b]}
            </option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId | 'all')}>
          <option value="all">All categories</option>
          {(Object.keys(categoryMeta) as CategoryId[]).map((c) => (
            <option key={c} value={c}>{categoryMeta[c].name}</option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="combined">Sort: combined score</option>
          <option value="decision">Sort: decision score</option>
          <option value="world">Sort: world score</option>
          <option value="band">Sort: iceberg band</option>
          <option value="title">Sort: title</option>
        </select>
        <label style={{ fontSize: 13, color: 'var(--text-dim)' }}>
          <input type="checkbox" checked={onlyVerified} onChange={(e) => setOnlyVerified(e.target.checked)} /> reviewed
          sources only
        </label>
        <label style={{ fontSize: 13, color: 'var(--text-dim)' }}>
          <input type="checkbox" checked={onlyWithLab} onChange={(e) => setOnlyWithLab(e.target.checked)} /> with
          interactive lab
        </label>
      </div>

      {rows.length === 0 ? (
        <div className="callout">
          No papers match these filters.{' '}
          <button
            onClick={() => {
              setQuery('')
              setBand('all')
              setCategory('all')
              setOnlyVerified(false)
              setOnlyWithLab(false)
            }}
          >
            reset filters
          </button>
        </div>
      ) : (
        <>
        <table className="paper-table">
        <thead>
          <tr>
            <th>Paper</th>
            <th>Band</th>
            <th>D /10</th>
            <th>W /10</th>
            <th>Σ /20</th>
            <th>Contribution</th>
            <th>Lab</th>
            <th>Category</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <Row key={p.slug} p={p} />
          ))}
        </tbody>
      </table>
      <p style={{ color: 'var(--text-faint)', fontSize: 12, marginTop: 12 }}>
        {rows.length} papers shown. Decision (D) and World (W) scores are the
        evaluation sheet's expert judgments of research relevance.
      </p>
      </>
      )}
    </main>
  )
}

function Row(props: { p: Paper }) {
  const { p } = props
  const content = noteFor(p.slug)
  const lab = content?.lab ?? 'none'
  const cat = content?.category
  return (
    <tr>
      <td className="title-cell">
        <Link to={`/papers/${p.slug}`}>
          {p.unverified ? '⚠ ' : ''}
          {p.title}
        </Link>
        {p.url && (
          <a href={p.url} target="_blank" rel="noreferrer" style={{ marginLeft: 6, fontSize: 11 }}>
            [source]
          </a>
        )}
      </td>
      <td>
        <span className="tag band">{bandShortLabels[p.band]}</span>
      </td>
      <td>
        <span className="score-chip dec">
          <span className="bar"><i style={{ width: `${clamp(p.decision * 10, 0, 100)}%` }} /></span>
          <span className="num">{p.decision}</span>
        </span>
      </td>
      <td>
        <span className="score-chip world">
          <span className="bar"><i style={{ width: `${clamp(p.world * 10, 0, 100)}%` }} /></span>
          <span className="num">{p.world}</span>
        </span>
      </td>
      <td className="mono">{combined(p)}</td>
      <td style={{ color: 'var(--text-dim)', fontSize: 13 }}>{p.contribution}</td>
      <td style={{ fontSize: 12 }}>{lab === 'none' ? '—' : labTitles[lab]}</td>
      <td style={{ fontSize: 12 }}>{cat ? categoryMeta[cat].name : '—'}</td>
    </tr>
  )
}
