import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Chart UI error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white text-[#0B0D0C] flex items-center justify-center p-6">
          <div className="max-w-md w-full border border-[#0B0D0C] p-6 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#CE1126]">
              PNG TOP 20 MUSIC CHART
            </p>
            <h1 className="font-display text-3xl font-bold text-[#0B0D0C]">
              Unable to Display Chart
            </h1>
            <p className="text-sm text-neutral-700 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#007A33] text-white text-sm font-bold hover:bg-[#006228] transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
