'use client';
import type { PermissionRequest } from '@shieldarc/shared';
import { RequestCard } from './RequestCard';

/** The Ask-Permission queue: the same live card as the Control Room (approve / deny go through the backend). */
export function PermissionQueue({ requests, judge }: { requests: PermissionRequest[]; judge: boolean }) {
  return <RequestCard requests={requests} judge={judge} />;
}
