import {createRoot} from 'react-dom/client';
import App from './App';
import Terms from './Terms';
import './index.css';
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();window.installPrompt=e});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js');
createRoot(document.getElementById('root')).render(location.hash==='#terms'?<Terms/>:<App/>);
