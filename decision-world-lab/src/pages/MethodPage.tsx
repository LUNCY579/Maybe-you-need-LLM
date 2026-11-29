import { Link } from 'react-router-dom'
import { papers, missingPapers, labTitles, noteFor } from '../data/papers'
import '../content'

export default function MethodPage() {
  const unconfirmed = papers.filter((p) => p.unverified)
  const reviewed = papers.filter((p) => !p.unverified)
  const labCount = new Set(
    [...papers, ...missingPapers]
      .map((p) => noteFor(p.slug)?.lab ?? 'none')
      .filter((l) => l !== 'none'),
  )

  return (
    <main className="page page-narrow">
      <h1>Method &amp; Evidence</h1>
      <p className="lede">
        What this atlas is, where its data comes from, and where its limits
        are. The honest framing matters here: most of the 100 papers were
        transcribed from an image and screened by topic, not full-text reviewed.
      </p>

      <h2>Source of the data</h2>
      <p>
        Every score, band and evidence status on this site is transcribed from{' '}
        <span className="mono">decision_world_model_paper_rankings.xlsx</span>:
        the <em>Image Catalog</em> sheet (100 titles transcribed from a supplied
        iceberg image, banded 1–7), the <em>Decision Ranking</em> and{' '}
        <em>World Ranking</em> sheets (two orderings of the same 100 papers with
        per-axis scores), and the <em>Critical Missing</em> sheet (12 papers the
        image omits). The three sheets agree on every paper's scores.
      </p>

      <div className="kpi-row">
        <div className="kpi"><div className="num">100</div><div className="lbl">image papers</div></div>
        <div className="kpi"><div className="num">{reviewed.length}</div><div className="lbl">primary source reviewed</div></div>
        <div className="kpi"><div className="num">{unconfirmed.length}</div><div className="lbl">title not confirmed</div></div>
        <div className="kpi"><div className="num">{labCount.size}</div><div className="lbl">distinct labs used</div></div>
      </div>

      <h2>What the scores mean</h2>
      <p>
        From the Read Me sheet: <em>"Scores are expert judgments of research
        relevance, not empirically measured effectiveness, paper impact or
        citations."</em> Decision /10 measures direct utility for calibrated
        action/option scoring, goal-conditioned value, uncertainty, preference
        learning and verified alternatives. World /10 measures direct utility
        for predictive dynamics, latent state, temporally persistent memory,
        uncertainty, counterfactuals and planning. Band numbers encode iceberg
        position (1 = top / purported beginner, 7 = bottom / purported
        advanced) — difficulty, not quality.
      </p>

      <h2>Evidence caution</h2>
      <div className="callout">
        From the Read Me sheet: <em>"Most 100 image papers were only transcribed
        and screened by topic. A few exact niche titles could not be confirmed.
        Not confirming a particular title does NOT prove the paper is fictional;
        check bibliographic details."</em> This atlas marks every unconfirmed
        title with ⚠ and its explanation is framed as the contribution the
        sheet attributes to the title — not as a reviewed summary. Where a
        confirmed sibling exists (e.g. Mazoure et al. 2023 behind "Contrastive
        Value Pretraining"; Lightman et al. 2023 behind "Process Supervision at
        Scale"), the sibling is linked in the Critical Missing sheet.
      </div>

      <h2>What the labs are</h2>
      <p>
        {labCount.size} interactive simulations cover the mechanisms the
        evaluation programme cares about. They are{' '}
        <strong>deterministic, seeded, and run entirely in your browser</strong>:
        no model is downloaded, no dataset is used, and no data leaves the page.
        They are <em>teaching instruments</em> — toy-scale instantiations of each
        paper's mechanism (a 5×5 gridworld for policy optimisation, a 6×6 maze
        for world-model planning, a {'{'}few-hundred-parameter{'}'} network for
        grokking) — not replications of the papers' experiments, and they make
        no quantitative claims about the published results.
      </p>

      <h2>The unconfirmed titles</h2>
      <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>
        {unconfirmed.length} of the 100 titles carry the sheet's "Exact title
        not confirmed in targeted search" status:
      </p>
      <div className="panel">
        {unconfirmed.map((p) => (
          <div key={p.slug} style={{ padding: '3px 0', fontSize: 13 }}>
            <Link to={`/papers/${p.slug}`}>⚠ {p.title}</Link>
            <span className="mono" style={{ color: 'var(--text-faint)', marginLeft: 8 }}>
              ({p.decision}/{p.world})
            </span>
          </div>
        ))}
      </div>

      <h2>Lab inventory</h2>
      <div className="panel">
        {Object.entries(labTitles)
          .filter(([id]) => id !== 'none')
          .map(([id, t]) => {
            const users = [...papers, ...missingPapers].filter((p) => (noteFor(p.slug)?.lab ?? 'none') === id)
            return (
              <div key={id} style={{ padding: '3px 0', fontSize: 13 }}>
                <strong>{t}</strong>{' '}
                <span className="mono" style={{ color: 'var(--text-faint)' }}>
                  {users.length} papers
                </span>
              </div>
            )
          })}
      </div>
    </main>
  )
}
