import {
    fetchMessageThreads,
    canArchiveMessageThread,
    setMessageThreadArchived,
    fetchMessages,
    fetchMessageChanges,
    fetchAvailableUsers,
    fetchThreadByUser,
    sendMessage,
    deleteMessage,
    deleteThread,
    markThreadRead,
    fetchUnreadCount,
    getMessagingUserDisplayName,
    getMessagingUserId,
    getMessagingUserSearchText,
    type MessageThread,
    type MessagingUser,
    type PaginatedMessages,
} from '@/api/messages';

// Mock the low-level dependencies used by messagingFetch
jest.mock('@/utils/fetchWithTimeout');
jest.mock('@/utils/secureStorage');
jest.mock('@/utils/csrf');

import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getSecureItem } from '@/utils/secureStorage';
import { getCsrfHeader } from '@/utils/csrf';

const mockedFetch = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;
const mockedGetSecureItem = getSecureItem as jest.MockedFunction<typeof getSecureItem>;
const mockedGetCsrfHeader = getCsrfHeader as jest.MockedFunction<typeof getCsrfHeader>;

// Helper: create a mock Response
function mockResponse(body: any, status = 200): Response {
    const text = body === null ? 'null' : JSON.stringify(body);
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: status === 200 ? 'OK' : 'Error',
        text: jest.fn().mockResolvedValue(text),
        json: jest.fn().mockResolvedValue(body),
        headers: new Headers(),
    } as unknown as Response;
}

describe('Messages API', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockedGetSecureItem.mockResolvedValue('test-token');
        mockedGetCsrfHeader.mockReturnValue({});
    });

    describe('fetchMessageThreads', () => {
        it('scoped inbox refuses owner mismatch without replay', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({code:'session_owner_mismatch'}, 409));
            await expect(fetchMessageThreads(undefined, jest.fn(), '104')).rejects.toMatchObject({status:409});
            expect(mockedFetch).toHaveBeenCalledTimes(1);
            expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/message-threads/'),
                expect.objectContaining({headers:expect.objectContaining({'X-MeTravel-Expected-Owner':'104'})}),
                expect.any(Number), {retry:false});
        });

        it('retains own/other/deleted/null/absent preview fields from JSON (#2266)', async () => {
            const base: MessageThread = {
                id: 1, participants: [1, 2], created_at: null,
                last_message_created_at: null, unread_count: 0,
            };
            const threads: MessageThread[] = [
                { ...base, last_message_preview: { text: 'Own', sender_id: 1, is_deleted: false } },
                { ...base, id: 2, last_message_preview: { text: 'Other', sender_id: 2, is_deleted: false } },
                { ...base, id: 3, last_message_preview: { text: 'Hidden', sender_id: 2, is_deleted: true } },
                { ...base, id: 4, last_message_preview: null },
                { ...base, id: 5 },
            ];
            mockedFetch.mockResolvedValueOnce(mockResponse(threads));
            expect(await fetchMessageThreads()).toEqual(threads);
            expect(mockedFetch).toHaveBeenCalledTimes(1);
        });

        it('should fetch threads list', async () => {
            const mockThreads: MessageThread[] = [
                {
                    id: 1,
                    participants: [1, 2],
                    created_at: '2024-01-01T00:00:00Z',
                    last_message_created_at: '2024-01-01T12:00:00Z',
                    unread_count: 3,
                },
            ];

            mockedFetch.mockResolvedValueOnce(mockResponse(mockThreads));

            const result = await fetchMessageThreads();
            expect(result).toEqual(mockThreads);
        });

        it('should propagate network errors', async () => {
            mockedFetch.mockRejectedValueOnce(new Error('Network error'));

            await expect(fetchMessageThreads()).rejects.toThrow('Network error');
        });

        it('should expose 401 instead of faking an empty list', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(fetchMessageThreads()).rejects.toMatchObject({ status: 401 });
        });

        it('should expose 404 instead of hiding an unavailable endpoint', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Not found' }, 404));

            await expect(fetchMessageThreads()).rejects.toMatchObject({ status: 404 });
        });
    });

    describe('personal archive transport', () => {
        it('lists only the explicit owner folder, and preserves legacy list', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse([]));
            await fetchMessageThreads(undefined, jest.fn(), '104', 'archive');
            expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/message-threads/?folder=archive'),
                expect.objectContaining({headers:expect.objectContaining({'X-MeTravel-Expected-Owner':'104'})}),expect.any(Number),{retry:false});
            await expect(fetchMessageThreads(undefined, undefined, undefined, 'inbox')).rejects.toMatchObject({name:'AbortError'});
            expect(mockedFetch).toHaveBeenCalledTimes(1);
        });
        it.each([true,false])('requires exact receipt %s', async archived => {
            mockedFetch.mockResolvedValueOnce(mockResponse({archived}));
            await setMessageThreadArchived(7, archived, jest.fn(), '104');
            expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/message-threads/7/archive/'),
                expect.objectContaining({method:'PUT',body:JSON.stringify({archived}),headers:expect.objectContaining({'X-MeTravel-Expected-Owner':'104'})}),
                expect.any(Number),{retry:false});
            mockedFetch.mockResolvedValueOnce(mockResponse({archived:!archived}));
            await expect(setMessageThreadArchived(7, archived, jest.fn(), '104')).rejects.toThrow('Invalid archive receipt');
        });
        it('uses membership only before dispatch, immutable receipt guard after network completion', async () => {
            let inFolder=true;
            const dispatch=jest.fn(()=>{if(!inFolder) throw Error('moved')});
            const receipt=jest.fn();
            mockedFetch.mockImplementationOnce(async()=>{
                inFolder=false; // another folder read observes the committed move
                return mockResponse({archived:true});
            });
            await expect(setMessageThreadArchived(7,true,dispatch,'104',receipt)).resolves.toBeUndefined();
            expect(dispatch).toHaveBeenCalled(); expect(receipt).toHaveBeenCalled();
            expect(mockedFetch).toHaveBeenCalledTimes(1);
        });
        it('never retries a refused owner or sends an invalid id', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({code:'session_owner_mismatch'},409));
            await expect(setMessageThreadArchived(7,true,jest.fn(),'104')).rejects.toMatchObject({status:409});
            await expect(setMessageThreadArchived(-1,true,jest.fn(),'104')).rejects.toMatchObject({name:'AbortError'});
            expect(mockedFetch).toHaveBeenCalledTimes(1);
        });
        it('only admits positive direct IDs with explicit null trip_id', () => {
            const row = {id: 7, participants:[104,2],created_at:null,last_message_created_at:null,unread_count:0};
            expect(canArchiveMessageThread({...row,trip_id:null})).toBe(true);
            expect(canArchiveMessageThread(row)).toBe(false);
            expect(canArchiveMessageThread({...row,trip_id:1})).toBe(false);
            expect(canArchiveMessageThread({...row,id:0,trip_id:null})).toBe(false);
        });
    });

    it('optional screen dispatch guard prevents legacy send/delete network dispatch without adding owner claims',async()=>{
        const stale=()=>{throw Object.assign(new Error('stale'),{name:'AbortError'})};
        await expect(sendMessage({participants:[2],text:'x'},stale)).rejects.toMatchObject({name:'AbortError'});
        await expect(deleteThread(7,stale)).rejects.toMatchObject({name:'AbortError'});
        expect(mockedFetch).not.toHaveBeenCalled();
        mockedFetch.mockResolvedValueOnce(mockResponse({participants:[2],text:'x'}));
        await sendMessage({participants:[2],text:'x'},jest.fn());
        expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/messages/'),
            expect.objectContaining({method:'POST'}),expect.any(Number),{retry:false});
        expect((mockedFetch.mock.calls[0][1]?.headers as Record<string,string>)['X-MeTravel-Expected-Owner']).toBeUndefined();
    });

    describe('fetchMessageChanges', () => {
        it.each([null, 'opaque+/=:&'])('reads the versioned change feed with cursor %p', async (cursor) => {
            const signal = new AbortController().signal;
            const page = { cursor: 'next', messages: [], removed_ids: [7], has_more: true };
            mockedFetch.mockResolvedValueOnce(mockResponse(page));
            expect(await fetchMessageChanges(5, cursor, signal)).toEqual(page);
            const [url, init] = mockedFetch.mock.calls[0];
            const parsed = new URL(url, 'https://example.test');
            expect(parsed.pathname).toMatch(/\/messages\/changes\/$/);
            expect(parsed.searchParams.get('thread_id')).toBe('5');
            expect(parsed.searchParams.get('cursor')).toBe(cursor);
            expect(parsed.searchParams.get('limit')).toBe(cursor === null ? '51' : '50');
            expect(init?.signal).toBe(signal);
        });
    });

    describe('fetchMessages', () => {
        it('should fetch messages with pagination', async () => {
            const mockData: PaginatedMessages = {
                count: 2,
                next: null,
                previous: null,
                results: [
                    { id: 1, thread: 5, sender: 1, text: 'Hi', created_at: '2024-01-01T00:00:00Z' },
                    { id: 2, thread: 5, sender: 2, text: 'Hello', created_at: '2024-01-01T00:01:00Z' },
                ],
            };

            mockedFetch.mockResolvedValueOnce(mockResponse(mockData));

            const result = await fetchMessages(5, 1, 50);
            expect(result).toEqual(mockData);
        });

        it('should propagate errors', async () => {
            mockedFetch.mockRejectedValueOnce(new Error('Server error'));

            await expect(fetchMessages(1)).rejects.toThrow('Server error');
        });

        it('should expose 404 instead of faking empty pagination', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Not found' }, 404));

            await expect(fetchMessages(1)).rejects.toMatchObject({ status: 404 });
        });

        it('should expose 401 instead of faking empty pagination', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(fetchMessages(1)).rejects.toMatchObject({ status: 401 });
        });
    });

    describe('fetchAvailableUsers', () => {
        it('should fetch available users', async () => {
            const mockUsers: MessagingUser[] = [
                { id: 1, first_name: 'John', last_name: 'Doe', avatar: null, user: 10 },
            ];

            mockedFetch.mockResolvedValueOnce(mockResponse(mockUsers));

            const result = await fetchAvailableUsers();
            expect(result).toEqual(mockUsers);
        });

        it('should expose 401 instead of faking an empty user list', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(fetchAvailableUsers()).rejects.toMatchObject({ status: 401 });
        });

        // Regression: #544 — search found nobody because the backend wrapped the
        // list in an envelope and the FE read the array directly (-> []).
        it('should unwrap { results: [...] } envelope', async () => {
            const users: MessagingUser[] = [
                { id: 1, name: 'Иван Петров', email: 'ivan@mail.ru', avatar: null, user: 10 },
            ];
            mockedFetch.mockResolvedValueOnce(mockResponse({ results: users }));

            const result = await fetchAvailableUsers();
            expect(result).toEqual(users);
        });

        it('should unwrap { data: [...] } envelope', async () => {
            const users: MessagingUser[] = [
                { id: 2, name: 'Мария', email: 'maria@test.by', avatar: null, user: 20 },
            ];
            mockedFetch.mockResolvedValueOnce(mockResponse({ data: users }));

            const result = await fetchAvailableUsers();
            expect(result).toEqual(users);
        });

        it.each([null, 'user', {}, { id: 0 }, { id: -1 }, { id: 1.5 },
            { id: Number.MAX_SAFE_INTEGER + 1 }, { id: 1, user: 0 }, { id: '1' }])(
            'rejects malformed recipient %j without silently dropping it', async (entry) => {
                mockedFetch.mockResolvedValueOnce(mockResponse({ results: [{ id: 1, avatar: null }, entry] }));
                await expect(fetchAvailableUsers()).rejects.toThrow('Invalid available users payload');
            },
        );

        it('accepts legacy id-only and explicit user identity without coercion', async () => {
            const users = [{ id: 9, avatar: null }, { id: 7, user: 12, avatar: null }, { id: 11, user: null, avatar: null }];
            mockedFetch.mockResolvedValueOnce(mockResponse(users));
            await expect(fetchAvailableUsers()).resolves.toEqual(users);
        });

        it('rejects malformed success payload instead of claiming no users', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ foo: 'bar' }));

            await expect(fetchAvailableUsers()).rejects.toThrow('Invalid available users payload');
        });
    });

    describe('fetchThreadByUser', () => {
        it('should find existing thread by user id', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ thread_id: 42 }));

            const result = await fetchThreadByUser(10);
            expect(result).toEqual({ thread_id: 42 });
        });

        it('should expose 401 instead of pretending no thread exists', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(fetchThreadByUser(99)).rejects.toMatchObject({ status: 401 });
        });
    });

    describe('sendMessage', () => {
        it('should send a message', async () => {
            const payload = { participants: [2], text: 'Hello!' };
            mockedFetch.mockResolvedValueOnce(mockResponse(payload, 201));

            const result = await sendMessage(payload);
            expect(result).toEqual(payload);
        });

        it('should throw user-friendly error on 401', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(sendMessage({ participants: [2], text: 'Hi' })).rejects.toThrow(
                'Для отправки сообщений необходимо авторизоваться'
            );
        });

        it('should propagate other errors', async () => {
            mockedFetch.mockRejectedValueOnce(new Error('Send failed'));

            await expect(sendMessage({ participants: [2], text: 'Hi' })).rejects.toThrow('Send failed');
        });
    });

    describe('deleteMessage', () => {
        it('should delete a message by id', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse(null, 204));

            const result = await deleteMessage(5);
            expect(result).toBeNull();
        });

        it('should expose 401 instead of reporting a successful delete', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(deleteMessage(5)).rejects.toMatchObject({ status: 401 });
        });

        it('should treat 404 as null (graceful)', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Not found' }, 404));

            const result = await deleteMessage(5);
            expect(result).toBeNull();
        });
    });

    describe('markThreadRead', () => {
        it('should mark thread as read and return response', async () => {
            const expectedData = { thread_id: 7, last_read_message_id: 42, unread_count: 0 };
            mockedFetch.mockResolvedValueOnce(mockResponse(expectedData, 200));

            const result = await markThreadRead(7);
            expect(result).toEqual(expectedData);
        });

        it('should mark thread as read with specific message id', async () => {
            const expectedData = { thread_id: 7, last_read_message_id: 35, unread_count: 2 };
            mockedFetch.mockResolvedValueOnce(mockResponse(expectedData, 200));

            const result = await markThreadRead(7, { last_read_message_id: 35 });
            expect(result).toEqual(expectedData);
        });

        it('scoped mark-read sends exact owner, refuses mismatch and never retries', async () => {
            const guard = jest.fn();
            mockedFetch.mockResolvedValueOnce(mockResponse({ code: 'session_owner_mismatch' }, 409));
            await expect(markThreadRead(7, undefined, guard, '104')).rejects.toMatchObject({ status: 409 });
            expect(mockedFetch).toHaveBeenCalledTimes(1);
            expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/message-threads/7/mark-read/'),
                expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'X-MeTravel-Expected-Owner': '104' }) }),
                expect.any(Number), { retry: false });
            expect(guard).toHaveBeenCalled();
        });

        it('should expose 401 instead of faking a read receipt', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(markThreadRead(7)).rejects.toMatchObject({ status: 401 });
        });

        it('should expose 404 instead of faking a read receipt', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Not found' }, 404));

            await expect(markThreadRead(7)).rejects.toMatchObject({ status: 404 });
        });
    });

    describe('fetchUnreadCount', () => {
        it('should call the lightweight unread-count endpoint, not the thread list', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ count: 8 }));

            const result = await fetchUnreadCount();

            expect(result).toEqual({ count: 8 });
            const [requestedUrl] = mockedFetch.mock.calls[0];
            expect(requestedUrl).toContain('/message-threads/unread-count/');
            expect(requestedUrl).not.toMatch(/\/message-threads\/$/);
        });

        it('should return zero when nothing is unread', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({ count: 0 }));

            const result = await fetchUnreadCount();
            expect(result).toEqual({ count: 0 });
        });

        it('should expose errors instead of reporting a false zero', async () => {
            mockedFetch.mockRejectedValueOnce(new Error('Network error'));

            await expect(fetchUnreadCount()).rejects.toThrow('Network error');
        });

        it('should fall back to zero when the payload has no numeric count', async () => {
            mockedFetch.mockResolvedValueOnce(mockResponse({}));

            const result = await fetchUnreadCount();
            expect(result).toEqual({ count: 0 });
        });
    });

    describe('messagingFetch does not invalidate auth', () => {
        it('should include auth token in requests', async () => {
            mockedGetSecureItem.mockResolvedValueOnce('my-token');
            mockedFetch.mockResolvedValueOnce(mockResponse([]));

            await fetchMessageThreads();

            expect(mockedFetch).toHaveBeenCalledWith(
                expect.any(String),
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Token my-token',
                    }),
                }),
                expect.any(Number),
            );
        });

        it('should expose unauthorized requests without a token', async () => {
            mockedGetSecureItem.mockResolvedValueOnce(null as any);
            mockedFetch.mockResolvedValueOnce(mockResponse({ detail: 'Unauthorized' }, 401));

            await expect(fetchMessageThreads()).rejects.toMatchObject({ status: 401 });
        });
    });

    // Регресс: web ходит с cookie-сессией, Django требует X-CSRFToken на unsafe-
    // методах — без заголовка POST/DELETE отвечали 403 и отправка молча падала.
    describe('CSRF header forwarding (web cookie session)', () => {
        it('sends X-CSRFToken from getCsrfHeader on message POST', async () => {
            mockedGetCsrfHeader.mockReturnValue({ 'X-CSRFToken': 'csrf-123' });
            const payload = { participants: [2], text: 'Hello!' };
            mockedFetch.mockResolvedValueOnce(mockResponse(payload, 201));

            await sendMessage(payload);

            expect(mockedFetch).toHaveBeenCalledWith(
                expect.stringContaining('/messages/'),
                expect.objectContaining({
                    method: 'POST',
                    headers: expect.objectContaining({ 'X-CSRFToken': 'csrf-123' }),
                }),
                expect.any(Number),
            );
        });

        it('sends X-CSRFToken on mark-read POST', async () => {
            mockedGetCsrfHeader.mockReturnValue({ 'X-CSRFToken': 'csrf-456' });
            mockedFetch.mockResolvedValueOnce(
                mockResponse({ thread_id: 7, last_read_message_id: null, unread_count: 0 }, 200),
            );

            await markThreadRead(7);

            expect(mockedFetch).toHaveBeenCalledWith(
                expect.stringContaining('/message-threads/7/mark-read/'),
                expect.objectContaining({
                    headers: expect.objectContaining({ 'X-CSRFToken': 'csrf-456' }),
                }),
                expect.any(Number),
            );
        });
    });

    describe('getMessagingUserDisplayName', () => {
        it('should use backend name field (profile name or registration name)', () => {
            const user: MessagingUser = { id: 1, name: 'Иван Петров', avatar: null };
            expect(getMessagingUserDisplayName(user)).toBe('Иван Петров');
        });

        it('should use name even when legacy first/last are empty', () => {
            const user: MessagingUser = { id: 1, name: 'registr_login', first_name: null, last_name: null, avatar: null };
            expect(getMessagingUserDisplayName(user)).toBe('registr_login');
        });

        it('should fall back to legacy full name when name is absent', () => {
            const user: MessagingUser = { id: 1, first_name: 'John', last_name: 'Doe', avatar: null, user: null };
            expect(getMessagingUserDisplayName(user)).toBe('John Doe');
        });

        it('should not render profile URL values as display names', () => {
            expect(
                getMessagingUserDisplayName({
                    id: 1,
                    name: 'https://metravel.by/Julia',
                    first_name: null,
                    last_name: null,
                    avatar: null,
                    user: null,
                }),
            ).toBe('Julia');

            expect(
                getMessagingUserDisplayName({
                    id: 2,
                    name: '',
                    first_name: 'https://metravel.by/Julia',
                    last_name: 'https://metravel.by/Sauran',
                    avatar: null,
                    user: null,
                }),
            ).toBe('Julia Sauran');
        });

        it('should return fallback when no name at all', () => {
            const user: MessagingUser = { id: 1, name: '', first_name: null, last_name: null, avatar: null, user: null };
            expect(getMessagingUserDisplayName(user)).toBe('Пользователь');
        });
    });

    describe('getMessagingUserId', () => {
        it('should return user field when present', () => {
            const user: MessagingUser = { id: 1, first_name: null, last_name: null, avatar: null, user: 10 };
            expect(getMessagingUserId(user)).toBe(10);
        });

        it('should fall back to id when user is null', () => {
            const user: MessagingUser = { id: 5, first_name: null, last_name: null, avatar: null, user: null };
            expect(getMessagingUserId(user)).toBe(5);
        });
    });

    describe('getMessagingUserSearchText', () => {
        it('builds search text from name, email, username and nickname aliases', () => {
            const user: MessagingUser = {
                id: 1,
                user: 10,
                name: 'Иван Петров',
                email: 'ivan@example.com',
                username: 'ivan-travel',
                nickname: 'Vanya',
                avatar: null,
            };

            const searchText = getMessagingUserSearchText(user);
            expect(searchText).toContain('иван петров');
            expect(searchText).toContain('ivan@example.com');
            expect(searchText).toContain('ivan-travel');
            expect(searchText).toContain('vanya');
        });
    });
});


describe('#4696 scoped history transport', () => {
    it('checks after deferred native token resolution and never sends winner credentials', async () => {
        let settle!: (token: string) => void;
        mockedGetSecureItem.mockReset().mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }));
        mockedFetch.mockClear();
        mockedGetCsrfHeader.mockReturnValue({});
        let current = true;
        const beforeFetch = () => { if (!current) throw Object.assign(new Error('stale owner'), { name: 'AbortError' }); };
        const pending = fetchMessageChanges(5, null, new AbortController().signal, beforeFetch, '7');
        current = false;
        settle('winner-token');
        await expect(pending).rejects.toThrow('stale owner');
        expect(mockedFetch).not.toHaveBeenCalled();
    });
    it('does not publish decoded body after scope retirement and disables automatic transport retry', async () => {
        mockedGetSecureItem.mockReset().mockResolvedValue('test-token');
        let current = true;
        const beforeFetch = () => { if (!current) throw Object.assign(new Error('stale owner'), { name: 'AbortError' }); };
        const response = mockResponse({ count: 0, results: [] });
        (response.json as jest.Mock).mockImplementationOnce(async () => { current = false; return { count: 0, results: [] }; });
        (response.text as jest.Mock).mockImplementationOnce(async () => { current = false; return '{"count":0,"results":[]}'; });
        mockedFetch.mockReset().mockResolvedValueOnce(response);
        await expect(fetchMessages(5, 1, 50, new AbortController().signal, beforeFetch, '7')).rejects.toThrow('stale owner');
        expect(mockedFetch.mock.calls[0][3]).toEqual({ retry: false });
        expect(mockedFetch.mock.calls[0][1]?.headers).toHaveProperty('X-MeTravel-Expected-Owner','7');
    });
});
