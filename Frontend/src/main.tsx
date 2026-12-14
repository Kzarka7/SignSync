import React from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import App from './App'
import { liveConversation, recoverUnsavedConversation } from './services/liveConversation'
import { saveSessionSynced } from './services/historySync'
import './styles/tokens.css'
import './styles/globals.css'

// A Live conversation the last tab never saved (closed or crashed) goes to History now.
recoverUnsavedConversation(liveConversation, saveSessionSynced)

// A data router (App keeps its own <Routes>) so Live can ask before the staff leaves (useBlocker).
const router = createBrowserRouter([{ path: '*', element: <App /> }])

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
