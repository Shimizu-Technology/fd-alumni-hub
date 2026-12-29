import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { SeoManager } from './components/SeoManager'
import { PostHogPageView, PostHogProvider } from './providers/PostHogProvider'
import { initializeMonitoring } from './lib/monitoring'
import { WORKER_URL } from './lib/savedCopy'
import './styles/fonts.css'
import './styles.css'
import './styles/jungle-arena.css'
import './styles/public.css'

initializeMonitoring()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PostHogProvider>
      <BrowserRouter>
        <SeoManager />
        <PostHogPageView />
        <App />
      </BrowserRouter>
    </PostHogProvider>
  </React.StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(WORKER_URL).catch(() => undefined)
  })
}
