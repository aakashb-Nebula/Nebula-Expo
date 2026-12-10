import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';

// each device loads only its own application (a phone never downloads the film engine, a display PC never the admin)
const App = lazy(() => import('./App').then((m) => ({ default: m.App })));
const DisplayScreen = lazy(() => import('./multiscreen/DisplayScreen').then((m) => ({ default: m.DisplayScreen })));
const EmployeeApp = lazy(() => import('./multiscreen/EmployeeApp').then((m) => ({ default: m.EmployeeApp })));
const RobotPanel = lazy(() => import('./multiscreen/tunnel/RobotPanel').then((m) => ({ default: m.RobotPanel })));
const AudioRoutingPanel = lazy(() => import('./multiscreen/AudioRoutingPanel').then((m) => ({ default: m.AudioRoutingPanel })));
const SequencePanel = lazy(() => import('./multiscreen/tunnel/SequencePanel').then((m) => ({ default: m.SequencePanel })));
const AdminApp = lazy(() => import('./multiscreen/AdminApp').then((m) => ({ default: m.AdminApp })));
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/dm-mono/400.css';
import '@fontsource/dm-mono/500.css';
import './index.css';

// Exhibition (one laptop, six display PCs, employee phones):
//   /                       the visitor application on the laptop: identification, Welcome, Phase 0, then back to
//                           identification (Phases 1-6 and the contact form continue on the display PCs)
//   /controller             the admin application (monitoring and overrides only; it never identifies visitors)
//   /employee               employees' phones
//   /robots                 the robot panel on the laptop (IO map, Stop all, Start phone server; asks for the PIN)
//   /sequence               the five-robot sequence dashboard on the laptop (same PIN as /robots)
//   /audio                  which speaker each display plays through (Speaker A / Speaker B / TV), with test sounds
//   /display/phase-1 ... 6  the six display PCs (PC k = Phase k; Phases 1-5 on robots M2-M6, Phase 6 no robot)
//   /display/phase-0        TV 1 (its own PC): the visitor's Welcome + Phase 0, in step with the laptop
//   /display/steady         the steady robot M1's screen: only the ball game or the effica / nebula letters
//   (Phase 6 = TV 2 on its own PC: /display/phase-6)
//   /kiosk                  the original single-screen kiosk (whole film and feedback on one screen), unchanged
const path = window.location.pathname.replace(/\/+$/, '');
const display = path.match(/^\/display\/([\w-]+)$/);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#0d0b0d' }} />}>
    {display ? (
      <DisplayScreen screen={display[1]} />
    ) : path === '/employee' ? (
      <EmployeeApp />
    ) : path === '/robots' ? (
      <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey">
        <div className="max-w-2xl mx-auto p-4 space-y-4">
          <h1 className="text-xl font-bold text-white">Robot panel</h1>
          <RobotPanel />
        </div>
      </div>
    ) : path === '/sequence' ? (
      <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey">
        <div className="max-w-4xl mx-auto p-4 space-y-4">
          <h1 className="text-xl font-bold text-white">Five-robot sequence</h1>
          <SequencePanel />
        </div>
      </div>
    ) : path === '/audio' ? (
      <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey">
        <div className="max-w-4xl mx-auto p-4 space-y-4">
          <h1 className="text-xl font-bold text-white">Audio routing</h1>
          <AudioRoutingPanel />
        </div>
      </div>
    ) : path === '/controller' || path.startsWith('/controller/') ? (
      <AdminApp />
    ) : (
      <App multiScreen={path !== '/kiosk'} />
    )}
    </Suspense>
  </React.StrictMode>
);
