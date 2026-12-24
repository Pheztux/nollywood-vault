import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import Admin from './Admin.jsx';
import Landing from './Landing.jsx';
import './style.css';
import './refinements.css';

class Catch extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error
      ? (
        <pre style={{
          padding: 20,
          whiteSpace: 'pre-wrap',
          color: 'red'
        }}>
          {String(this.state.error.stack)}
        </pre>
      )
      : this.props.children;
  }
}

const params = new URLSearchParams(
  window.location.search
);

const Screen = params.has('admin')
  ? Admin
  : params.has('browse')
    ? App
    : Landing;

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <Catch>
    <Screen />
  </Catch>
);
