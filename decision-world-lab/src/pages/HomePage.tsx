import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  papers,
  bandLabels,
  bandShortLabels,
  combined,
  type Paper,
} from '../data/papers'
import '../content'
import { PALETTE, clamp } from '../components/chart'
import { Diagram } from '../components/diagrams'
import { notesByCategory, categoryMeta } from '../data/papers'

export default function HomePage() {
  const [openBands, setOpenBands] = useState<number[]>([1])
  const bands = [1, 2, 3, 4, 5, 6, 7]
  const top = [...papers].sort((a, b) => combined(b) - combined(a)).slice(0, 8)

  return (
    <main className="page">
      <h1>The Decision / World-Model Paper Atlas</h1>
      <p className="lede">
        An interactive reading environment for the 100-paper iceberg in{' '}
        <span className="mono">decision_world_model_paper_rankings.xlsx</span> —
        every paper explained in detail, every mechanism demonstrated by a
        runnable in-browser simulation, and every claim labelled with its
        evidence status. The program the sheet evaluates: compact{' '}
        <strong>non-generative decision modules</strong>,{' '}
        <strong>action-conditioned world models</strong>, and their joint
        planning loop.
      </p>

      <Diagram id="program-loop" />

      <h2>Browse by category</h2>
      <div className="cat-strip">
        {notesByCategory().map((c) => (
          <Link key={c.id} to="/categories" className="cat-chip" state={{ scrollTo: c.id }}>
            <div className="cat-chip-name">{categoryMeta[c.id].name}</div>
            <div className="cat-chip-meta mono">
              {c.papers.length} notes · top {c.papers[0] ? c.papers[0].decision + c.papers[0].world : 0}/20
            </div>
          </Link>
        ))}
      </div>

      <div className="kpi-row">
        <div className="kpi">
          <div className="num">100</div>
          <div className="lbl">iceberg papers, 7 bands</div>
        </div>
        <div className="kpi">
          <div className="num">12</div>
          <div className="lbl">critical missing papers</div>
        </div>
        <div className="kpi">
          <div className="num">21</div>
          <div className="lbl">interactive labs</div>
        </div>
        <div className="kpi">
          <div className="num">{papers.filter((p) => p.unverified).length}</div>
          <div className="lbl">titles flagged unconfirmed</div>
        </div>
      </div>

      <h2>Start here — the sheet's top recommendations</h2>
      <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>
        The Read Me sheet says: <em>"Begin with Contrastive Value Learning, MuZero, DreamerV3,
        TD-MPC2, DPO, and a dedicated value head."</em> Two of those live in the
        Critical Missing sheet — the iceberg image missed the exact papers the
        program needs most.
      </p>
      <div className="panel">
        {top.map((p) => (
          <TopRow key={p.slug} p={p} />
        ))}
      </div>

      <h2>The iceberg</h2>
      <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>
        Band 1 = top of the iceberg (purported beginner); band 7 = the trench
        (purported advanced). Difficulty is not quality — scores come from the
        evaluation sheets. Click a band to unfold its papers.
      </p>
      <div className="filter-bar">
        <button onClick={() => setOpenBands([1, 2, 3, 4, 5, 6, 7])}>expand all</button>
        <button onClick={() => setOpenBands([])}>collapse all</button>
        <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>
          click a band to unfold · scores shown as decision/world
        </span>
      </div>
      <div className="iceberg">
        {bands.map((b) => {
          const list = papers.filter((p) => p.band === b).sort((a, c) => combined(c) - combined(a))
          const open = openBands.includes(b)
          return (
            <div key={b} className="iceberg-band">
              <div
                className="band-head"
                onClick={() => setOpenBands(open ? openBands.filter((x) => x !== b) : [...openBands, b])}
                role="button"
                tabIndex={0}
                aria-expanded={open}
                onKeyDown={(e) => e.key === 'Enter' && setOpenBands(open ? openBands.filter((x) => x !== b) : [...openBands, b])}
              >
                <h3>{bandLabels[b]}</h3>
                <span className="count">
                  {list.length} papers · avg combined{' '}
                  {(list.reduce((a, p) => a + combined(p), 0) / Math.max(list.length, 1)).toFixed(1)}
                </span>
                <span style={{ marginLeft: 'auto', color: 'var(--text-faint)' }}>
                  {open ? '▲' : '▼'}
                </span>
              </div>
              {open && (
                <div className="paper-links">
                  {list.map((p) => (
                    <Link key={p.slug} to={`/papers/${p.slug}`}>
                      {p.unverified ? '⚠ ' : ''}
                      {p.title}{' '}
                      <span className="mono" style={{ color: 'var(--text-faint)', fontSize: 11 }}>
                        {p.decision}/{p.world}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <h2>Decision × World score map</h2>
      <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>
        x = decision utility (calibrated action scoring), y = world utility
        (predictive dynamics, memory, planning). Upper-right papers serve both
        pillars.
      </p>
      <div className="panel">
        <svg width="100%" viewBox="0 0 540 420">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
            <g key={v}>
              <line x1={40 + v * 48} y1={20} x2={40 + v * 48} y2={390} stroke="#1d2331" />
              <line x1={40} y1={400 - v * 37} x2={530} y2={400 - v * 37} stroke="#1d2331" />
              <text x={40 + v * 48} y={405} fill="#5c6478" fontSize={9} textAnchor="middle">
                {v}
              </text>
              <text x={30} y={404 - v * 37} fill="#5c6478" fontSize={9} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          <text x={285} y={418} fill="#5c6478" fontSize={10} textAnchor="middle">
            decision /10 →
          </text>
          <text x={10} y={30} fill="#5c6478" fontSize={10}>
            ↑ world /10
          </text>
          {papers.map((p, i) => (
            <Link key={p.slug} to={`/papers/${p.slug}`}>
              <circle
                cx={40 + p.decision * 48 + ((i * 7) % 9) - 4}
                cy={400 - p.world * 37 - ((i * 5) % 9) + 4}
                r={4 + p.band * 0.3}
                fill={PALETTE[(p.band - 1) % PALETTE.length]}
                opacity={0.75}
                style={{ cursor: 'pointer' }}
              >
                <title>
                  {p.title} — decision {p.decision}/10, world {p.world}/10, band {p.band}
                  {p.unverified ? ' (title unconfirmed)' : ''}
                </title>
              </circle>
            </Link>
          ))}
        </svg>
        <div className="legend">
          {bands.map((b) => (
            <span key={b}>
              <span className="sw" style={{ background: PALETTE[(b - 1) % PALETTE.length] }} />
              {bandShortLabels[b]}
            </span>
          ))}
        </div>
      </div>

      <p className="footer-note">
        All simulations are deterministic and seeded, run entirely in your
        browser, and are teaching instruments rather than replications. See{' '}
        <Link to="/method">Method &amp; Evidence</Link> for what the scores mean
        and which titles could not be confirmed.
      </p>
    </main>
  )
}

function TopRow(props: { p: Paper }) {
  const { p } = props
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border-soft)' }}>
      <span className="mono" style={{ color: 'var(--accent)', width: 34, fontWeight: 700 }}>
        {combined(p)}/20
      </span>
      <Link to={`/papers/${p.slug}`} style={{ flex: 1, color: 'var(--text)' }}>
        {p.unverified ? '⚠ ' : ''}
        {p.title}
      </Link>
      <span className="score-chip dec">
        D<span className="bar"><i style={{ width: `${clamp(p.decision * 10, 0, 100)}%` }} /></span>
      </span>
      <span className="score-chip world">
        W<span className="bar"><i style={{ width: `${clamp(p.world * 10, 0, 100)}%` }} /></span>
      </span>
      <span className="tag band">{bandShortLabels[p.band]}</span>
    </div>
  )
}

