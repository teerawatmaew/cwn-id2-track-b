import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { homePath } from '@/lib/access';
import LogoutButton from '@/components/LogoutButton';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'StormEye', description: 'ระบบประเมินความเสียหายจากพายุ' };

const NAV: Record<string, { href: string; label: string }[]> = {
  staff: [
    { href: '/submit', label: 'ส่งงาน' },
    { href: '/results', label: 'ผลการประเมิน' },
  ],
  reviewer: [
    { href: '/results', label: 'ผลการประเมิน' },
    { href: '/report', label: 'รายงาน' },
  ],
  admin: [{ href: '/telemetry', label: 'สถานะระบบ' }],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  let user = null;
  try {
    user = await currentUser();
  } catch {
    user = null;
  }
  const stamp = {
    tag: process.env.STUDENT_TAG || 'hw-2b-unset',
    mode: process.env.AI_MODE || 'mock',
    commit: (process.env.GIT_COMMIT || process.env.COMMIT_SHA || process.env.SOURCE_COMMIT || 'dev').slice(0, 7),
    vast: process.env.VAST_INSTANCE_ID || '',
    utc: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
  };
  return (
    <html lang="th">
      <body>
        <header className="top">
          <Link href={user ? homePath(user.role) : '/login'} className="brand">
            <Image src="/logo.png" alt="StormEye" width={36} height={36} priority />
            <span>StormEye</span>
          </Link>
          <nav>
            {(user ? NAV[user.role] ?? [] : []).map((n) => (
              <Link key={n.href} href={n.href}>
                {n.label}
              </Link>
            ))}
          </nav>
          {user && (
            <div className="who">
              <span data-testid="current-user">
                {user.username} ({user.role}
                {user.unit_code ? ` · ${user.unit_code}` : ''})
              </span>
              <LogoutButton />
            </div>
          )}
        </header>
        <main>{children}</main>
        <footer
          className={stamp.mode === 'gpu' ? 'stamp-sticky' : undefined}
          data-testid="build-stamp"
          data-tag={stamp.tag}
          data-ai-mode={stamp.mode}
          data-commit={stamp.commit}
          data-vast-instance-id={stamp.vast}
          data-utc={stamp.utc}
        >
          {stamp.tag} · AI_MODE={stamp.mode} · commit {stamp.commit}
          {stamp.mode === 'gpu' ? ` · instance ${stamp.vast || '-'}` : ''} · {stamp.utc}
        </footer>
      </body>
    </html>
  );
}
