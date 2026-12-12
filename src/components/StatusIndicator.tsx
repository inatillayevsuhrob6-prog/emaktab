import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  PowerOff,
  XCircle,
} from 'lucide-react';
import type { RunStatus, SessionStatus } from '../types/nexus.ts';

interface StatusIndicatorProps {
  status: SessionStatus | RunStatus | string;
  label: string;
}

export function StatusIndicator({ status, label }: StatusIndicatorProps) {
  let colorClass = 'text-slate-400';
  let Icon = PowerOff;
  let spin = false;

  switch (status) {
    case 'connected':
    case 'completed':
    case 'success':
      colorClass = 'text-emerald-400';
      Icon = CheckCircle2;
      break;
    case 'connecting':
    case 'planning':
    case 'running':
      colorClass = 'text-blue-400';
      Icon = Loader2;
      spin = true;
      break;
    case 'requires_action':
    case 'awaiting_confirmation':
    case 'warning':
      colorClass = 'text-amber-400';
      Icon = AlertTriangle;
      break;
    case 'paused':
    case 'stopped':
      colorClass = 'text-violet-400';
      Icon = PauseCircle;
      break;
    case 'error':
    case 'failed':
      colorClass = 'text-rose-400';
      Icon = XCircle;
      break;
    case 'pending':
      colorClass = 'text-slate-400';
      Icon = Clock;
      break;
    default:
      colorClass = 'text-slate-400';
      Icon = PowerOff;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${colorClass}`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} />
      <span>{label}</span>
    </span>
  );
}
