import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { TRUST_TRAP_CHAT_IDS, trustTrapChatIdSchema } from '@shieldarc/shared';
import { ChatScreen } from '@/components/arcade/ChatScreen';

export function generateStaticParams() {
  return TRUST_TRAP_CHAT_IDS.map((chatId) => ({ chatId }));
}

// params are read inside <Suspense> so the navigation can show the stage shell at once (Next 16 cacheComponents).
async function Chat({ params }: { params: Promise<{ chatId: string }> }) {
  const id = trustTrapChatIdSchema.safeParse((await params).chatId);
  if (!id.success) notFound();
  return <ChatScreen key={id.data} chatId={id.data} />;
}

export default function Page({ params }: { params: Promise<{ chatId: string }> }) {
  return (
    <Suspense fallback={null}>
      <Chat params={params} />
    </Suspense>
  );
}
