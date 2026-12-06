import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Admin from './components/Admin.jsx'
import App from './App.jsx'
import { installDevtoolsGuard } from './devtoolsGuard.js'
import './style.css'

const adminPath = window.location.pathname.replace(/\/+$/, '')
const isAdmin = adminPath === '/admin' || adminPath.startsWith('/admin/')

installDevtoolsGuard()

createRoot(document.getElementById('root')).render(
  <StrictMode>{isAdmin ? <Admin /> : <App />}</StrictMode>,
)
