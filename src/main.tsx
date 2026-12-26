import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/yeseva-one'
import '@fontsource-variable/figtree'
import './index.css'
import App from './App'
import { ShopProvider } from './lib/shop'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ShopProvider><App /></ShopProvider>
    </BrowserRouter>
  </StrictMode>,
)
