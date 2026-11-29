import { Link } from 'react-router-dom'
import { missingPapers, noteFor } from '../data/papers'
import '../content'
import { labTitles } from '../data/papers'

export default function MissingPage() {
  return (
    <main className="page page-narrow">
      <h1>Critical Missing papers</h1>
      <p className="lede">
        The evaluation sheet identifies 12 papers that the decision/world-model
        program needs most — several scored 10/10 — yet that are absent from the
        100-paper iceberg image. These are the highest-value reading targets:
        the sheet's own top recommendation list draws four of its six entries
        from this list.
      </p>
      {missingPapers.map((m) => {
        const content = noteFor(m.slug)
        return (
          <div key={m.slug} className="panel">
            <div className="detail-meta">
              <span className="score-chip dec">
                decision<span className="bar"><i style={{ width: `${m.decision * 10}%` }} /></span>
                <span className="num">{m.decision}</span>
              </span>
              <span className="score-chip world">
                world<span className="bar"><i style={{ width: `${m.world * 10}%` }} /></span>
                <span className="num">{m.world}</span>
              </span>
              <span className={`tag ${m.evidence === 'Established' ? 'good' : 'warn'}`}>{m.evidence}</span>
              {content && content.lab !== 'none' && <span className="tag band">{labTitles[content.lab]}</span>}
            </div>
            <h3 style={{ margin: '0.2rem 0' }}>
              <Link to={`/papers/${m.slug}`}>{m.title}</Link>{' '}
              <a href={m.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                [source]
              </a>
            </h3>
            <p style={{ color: 'var(--text-dim)', fontSize: 14, margin: '0.2rem 0' }}>{m.why}</p>
            {content && (
              <p style={{ fontSize: 13, margin: '0.2rem 0' }}>
                {content.tldr}
              </p>
            )}
          </div>
        )
      })}
      <div className="callout">
        The Critical Missing sheet's caution: the iceberg image is a visual
        catalog of 100 <em>readable titles</em>, not a full-text review — and
        its gaps (MuZero, DreamerV3, TD-MPC2, PlaNet, Decision Transformer, the
        value-pretraining line) fall exactly where the program's core lies.
      </div>
    </main>
  )
}
