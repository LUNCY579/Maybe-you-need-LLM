import { useEffect, useState, useCallback } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import {
  anyPaperBySlug,
  bandLabels,
  noteFor,
  PaperNote,
  labTitles,
  categoryMeta,
  isMissing,
  notesByCategory,
  anyTitle,
} from '../data/papers'
import '../content'
import { labComponents } from '../labs'
import { Diagram } from '../components/diagrams'

export default function PaperPage() {
  const { slug } = useParams<{ slug: string }>()
  const [showTop, setShowTop] = useState(false)
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${paper?.title ?? 'Paper'} · Decision & World-Model Paper Atlas`
  }, [slug])
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 600)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const scrollTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const paper = anyPaperBySlug(slug ?? '')
  if (!paper) return <Navigate to="/papers" replace />

  const note: PaperNote | undefined = noteFor(slug ?? '')
  const missing = isMissing(paper)

  return (
    <main className="page page-narrow">
      <div className="backlink">
        <Link to="/papers">← all papers</Link>
        {' · '}
        <Link to="/categories">← category index</Link>
        {missing && (
          <>
            {' · '}
            <Link to="/missing">← critical missing</Link>
          </>
        )}
      </div>

      <div className="detail-meta">
        {'band' in paper && paper.band ? <span className="tag band">{bandLabels[paper.band]}</span> : null}
        {note && <span className="tag cat">{categoryMeta[note.category].name}</span>}
        <span className="score-chip dec">
          decision<span className="bar"><i style={{ width: `${paper.decision * 10}%` }} /></span>
          <span className="num">{paper.decision}</span>
        </span>
        <span className="score-chip world">
          world<span className="bar"><i style={{ width: `${paper.world * 10}%` }} /></span>
          <span className="num">{paper.world}</span>
        </span>
        <span className="tag">Σ {paper.decision + paper.world}/20</span>
        {paper.evidence && (
          <span className={`tag ${String(paper.evidence).includes('not confirmed') ? 'warn' : 'good'}`}>
            {String(paper.evidence).includes('reviewed') ? 'source reviewed' : paper.evidence}
          </span>
        )}
        {'url' in paper && paper.url && (
          <a className="tag good" href={paper.url} target="_blank" rel="noreferrer">
            primary source ↗
          </a>
        )}
      </div>

      <h1>{paper.title}</h1>
      <p className="lede mono" style={{ fontSize: 13 }}>{'contribution' in paper ? paper.contribution : paper.why}</p>

      {note ? (
        <div className="note-layout">
          <aside className="note-side">
            <div className="side-card">
              <div className="side-h">TL;DR</div>
              <p className="side-tldr">{note.tldr}</p>
            </div>
            <div className="side-card">
              <div className="side-h">Key mechanism</div>
              <p className="side-key">{note.keyIdea}</p>
            </div>
            <div className="side-card">
              <div className="side-h">On this page</div>
              <ul className="side-toc">
                <li><button onClick={() => scrollTo('context')}>Context</button></li>
                <li><button onClick={() => scrollTo('mechanism')}>Mechanism</button></li>
                <li><button onClick={() => scrollTo('claims')}>What it shows</button></li>
                <li><button onClick={() => scrollTo('limits')}>Limitations</button></li>
                <li><button onClick={() => scrollTo('program')}>Program fit</button></li>
                {note.lab !== 'none' && <li><button onClick={() => scrollTo('lab')}>Interactive lab</button></li>}
              </ul>
            </div>
            {note.prereqs && note.prereqs.length > 0 && (
              <div className="side-card">
                <div className="side-h">Read first</div>
                <div className="paper-links">
                  {note.prereqs.map((s) => (
                    <Link key={s} to={`/papers/${s}`} className="tag">{short(s)}</Link>
                  ))}
                </div>
              </div>
            )}
            {note.followUps && note.followUps.length > 0 && (
              <div className="side-card">
                <div className="side-h">Read next</div>
                <div className="paper-links">
                  {note.followUps.map((s) => (
                    <Link key={s} to={`/papers/${s}`} className="tag">{short(s)}</Link>
                  ))}
                </div>
              </div>
            )}
          </aside>

          <article className="note-main">
            {note.caveat && <div className="callout">⚠ {note.caveat}</div>}

            <h2 id="context">Context — where this sits</h2>
            <p>{note.context}</p>

            <h2 id="mechanism">The mechanism</h2>
            {note.mechanism.map((para, i) => (
              <p key={i}>{para}</p>
            ))}

            <Diagram id={note.diagram} />

            <h2 id="claims">What it shows</h2>
            <p>{note.claims}</p>

            <h2 id="limits">Limitations &amp; open questions</h2>
            <ul className="step-list">
              {note.limitations.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>

            <h2 id="program">Why this program needs it</h2>
            <p>{note.program}</p>
            <div className="callout blue">
              <strong>Key mechanism.</strong> {note.keyIdea}
            </div>

            {note.lab !== 'none' && (() => {
              const Lab = labComponents[note.lab]
              return Lab ? (
                <>
                  <h2 id="lab">Interactive lab — {labTitles[note.lab]}</h2>
                  {note.labFraming && (
                    <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>{note.labFraming}</p>
                  )}
                  <Lab />
                </>
              ) : null
            })()}
            {note.lab === 'none' && (
              <div className="callout blue">
                A report or evaluation contribution — no simulation attached. The
                mechanisms it exercises are demonstrated by the labs of
                neighbouring papers.
              </div>
            )}
          </article>
        </div>
      ) : (
        <div className="callout">
          Research note still being written for this paper. Scores and evidence
          status come from the evaluation sheet.
        </div>
      )}
      <PrevNext slug={slug ?? ''} />
      {showTop && (
        <button className="back-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top">
          ↑ top
        </button>
      )}
    </main>
  )
}

function PrevNext(props: { slug: string }) {
  const note = noteFor(props.slug)
  if (!note) return null
  const cat = notesByCategory().find((c) => c.id === note.category)
  if (!cat) return null
  const idx = cat.papers.findIndex((p) => p.slug === props.slug)
  if (idx < 0) return null
  const prev = cat.papers[idx - 1]
  const next = cat.papers[idx + 1]
  return (
    <nav className="prevnext" aria-label="Adjacent papers in category">
      {prev ? (
        <Link to={`/papers/${prev.slug}`} className="pn-card">
          <span className="pn-dir">← previous in {categoryMeta[note.category].name}</span>
          <span className="pn-title">{anyTitle(anyPaperBySlug(prev.slug)!)} ({prev.decision + prev.world}/20)</span>
        </Link>
      ) : <span />}
      {next ? (
        <Link to={`/papers/${next.slug}`} className="pn-card">
          <span className="pn-dir">next →</span>
          <span className="pn-title">{anyTitle(anyPaperBySlug(next.slug)!)} ({next.decision + next.world}/20)</span>
        </Link>
      ) : <span />}
    </nav>
  )
}

function short(slug: string): string {
  const map: Record<string, string> = {
    muzero: 'MuZero',
    dreamerv3: 'DreamerV3',
    'td-mpc2': 'TD-MPC2',
    planet: 'PlaNet',
    'decision-transformer': 'Decision Transformer',
    'world-models-ha-schmidhuber': 'World Models',
    'v-jepa-2': 'V-JEPA 2',
    'genie-2': 'Genie 2',
    'la-jepa': 'La-JEPA',
    'lets-verify-step-by-step': "Let's Verify",
    'contrastive-value-learning-mazoure': 'Contrastive Value Learning',
    'pretrain-value-not-reward': 'Pretrain Value, Not Reward',
  }
  if (map[slug]) return map[slug]
  return slug
    .split('-')
    .slice(0, 4)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}
