import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import Admin from './Admin.jsx';
import './style.css';

class Catch extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    return this.state.error
      ? <pre style={{ padding: 20, whiteSpace: 'pre-wrap', color: 'red' }}>{String(this.state.error.stack)}</pre>
      : this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <Catch>{window.location.search.includes('admin') ? <Admin /> : <App />}</Catch>
);
