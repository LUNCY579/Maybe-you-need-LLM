import { useEffect } from 'react'
import { Navigate, Route, Routes, Link, useLocation } from 'react-router-dom'
import HomePage from './pages/HomePage'
import PapersPage from './pages/PapersPage'
import PaperPage from './pages/PaperPage'
import CategoriesPage from './pages/CategoriesPage'
import MissingPage from './pages/MissingPage'
import RoadmapPage from './pages/RoadmapPage'
import MethodPage from './pages/MethodPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Nav() {
  const loc = useLocation()
  const cls = (to: string) => (loc.pathname.startsWith(to) ? 'active' : '')
  return (
    <header className="site-header">
      <Link to="/" className="brand">
        decision-world-lab <span>· paper atlas</span>
      </Link>
      <nav className="site-nav">
        <Link to="/" className={cls('/') || (loc.pathname === '/' ? 'active' : '')}>
          Iceberg
        </Link>
        <Link to="/papers" className={cls('/papers')}>
          Papers
        </Link>
        <Link to="/categories" className={cls('/categories')}>
          Note index
        </Link>
        <Link to="/missing" className={cls('/missing')}>
          Critical Missing
        </Link>
        <Link to="/roadmap" className={cls('/roadmap')}>
          Roadmap
        </Link>
        <Link to="/method" className={cls('/method')}>
          Method &amp; Evidence
        </Link>
      </nav>
    </header>
  )
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Nav />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/papers" element={<PapersPage />} />
        <Route path="/papers/:slug" element={<PaperPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/missing" element={<MissingPage />} />
        <Route path="/roadmap" element={<RoadmapPage />} />
        <Route path="/method" element={<MethodPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
