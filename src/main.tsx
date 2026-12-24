import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/instrument-sans'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyScheme } from './lib/theme'
import './styles.css'

applyScheme(document.documentElement.dataset.scheme ?? 'harbour')
createRoot(document.getElementById('root')!).render(<App />)
