import React from 'react';
import { HashRouter as Router, Routes, Route } from 'react-router-dom';
import MainPage from './pages/MainPage';
import LayoutPage from './pages/LayoutPage';
import { ToastViewport } from './components/Toast';

// Simple Error Boundary
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("React Error Boundary Caught:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="min-h-screen bg-paper p-10 text-ink">
          <h1 className="text-[28px] font-extrabold tracking-tight">화면을 불러오는 중 오류가 발생했어요.</h1>
          <p className="mt-1 text-[14px] text-ink-2">새로고침해도 같으면 아래 내용을 알려 주세요.</p>
          <pre className="mt-4 max-w-3xl overflow-auto rounded-[16px] bg-surface p-4 shadow-card text-[13px] text-danger">
            {this.state.error?.toString()}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn btn-primary btn-md mt-4"
          >
            새로고침
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <Router>
        <Routes>
          <Route path="/" element={<MainPage />} />
          <Route path="/layout" element={<LayoutPage />} />
        </Routes>
      </Router>
      <ToastViewport />
    </ErrorBoundary>
  );
}
