import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource/zen-kaku-gothic-new/latin-400.css'
import '@fontsource/zen-kaku-gothic-new/latin-700.css'
import '../../src/styles/base.css'
import './clips.css'
import { Logo } from '../../src/components/Logo'
import { Panels } from '../../src/components/Panels'
import { ClipPlayer } from './ClipPlayer'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="glass" aria-hidden="true" />
    <header className="bar is-solid">
      <span className="bar__logo">
        <Logo light={2} />
      </span>
      <p className="trial">Trial page. Your website hasn’t changed.</p>
    </header>
    <main className="evening">
      <ClipPlayer />
    </main>
    <Panels />
  </StrictMode>,
)
