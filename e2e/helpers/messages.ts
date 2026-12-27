import type { Page, Route } from '@playwright/test';

import type { Message, MessageThread, MessagingUser } from '@/api/messages';

import { ensureAuthedStorageFallback, mockFakeAuthApis } from './auth';
import { gotoWithRetry, preacceptCookies } from './navigation';

export const MOCK_CURRENT_USER_ID = 1;

export const MOCK_USERS: MessagingUser[] = [
  { id: 2, user: 2, first_name: 'Алексей', last_name: 'Петров', avatar: null },
  { id: 3, user: 3, first_name: 'Мария', last_name: 'Иванова', avatar: null },
  { id: 4, user: 4, first_name: 'Дмитрий', last_name: 'Сидоров', avatar: null },
  { id: 5, user: 5, first_name: 'Елена', last_name: 'Козлова', avatar: null },
];

const USER_NAMES = new Map([
  [2, 'Алексей Петров'],
  [3, 'Мария Иванова'],
  [4, 'Дмитрий Сидоров'],
  [5, 'Елена Козлова'],
]);

export function createMockThreads(unreadCounts: number[] = [0, 0, 0]): MessageThread[] {
  return [2, 3, 4].map((participantId, index) => ({
    id: 10 + index,
    participants: [MOCK_CURRENT_USER_ID, participantId],
    trip_id: null,
    participant_previews: [
      {
        id: participantId,
        display_name: USER_NAMES.get(participantId) ?? `User ${participantId}`,
        avatar_url: null,
        username: null,
        is_deleted: false,
      },
    ],
    created_at: `2026-01-${15 - index * 5}T10:00:00Z`,
    last_message_created_at:
      index === 0 ? new Date().toISOString() : `2026-02-0${7 - index}T14:30:00Z`,
    unread_count: unreadCounts[index] ?? 0,
  }));
}

export const MOCK_MESSAGES: Message[] = [
  {
    id: 100,
    thread: 10,
    sender: 2,
    text: 'Привет! Как добраться до озера?',
    created_at: new Date().toISOString(),
  },
  {
    id: 99,
    thread: 10,
    sender: 1,
    text: 'Лучше всего на машине, около 2 часов от Минска',
    created_at: new Date(Date.now() - 60_000).toISOString(),
  },
];

type MessagingMockOptions = {
  threads?: MessageThread[];
  users?: MessagingUser[];
  messages?: Message[];
  deleteThreadStatus?: number;
  deferThreadDelete?: boolean;
};

export type MessagingMockTracker = {
  markReadThreadIds: number[];
  sentPayloads: Array<{ participants?: number[]; text?: string }>;
  deletedThreadIds: number[];
  folderReads: Array<{ folder: string; owner: string | undefined }>;
  archiveChanges: Array<{ threadId: number; archived: boolean; owner: string }>;
  releaseThreadDelete: () => void;
};

async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

export async function installMessagingMocks(
  page: Page,
  options: MessagingMockOptions = {},
): Promise<MessagingMockTracker> {
  let threads = options.threads ?? createMockThreads();
  const archivedThreads = new Set<number>();
  const users = options.users ?? MOCK_USERS;
  const messages = options.messages ?? MOCK_MESSAGES;
  let releaseThreadDelete: (() => void) | null = null;
  const tracker: MessagingMockTracker = {
    markReadThreadIds: [],
    sentPayloads: [],
    deletedThreadIds: [],
    folderReads: [],
    archiveChanges: [],
    releaseThreadDelete: () => releaseThreadDelete?.(),
  };

  await page.route('**/api/message-threads/*/mark-read/**', async (route) => {
    const match = new URL(route.request().url()).pathname.match(/message-threads\/(\d+)\/mark-read/);
    const threadId = Number(match?.[1]);
    tracker.markReadThreadIds.push(threadId);
    await fulfillJson(route, { thread_id: threadId, last_read_message_id: 100, unread_count: 0 });
  });

  await page.route('**/api/message-threads/available-users/**', (route) =>
    fulfillJson(route, users),
  );

  await page.route('**/api/message-threads/thread-by-user/**', (route) => {
    const userId = Number(new URL(route.request().url()).searchParams.get('user_id'));
    return fulfillJson(route, { thread_id: userId === 2 ? 10 : null });
  });

  const scopedHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Authorization, Cookie, X-MeTravel-Expected-Owner' };
  await page.route(url => url.pathname === '/api/message-threads/', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') return route.fallback();
    const folders = new URL(request.url()).searchParams.getAll('folder');
    if (folders.length === 0) return fulfillJson(route, threads); // unchanged legacy list
    const owner = request.headers()['x-metravel-expected-owner'];
    const folder = folders[0];
    tracker.folderReads.push({ folder, owner });
    if (owner !== String(MOCK_CURRENT_USER_ID)) {
      return route.fulfill({ status: 409, headers: scopedHeaders, json: { code: 'session_owner_mismatch' } });
    }
    if (folders.length !== 1 || (folder !== 'inbox' && folder !== 'archive')) {
      return route.fulfill({ status: 400, headers: scopedHeaders, json: { detail: 'Invalid folder' } });
    }
    return route.fulfill({ headers: scopedHeaders, json: threads.filter(thread =>
      thread.participants.includes(MOCK_CURRENT_USER_ID) && (folder === 'archive'
        ? thread.trip_id === null && archivedThreads.has(thread.id)
        : !archivedThreads.has(thread.id) || thread.trip_id != null)) });
  });

  await page.route(url => /^\/api\/message-threads\/\d+\/archive\/$/.test(url.pathname), (route) => {
    const request = route.request();
    if (request.method() !== 'PUT') return route.fulfill({ status: 405, headers: scopedHeaders, json: { detail: 'Method not allowed' } });
    const owner = request.headers()['x-metravel-expected-owner'];
    if (owner !== String(MOCK_CURRENT_USER_ID)) {
      return route.fulfill({ status: 409, headers: scopedHeaders, json: { code: 'session_owner_mismatch' } });
    }
    const threadId = Number(new URL(request.url()).pathname.match(/message-threads\/(\d+)\/archive/)?.[1]);
    const payload = request.postDataJSON();
    if (typeof payload?.archived !== 'boolean') return route.fulfill({ status: 400, headers: scopedHeaders, json: { detail: 'Invalid archive request' } });
    const target = threads.find(thread => thread.id === threadId && thread.trip_id === null && thread.participants.includes(MOCK_CURRENT_USER_ID));
    if (!target) return route.fulfill({ status: 404, headers: scopedHeaders, json: { detail: 'Conversation unavailable' } });
    if (payload.archived) archivedThreads.add(threadId); else archivedThreads.delete(threadId);
    tracker.archiveChanges.push({ threadId, archived: payload.archived, owner });
    return route.fulfill({ headers: scopedHeaders, json: { archived: payload.archived } });
  });

  await page.route('**/api/message-threads/*/', async (route) => {
    const request = route.request();
    if (request.method() !== 'DELETE') {
      await route.fallback();
      return;
    }

    const match = new URL(request.url()).pathname.match(/message-threads\/(\d+)\/$/);
    const threadId = Number(match?.[1]);
    tracker.deletedThreadIds.push(threadId);

    if (options.deferThreadDelete) {
      await new Promise<void>((resolve) => {
        releaseThreadDelete = resolve;
      });
      releaseThreadDelete = null;
    }

    const status = options.deleteThreadStatus ?? 204;
    if (status >= 200 && status < 300) {
      threads = threads.filter((thread) => thread.id !== threadId);
      await route.fulfill({ status, body: '' });
      return;
    }
    await fulfillJson(route, { detail: 'Delete failed' }, status);
  });

  // Бейдж непрочитанных ходит в лёгкий счётчик (#482), а не в список тредов.
  // Зарегистрирован после `**/api/message-threads/*/`, чтобы выигрывать матч.
  await page.route('**/api/message-threads/unread-count/**', (route) =>
    fulfillJson(route, {
      count: threads.reduce((sum, thread) => sum + (thread.unread_count ?? 0), 0),
    }),
  );

  await page.route('**/api/messages/**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      const url = new URL(request.url());
      const threadId = Number(url.searchParams.get('thread_id'));
      const results = threadId === 10 ? messages : [];
      if (url.pathname.endsWith('/changes/')) {
        await fulfillJson(route, {
          messages: url.searchParams.has('cursor') ? [] : results,
          removed_ids: [], cursor: 'fixture', has_more: false,
        });
        return;
      }
      await fulfillJson(route, { count: results.length, next: null, previous: null, results });
      return;
    }
    if (request.method() === 'POST') {
      const payload = request.postDataJSON() as { participants?: number[]; text?: string };
      tracker.sentPayloads.push(payload);
      await fulfillJson(route, payload, 201);
      return;
    }
    if (request.method() === 'DELETE') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fallback();
  });

  return tracker;
}

export async function prepareAuthenticatedMessaging(
  page: Page,
  options: MessagingMockOptions = {},
): Promise<MessagingMockTracker> {
  await preacceptCookies(page);
  const tracker = await installMessagingMocks(page, options);
  await mockFakeAuthApis(page);
  await ensureAuthedStorageFallback(page);
  return tracker;
}

export async function openAuthenticatedMessages(
  page: Page,
  path = '/messages',
  options: MessagingMockOptions = {},
): Promise<MessagingMockTracker> {
  const tracker = await prepareAuthenticatedMessaging(page, options);
  await gotoWithRetry(page, path);
  return tracker;
}
