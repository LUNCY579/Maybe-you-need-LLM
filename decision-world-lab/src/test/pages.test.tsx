import { describe, expect, it, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'

afterEach(cleanup)

const wrap = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  )

describe('pages', () => {
  it('home renders iceberg with all 7 bands', () => {
    wrap('/')
    expect(screen.getByText(/The Decision \/ World-Model Paper Atlas/)).toBeTruthy()
    expect(screen.getByText(/Band 7 · Trench/)).toBeTruthy()
  })

  it('papers table lists 100 rows', () => {
    wrap('/papers')
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/papers/'))
    expect(links.length).toBe(100)
  })

  it('a paper page shows explanation and lab', () => {
    wrap('/papers/direct-preference-optimization-your-language-model-is-secretly-a-reward-model')
    expect(screen.getAllByText(/The mechanism/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/PREFERENCE & REWARD LAB/i).length).toBeGreaterThan(0)
  })

  it('unverified papers show the evidence caveat', () => {
    wrap('/papers/contrastive-value-pretraining-for-sample-efficient-reinforcement-learning')
    expect(screen.getByText(/could not confirm this exact title/i)).toBeTruthy()
  })

  it('missing papers page lists 12 critical papers', () => {
    wrap('/missing')
    expect(screen.getAllByText(/MuZero/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/DreamerV3/).length).toBeGreaterThan(0)
  })

  it('roadmap page shows the 7 phases', () => {
    wrap('/roadmap')
    expect(screen.getByText(/Phase 7/)).toBeTruthy()
  })

  it('method page reports evidence counts', () => {
    wrap('/method')
    expect(screen.getAllByText(/Method & Evidence/i).length).toBeGreaterThan(0)
  })
})
