import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { reportClientError } from '../lib/aiTelemetry';
import { extractReadableErrorMessage } from '../lib/api';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractReadableErrorMessage(
        error,
        'An unexpected security or rendering error occurred.'
      ),
    };
  }

  componentDidCatch(error: Error): void {
    reportClientError(
      'ui_boundary',
      'ui',
      error?.message || 'React UI ErrorBoundary triggered',
      error
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#06070B] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-red-500/35 bg-[#0D1017] p-6 text-center space-y-4">
            <ShieldAlert className="h-10 w-10 text-red-400 mx-auto" />
            <h1 className="font-display text-2xl font-bold text-white">Security Boundary Alert</h1>
            <p className="text-xs text-slate-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-[#06070B] bg-[#00D4FF] rounded-md"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
