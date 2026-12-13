import { useEffect } from 'react';
export function App() {
  useEffect(() => { window.location.replace('/legacy/login.html'); }, []);
  return null;
}
