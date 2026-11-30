import { StrictMode, Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMsg: '' }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || String(error) }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', color: '#fff', textAlign: 'center', background: '#0d071a' }}>
          <h2 style={{ marginBottom: '0.5rem' }}>Ocurrió un error inesperado</h2>
          <p style={{ color: '#c4b5fd', fontSize: '0.9rem', maxWidth: '480px', marginBottom: '1.25rem' }}>{this.state.errorMsg}</p>
          <button
            type="button"
            onClick={() => {
              try { localStorage.clear() } catch {}
              window.location.reload()
            }}
            style={{ padding: '0.7rem 1.4rem', borderRadius: '999px', border: 'none', background: '#9333ea', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            Recargar aplicación
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
