import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import Admin from './Admin.jsx';
import './style.css';

const Page = window.location.search.includes('admin') ? Admin : App;
ReactDOM.createRoot(document.getElementById('root')).render(<Page />);
