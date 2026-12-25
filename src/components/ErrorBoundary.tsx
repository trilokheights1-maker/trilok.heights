import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Application error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FCFCFB] dark:bg-[#090D16] p-6 text-[#0F172A] dark:text-[#F8FAFC]">
          <div className="max-w-md w-full border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-8 text-center">
            <AlertTriangle className="w-8 h-8 mx-auto text-[#A87E2D] dark:text-[#D9B86A]" />
            <h1 className="mt-4 font-display text-3xl font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
              We encountered an unexpected interruption while loading this page. Please refresh to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
