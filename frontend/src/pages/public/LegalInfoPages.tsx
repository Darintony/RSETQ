import React from 'react';
import { Card } from '../../components/ui/Primitives';

export const AboutPage: React.FC = () => (
  <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
    <Card className="p-8 space-y-4">
      <h1 className="text-3xl font-bold text-slate-900">About RSETQ</h1>
      <p className="text-slate-600 leading-relaxed">
        <strong>RSETQ (Print smarter. Skip the queue.)</strong> is an intelligent campus printing and queue optimization
        platform designed for Rajagiri School of Engineering &amp; Technology (RSET) students, faculty, and campus print
        shops.
      </p>
      <p className="text-slate-600 leading-relaxed">
        By uniting online orders, walk-in customers, and collaborative class batch printing into a single
        Aging-Based Shortest Job First (SJF) multi-printer scheduler, RSETQ eliminates corridor congestion, prevents
        large-order starvation, and protects sensitive academic documents with AES-256-GCM encryption and automatic
        post-print deletion.
      </p>
    </Card>
  </div>
);

export const PrivacyPage: React.FC = () => (
  <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
    <Card className="p-8 space-y-4 text-sm text-slate-600 leading-relaxed">
      <h1 className="text-2xl font-bold text-slate-900">Document Privacy &amp; Data Protection Policy</h1>
      <p>
        <strong>1. Encryption at Rest:</strong> Every uploaded PDF is encrypted using AES-256-GCM with unique random
        nonces inside private storage. No uploaded document is accessible via public URLs.
      </p>
      <p>
        <strong>2. Automatic Document Deletion:</strong> Once an order completes printing (or is cancelled, rejected, or
        expired), the encrypted document file is purged from storage while retaining only non-sensitive transaction
        metadata for receipts and analytics.
      </p>
      <p>
        <strong>3. Confidential Print Mode:</strong> Students can mark documents confidential so printing is held until
        they verify their release PIN or QR token at the shop counter (staff-assisted release).
      </p>
      <p>
        <strong>4. Anonymous Queue Display:</strong> Unified shop queues display opaque order tokens rather than
        personal student names or filenames.
      </p>
    </Card>
  </div>
);

export const TermsPage: React.FC = () => (
  <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
    <Card className="p-8 space-y-4 text-sm text-slate-600 leading-relaxed">
      <h1 className="text-2xl font-bold text-slate-900">Terms &amp; Conditions</h1>
      <p>
        <strong>1. Estimates:</strong> Queue completion times (ETAs) are dynamic workload-based estimates and not
        guaranteed SLAs during hardware maintenance or peak rush periods.
      </p>
      <p>
        <strong>2. Acceptable Documents:</strong> Users must upload only valid, non-password-protected PDF files they are
        authorized to print.
      </p>
      <p>
        <strong>3. Collection &amp; Expiry:</strong> Orders not collected within the configured shop retention window
        may expire and have their associated print files deleted.
      </p>
    </Card>
  </div>
);
