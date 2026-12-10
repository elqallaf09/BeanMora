import { Component, type ReactNode } from 'react';
import { View } from './native';
import { Txt, colors } from './ui';

/** Keeps a failing part of a screen (a native recorder or player that the
 * device refuses to create) from closing the whole app: the part is replaced
 * by `fallback` and the rest of the screen keeps working. */
export class CrashGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean; detail: string }> {
  state = { failed: false, detail: '' };
  static getDerivedStateFromError(error: unknown) { return { failed: true, detail: error instanceof Error ? error.message.slice(0, 160) : '' }; }
  componentDidCatch(error: unknown) { console.warn('CrashGuard', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    // The short technical reason helps us fix it from a screenshot.
    return <View style={{ gap: 4 }}>{this.props.fallback}{this.state.detail ? <Txt style={{ fontSize: 11, color: colors.muted }}>{this.state.detail}</Txt> : null}</View>;
  }
}
