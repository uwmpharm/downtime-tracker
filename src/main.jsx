import React from 'react';
import { createRoot } from 'react-dom/client';
import PharmacyDowntimeTracker from './PharmacyDowntimeTracker.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <PharmacyDowntimeTracker />
  </React.StrictMode>
);
