import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/lora'
import './style.css'
import Trip from './Trip'
createRoot(document.getElementById('root')!).render(<Trip />)
