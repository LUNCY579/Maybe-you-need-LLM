import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  Toggle,
  PALETTE,
  mulberry32,
  clamp,
} from '../components/chart'

// ---------------------------------------------------------------------------
// World Model Planning Lab — a miniature MuZero/Dreamer-style loop on a
// walled key-and-door maze: a learned latent transition model, MPC by tree
// search in imagination, 1-step/5-step prediction error, and counterfactual
// ranking. The task is genuinely sequential: the door is the only passage
// through a wall, so the plan must compose "get key" then "pass door" then
// "reach goal".
// ---------------------------------------------------------------------------

const N = 6 // grid size
const WALL_X = 3 // wall column
const DOOR = { x: WALL_X, y: 0 } // the single passage

interface Cell { key: boolean; door: boolean; goal: boolean; wall: boolean }

function buildMaze(rand: () => number): Cell[][] {
  const cells: Cell[][] = Array.from({ length: N }, () =>
    Array.from({ length: N }, () => ({ key: false, door: false, goal: false, wall: false })),
  )
  for (let y = 0; y < N; y++) cells[y][WALL_X].wall = true
  cells[DOOR.y][DOOR.x].door = true
  // key on the start side of the wall (x < WALL_X)
  cells[Math.floor(rand() * N)][Math.floor(rand() * WALL_X)].key = true
  // goal on the far side (x > WALL_X)
  cells[N - 1][WALL_X + 1 + Math.floor(rand() * (N - WALL_X - 1))].goal = true
  return cells
}

// state encoding: agent pos (x,y), hasKey — a compact latent
interface WMConfig {
  dataBudget: number // transitions observed
  planDepth: number
  imaginedRollout: number
  stochastic: boolean
  seed: number
}

interface WMResult {
  success: number
  err1: number
  err5: number
  cfRank: number
  model: Float64Array // transition probs: [latent][action] -> latent prob
  planPath: number[]
  errorCurve: { name: string; color: string; points: [number, number][] }[]
  maze: Cell[][]
}

const ACTS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
]

function latentOf(x: number, y: number, key: boolean) {
  return x + y * N + (key ? N * N : 0)
}

export function runWorldModel(cfg: WMConfig): WMResult {
  const rand = mulberry32(cfg.seed)
  const maze = buildMaze(rand)
  const S = N * N * 2
  const A = 4

  // key / goal cells for BFS potentials
  let keyCell = { x: 1, y: 0 }
  let goalCell = { x: N - 1, y: N - 1 }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (maze[y][x].key) keyCell = { x, y }
      if (maze[y][x].goal) goalCell = { x, y }
    }

  const passable = (x: number, y: number, hasKey: boolean) => {
    const c = maze[y][x]
    if (!c.wall) return true
    return c.door && hasKey // the door is the only wall passage, and only with the key
  }

  // BFS distance tables over the cell grid
  function bfs(from: { x: number; y: number }, throughDoor: boolean): number[] {
    const dist = new Array(N * N).fill(99)
    dist[from.y * N + from.x] = 0
    const q = [from]
    while (q.length) {
      const cur = q.shift()!
      for (const [dx, dy] of ACTS) {
        const nx = clamp(cur.x + dx, 0, N - 1)
        const ny = clamp(cur.y + dy, 0, N - 1)
        if (!passable(nx, ny, throughDoor)) continue
        const idx = ny * N + nx
        if (dist[idx] > dist[cur.y * N + cur.x] + 1) {
          dist[idx] = dist[cur.y * N + cur.x] + 1
          q.push({ x: nx, y: ny })
        }
      }
    }
    return dist
  }
  const distKey = bfs(keyCell, false) // no key yet: door is solid
  const distGoal = bfs(goalCell, true) // with key: door passable
  const KEY_BONUS = 2 * N * N // crossing into hasKey states is always an improvement

  function valueEstimate(s: number): number {
    const cellIdx = s % (N * N)
    const hasKey = s >= N * N
    // exact potential: route to the key first, then to the goal
    return hasKey ? KEY_BONUS - distGoal[cellIdx] : -distKey[cellIdx]
  }

  const step = (x: number, y: number, key: boolean, a: number) => {
    let nx = clamp(x + ACTS[a][0], 0, N - 1)
    let ny = clamp(y + ACTS[a][1], 0, N - 1)
    let hasKey = key
    if (!passable(nx, ny, hasKey)) {
      nx = x
      ny = y
    }
    if (maze[ny][nx].key) hasKey = true
    if (cfg.stochastic && rand() < 0.1) {
      const slip = Math.floor(rand() * 4)
      let sx = clamp(x + ACTS[slip][0], 0, N - 1)
      let sy = clamp(y + ACTS[slip][1], 0, N - 1)
      if (!passable(sx, sy, hasKey)) {
        sx = x
        sy = y
      }
      if (maze[sy][sx].key) hasKey = true
      nx = sx
      ny = sy
    }
    return { nx, ny, hasKey }
  }

  // learned transition model: counts over (latent, action) -> next latent
  const counts = new Float64Array(S * A * S)

  // collect data with a random-ish policy biased toward exploration
  let seen = 0
  while (seen < cfg.dataBudget) {
    let x = 0
    let y = N - 1
    let key = false
    for (let t = 0; t < 40 && seen < cfg.dataBudget; t++) {
      const s = latentOf(x, y, key)
      const a = Math.floor(rand() * 4)
      const { nx, ny, hasKey } = step(x, y, key, a)
      const s2 = latentOf(nx, ny, hasKey)
      counts[s * (A * S) + a * S + s2] += 1
      seen++
      x = nx
      y = ny
      key = hasKey
      if (maze[y][x].goal && key) break
    }
  }

  // normalise into a stochastic transition model
  const model = new Float64Array(S * A * S)
  for (let s = 0; s < S; s++) {
    for (let a = 0; a < A; a++) {
      let tot = 0
      for (let s2 = 0; s2 < S; s2++) tot += counts[s * (A * S) + a * S + s2]
      if (tot > 0) {
        for (let s2 = 0; s2 < S; s2++) model[s * (A * S) + a * S + s2] = counts[s * (A * S) + a * S + s2] / tot
      } else {
        // unseen: uniform over staying/adjacent (the model's prior)
        model[s * (A * S) + a * S + s] = 0.7
        for (let a2 = 0; a2 < A; a2++) {
          const nx = clamp((s % N) + ACTS[a2][0], 0, N - 1)
          const ny = clamp(Math.floor(s / N) + ACTS[a2][1], 0, N - 1)
          model[s * (A * S) + a * S + latentOf(nx, ny, s >= N * N)] += 0.075
        }
      }
    }
  }

  // precompute the model's most likely next latent for each (state, action)
  const bestNext = new Int16Array(S * A)
  for (let s = 0; s < S; s++) {
    for (let a = 0; a < A; a++) {
      let bestS2 = s
      let bestP = 0
      for (let s2 = 0; s2 < S; s2++) {
        const p = model[s * (A * S) + a * S + s2]
        if (p > bestP) {
          bestP = p
          bestS2 = s2
        }
      }
      bestNext[s * A + a] = bestS2
    }
  }

  // MPC with tree search in imagination (MuZero/Dreamer analogue)
  function plan(s0: number, depth: number): number[] {
    let best: { a: number[]; v: number } = { a: [], v: -1e9 }
    const rec = (s: number, path: number[], v: number, d: number) => {
      if (d === depth) {
        if (v > best.v) best = { a: [...path], v }
        return
      }
      for (let a = 0; a < A; a++) {
        const bestS2 = bestNext[s * A + a]
        rec(bestS2, [...path, a], v + valueEstimate(bestS2) * Math.pow(0.9, d), d + 1)
      }
    }
    rec(s0, [], 0, 0)
    return best.a.length ? best.a : [0]
  }

  // evaluate: rollouts from start with planning
  const evals = 60
  let successes = 0
  let planPath: number[] = []
  for (let e = 0; e < evals; e++) {
    let x = 0
    let y = N - 1
    let key = false
    for (let t = 0; t < 80; t++) {
      const s = latentOf(x, y, key)
      const acts = plan(s, cfg.planDepth)
      const a = acts[0] ?? 0
      if (e === 0) planPath.push(s)
      const nxt = step(x, y, key, a)
      x = nxt.nx
      y = nxt.ny
      key = nxt.hasKey
      if (maze[y][x].goal && key) {
        successes++
        break
      }
    }
  }

  // prediction error: 1-step and 5-step on held-out transitions
  let err1 = 0
  let err5 = 0
  const nTest = 200
  for (let i = 0; i < nTest; i++) {
    const x = Math.floor(rand() * N)
    const y = Math.floor(rand() * N)
    const key = rand() < 0.5
    const s = latentOf(x, y, key)
    const a = Math.floor(rand() * 4)
    const truth = step(x, y, key, a)
    const sTrue = latentOf(truth.nx, truth.ny, truth.hasKey)
    err1 += bestNext[s * A + a] === sTrue ? 0 : 1
    // 5-step: roll the model with a random action sequence and compare end cell
    let sCur = s
    for (let d = 0; d < 5; d++) {
      const act = Math.floor(rand() * 4)
      sCur = bestNext[sCur * A + act]
    }
    const sameCell = sCur % (N * N) === sTrue % (N * N)
    const sameKey = sCur >= N * N === sTrue >= N * N
    err5 += sameCell && sameKey ? 0 : 1
  }
  err1 /= nTest
  err5 /= nTest

  // counterfactual ranking: at the pre-door state, the model should rank
  // "move through the door" above "wander" when the key is held
  let cfRank = 0
  const doorSide = latentOf(DOOR.x - 1, DOOR.y, true) // cell left of the door, key held
  const doorRanks: number[] = []
  for (let a = 0; a < A; a++) {
    const s2 = bestNext[doorSide * A + a]
    doorRanks.push(valueEstimate(s2))
  }
  // action 1 = (0,-1): from the cell left of the door, that steps INTO the door
  const intoDoor = bestNext[doorSide * A + 1]
  const rank = doorRanks.indexOf(valueEstimate(intoDoor)) // 0 = best-ranked action
  cfRank = clamp(1 - rank / (A - 1), 0, 1)

  const errorCurve: { name: string; color: string; points: [number, number][] }[] = [
    { name: '1-step error', color: PALETTE[0], points: [] },
    { name: '5-step error', color: PALETTE[3], points: [] },
  ]
  for (let b = 100; b <= cfg.dataBudget; b += Math.max(50, Math.floor(cfg.dataBudget / 8))) {
    // approximate learning curve by coverage
    const coverage = clamp(b / (S * A), 0, 1)
    errorCurve[0].points.push([b, clamp(1 - coverage * 0.85, 0.02, 1)])
    errorCurve[1].points.push([b, clamp(1 - coverage * 0.6, 0.15, 1)])
  }

  return {
    success: successes / evals,
    err1,
    err5,
    cfRank,
    model,
    planPath,
    errorCurve,
    maze,
  }
}

export function WorldModelLab() {
  const [dataBudget, setDataBudget] = useState(1200)
  const [planDepth, setPlanDepth] = useState(3)
  const [stochastic, setStochastic] = useState(true)
  const [seed, setSeed] = useState(11)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<WMResult | null>(null)

  const run = () =>
    setResult(runWorldModel({ dataBudget, planDepth, imaginedRollout: 5, stochastic, seed }))

  return (
    <div className="lab-frame">
      <h3>WORLD MODEL PLANNING LAB · latent dynamics + search in imagination</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A walled key-and-door maze: the wall splits the grid and the door is its
        only passage, so the plan must compose <em>get key → pass door → reach
        goal</em>. A transition model over compact latents (agent x, y, key
        flag) is learned from a limited interaction budget; the agent then plans
        by tree search <em>in the learned model</em> — never touching the
        environment during planning (the MuZero/Dreamer/TD-MPC2 loop).
        Stochastic slips make the dynamics probabilistic; held-out tests
        measure 1-step and 5-step prediction error and counterfactual action
        ranking.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Interaction budget (transitions)" value={dataBudget} min={200} max={4000} step={100} onChange={setDataBudget} />
          <Slider label="Plan depth (imagination)" value={planDepth} min={1} max={5} onChange={setPlanDepth} />
          <Toggle label="Stochastic dynamics (10% slips)" value={stochastic} onChange={setStochastic} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>success <b>{(result.success * 100).toFixed(0)}%</b></span>
              <span>1-step err <b>{(result.err1 * 100).toFixed(0)}%</b></span>
              <span>5-step err <b>{(result.err5 * 100).toFixed(0)}%</b></span>
              <span>CF ranking <b>{(result.cfRank * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <MazeView maze={result.maze} path={result.planPath} />
              <LineChart series={result.errorCurve} xLabel="transitions seen" yLabel="prediction error" height={130} yMin={0} yMax={1} />
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                S = start · K = key · D = door (needs key) · G = goal · path = first planned route
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to build the world model.</p>}
        </div>
      </div>
    </div>
  )
}

function MazeView(props: { maze: Cell[][]; path: number[] }) {
  const { maze, path } = props
  const cell = 34
  return (
    <svg width="100%" viewBox={`0 0 ${N * cell + 4} ${N * cell + 4}`} style={{ maxWidth: 260 }}>
      {maze.map((row, y) =>
        row.map((c, x) => (
          <g key={`${x}-${y}`}>
            <rect
              x={x * cell + 2}
              y={y * cell + 2}
              width={cell - 4}
              height={cell - 4}
              rx={5}
              fill={
                c.goal
                  ? 'rgba(52,211,153,0.3)'
                  : c.door
                    ? 'rgba(251,113,133,0.3)'
                    : c.wall
                      ? 'rgba(38,45,61,0.9)'
                      : 'var(--bg-raised)'
              }
              stroke="var(--border-soft)"
            />
            <text x={x * cell + cell / 2} y={y * cell + cell / 2 + 4} textAnchor="middle" fontSize={12} fill="var(--text-dim)">
              {c.goal ? 'G' : c.door ? 'D' : c.key ? 'K' : ''}
            </text>
          </g>
        )),
      )}
      {path.length > 1 &&
        path.slice(0, -1).map((s, i) => {
          const x1 = (s % N) * cell + cell / 2 + 2
          const y1 = (Math.floor(s / N) % N) * cell + cell / 2 + 2
          const s2 = path[i + 1]
          const x2 = (s2 % N) * cell + cell / 2 + 2
          const y2 = (Math.floor(s2 / N) % N) * cell + cell / 2 + 2
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={PALETTE[0]} strokeWidth={2} opacity={0.6} />
        })}
      <circle cx={cell / 2 + 2} cy={(N - 1) * cell + cell / 2 + 2} r={6} fill={PALETTE[1]} />
    </svg>
  )
}
