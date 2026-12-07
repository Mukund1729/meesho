import { Component } from 'react';
import { JobProvider } from './context/JobContext.jsx';
import { Shell } from './components/Shell.jsx';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <main className="mx-auto max-w-lg px-6 py-16">
          <h1 className="text-2xl font-semibold">The sorter hit an unexpected error</h1>
          <p className="mt-3 text-sm text-stone-600">{this.state.error.message}</p>
          <button className="btn btn-primary mt-6" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <JobProvider>
        <Shell />
      </JobProvider>
    </ErrorBoundary>
  );
}
