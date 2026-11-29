import { Link, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { notesByCategory, categoryMeta, bandShortLabels, anyPaperBySlug, labTitles } from '../data/papers'
import '../content'

export default function CategoriesPage() {
  const cats = notesByCategory()
  const location = useLocation()
  useEffect(() => {
    const target = (location.state as { scrollTo?: string } | null)?.scrollTo
    if (target) {
      // wait for layout, then bring the requested category into view
      const t = setTimeout(() => {
        document.getElementById(`cat-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 60)
      return () => clearTimeout(t)
    }
  }, [location.state])
  return (
    <main className="page">
      <h1>Research note index</h1>
      <p className="lede">
        Every paper's complete research note, indexed by category and sorted by
        the evaluation sheet's combined relevance (decision + world, /20) within
        each category. Twelve categories organise the 112 papers of the atlas —
        the iceberg image plus the Critical Missing list.
      </p>
      <div className="cat-toc">
        {cats.map((c) => (
          <button
            key={c.id}
            className="tag cat-toc-btn"
            onClick={() => document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {categoryMeta[c.id].name} <span style={{ color: 'var(--text-faint)' }}>({c.papers.length})</span>
          </button>
        ))}
      </div>
      {cats.map((c) => (
        <section key={c.id} className="cat-section">
          <h2 id={`cat-${c.id}`}>{categoryMeta[c.id].name}</h2>
          <p style={{ color: 'var(--text-dim)', fontSize: 13, marginTop: '-0.2rem' }}>
            {categoryMeta[c.id].blurb}
          </p>
          <div className="note-grid">
            {c.papers.map((e, i) => (
              <NoteCard
                key={e.slug}
                slug={e.slug}
                title={titleOf(e.slug)}
                tldr={e.note.tldr}
                decision={e.decision}
                world={e.world}
                band={bandOf(e.slug)}
                rank={i + 1}
                keyIdea={e.note.keyIdea}
                unverified={!!e.note.caveat}
                hasLab={e.note.lab !== 'none'}
                labName={labTitles[e.note.lab]}
              />
            ))}
          </div>
        </section>
      ))}
    </main>
  )
}


function titleOf(slug: string): string {
  return anyPaperBySlug(slug)?.title ?? slug
}
function bandOf(slug: string): number {
  const p = anyPaperBySlug(slug)
  if (!p) return 0
  return 'band' in p && p.band ? p.band : 0
}

function NoteCard(props: {
  slug: string
  title: string
  tldr: string
  decision: number
  world: number
  band: number
  rank: number
  keyIdea: string
  unverified: boolean
  hasLab: boolean
  labName: string
}) {
  const { slug, title, tldr, decision, world, band, rank, keyIdea, unverified, hasLab, labName } = props
  return (
    <Link to={`/papers/${slug}`} className="note-card">
      <div className="note-card-top">
        <span className="mono rank">#{rank}</span>
        {band > 0 && <span className="tag band">{bandShortLabels[band]}</span>}
        {unverified && <span className="tag warn">⚠ unconfirmed</span>}
      </div>
      <div className="note-card-title">{title}</div>
      <div className="note-card-tldr">{tldr.length > 190 ? tldr.slice(0, 187) + '…' : tldr}</div>
      <div className="note-card-foot">
        <span className="score-chip dec">
          D<span className="bar"><i style={{ width: `${decision * 10}%` }} /></span>
        </span>
        <span className="score-chip world">
          W<span className="bar"><i style={{ width: `${world * 10}%` }} /></span>
        </span>
        <span className="mono total">{decision + world}/20</span>
        {hasLab && <span className="tag labchip" title={`Interactive lab: ${labName}`}>⚡ lab</span>}
      </div>
      <div className="note-card-key">{keyIdea.length > 110 ? keyIdea.slice(0, 107) + '…' : keyIdea}</div>
    </Link>
  )
}
